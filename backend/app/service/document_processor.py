"""Bounded background ingestion: extract -> chunk -> embed -> store (spec 5.2, 7.1).

A semaphore limits concurrent processing so Ollama is not overloaded. No external queue.
"""

import asyncio
import time

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.config.logging import get_logger
from app.exception.errors import AppError
from app.model.entity import STATUS_FAILED, STATUS_PROCESSING, STATUS_READY, DocumentChunk
from app.repository.chunk_repository import ChunkRepository
from app.repository.document_repository import DocumentRepository
from app.service.chunking_service import chunk_pages
from app.service.embedding_service import EmbeddingService
from app.service.file_storage_service import FileStorageService
from app.service.pdf_extraction_service import NO_TEXT_MESSAGE, extract_pages
from app.service.vector_store_service import VectorChunk, VectorStoreService
from app.utils.time import utc_now

logger = get_logger(__name__)

UNEXPECTED_FAILURE = "Processing failed unexpectedly. Try reprocessing the document."


class DocumentProcessor:
    def __init__(
        self,
        sessions: async_sessionmaker[AsyncSession],
        storage: FileStorageService,
        vector_store: VectorStoreService,
        max_concurrency: int,
    ) -> None:
        self._sessions = sessions
        self._storage = storage
        self._vectors = vector_store
        self._semaphore = asyncio.Semaphore(max_concurrency)

    async def process_many(self, document_ids: list[str], embeddings: EmbeddingService) -> None:
        for document_id in document_ids:
            await self.process(document_id, embeddings)

    async def process(self, document_id: str, embeddings: EmbeddingService) -> None:
        async with self._semaphore:
            started = time.perf_counter()
            try:
                await self._run(document_id, embeddings, started)
            except AppError as exc:
                await self._fail(document_id, exc.message, exc.code)
            except Exception as exc:
                logger.exception("document_processing_crashed", document_id=document_id, error_type=type(exc).__name__)
                await self._fail(document_id, UNEXPECTED_FAILURE, "DOCUMENT_PROCESSING_FAILED")

    async def _run(self, document_id: str, embeddings: EmbeddingService, started: float) -> None:
        async with self._sessions() as session:
            doc = await DocumentRepository(session).get(document_id)
            if doc is None or doc.status != STATUS_PROCESSING:
                return
            stored, name = doc.stored_filename, doc.filename
            chunk_size, chunk_overlap = doc.chunk_size, doc.chunk_overlap

        data = await self._storage.read(stored)
        extraction = await extract_pages(data)
        drafts = chunk_pages(document_id, extraction.pages, chunk_size, chunk_overlap)
        if not drafts:
            raise AppError(NO_TEXT_MESSAGE)
        vectors = await embeddings.embed_documents([d.content for d in drafts])

        await self._vectors.delete_document_chunks(document_id)
        await self._vectors.add_chunks(
            [
                VectorChunk(
                    chunk_id=d.chunk_id,
                    document_id=document_id,
                    document_name=name,
                    page_number=d.page_number,
                    chunk_index=d.chunk_index,
                    content=d.content,
                    embedding=v,
                )
                for d, v in zip(drafts, vectors, strict=True)
            ]
        )
        now = utc_now()
        try:
            async with self._sessions() as session:
                doc = await DocumentRepository(session).get(document_id)
                if doc is None:
                    raise AppError("The document was removed during processing.")
                await ChunkRepository(session).replace_for_document(
                    document_id,
                    [
                        DocumentChunk(
                            id=d.chunk_id,
                            document_id=document_id,
                            page_number=d.page_number,
                            chunk_index=d.chunk_index,
                            content=d.content,
                            token_count=d.token_count,
                            created_at=now,
                        )
                        for d in drafts
                    ],
                )
                doc.status = STATUS_READY
                doc.error_message = None
                doc.page_count = extraction.page_count
                doc.chunk_count = len(drafts)
                doc.embedding_model = embeddings.model
                doc.processing_duration_ms = int((time.perf_counter() - started) * 1000)
                doc.updated_at = now
                await session.commit()
        except Exception:
            await self._safe_vector_cleanup(document_id)
            raise
        logger.info(
            "document_processed",
            operation="process",
            document_id=document_id,
            model_name=embeddings.model,
            duration_ms=int((time.perf_counter() - started) * 1000),
        )

    async def _safe_vector_cleanup(self, document_id: str) -> None:
        try:
            await self._vectors.delete_document_chunks(document_id)
        except AppError:
            logger.warning("vector_cleanup_failed", document_id=document_id, error_code="STORAGE_ERROR")

    async def _fail(self, document_id: str, message: str, code: str) -> None:
        logger.warning("document_processing_failed", operation="process", document_id=document_id, error_code=code)
        await self._safe_vector_cleanup(document_id)
        try:
            async with self._sessions() as session:
                doc = await DocumentRepository(session).get(document_id)
                if doc is None:
                    return
                await ChunkRepository(session).delete_for_document(document_id)
                doc.status = STATUS_FAILED
                doc.error_message = message
                doc.chunk_count = 0
                doc.updated_at = utc_now()
                await session.commit()
        except Exception:
            logger.exception("document_status_update_failed", document_id=document_id)
