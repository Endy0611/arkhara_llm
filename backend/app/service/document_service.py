"""Document upload, listing, inspection, reprocess and delete (spec 5.2)."""

import io
import uuid
from collections.abc import Sequence
from dataclasses import dataclass

from fastapi import UploadFile
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.config.logging import get_logger
from app.config.settings import Settings
from app.exception.errors import (
    AppError,
    DocumentBusyError,
    DocumentNotFoundError,
    DuplicateDocumentError,
    InvalidFileError,
    QuotaExceededError,
    ValidationAppError,
)
from app.model.dto.response.document_response import (
    ChunkListResponse,
    ChunkResponse,
    DocumentCounts,
    DocumentListResponse,
    DocumentPreviewResponse,
    DocumentResponse,
    PreviewPage,
    ReprocessResponse,
    UploadItemResponse,
    UploadResponse,
)
from app.model.entity import STATUS_FAILED, STATUS_PROCESSING, STATUS_READY, Document
from app.repository.chunk_repository import ChunkRepository
from app.repository.document_repository import DocumentRepository
from app.repository.message_source_repository import MessageSourceRepository
from app.security.caller import Caller
from app.security.file_validator import (
    check_extension,
    check_pdf_header,
    check_size,
    sanitize_display_name,
    sha256_hex,
)
from app.service.file_storage_service import FileStorageService
from app.service.pdf_extraction_service import extract_pages, inspect_pdf, render_page_png
from app.service.sample_document import SAMPLE_FILENAME, build_sample_pdf
from app.service.settings_service import SettingsService
from app.service.vector_store_service import VectorStoreService
from app.utils.time import utc_now

logger = get_logger(__name__)

ACCEPTED_MESSAGE = "Document accepted for processing"
READ_CHUNK_BYTES = 1024 * 1024


@dataclass(frozen=True)
class UploadOutcome:
    response: UploadResponse
    accepted_ids: list[str]


def to_document_response(doc: Document) -> DocumentResponse:
    return DocumentResponse(
        id=doc.id,
        filename=doc.filename,
        file_size=doc.file_size,
        checksum=doc.checksum,
        status=doc.status,  # type: ignore[arg-type]
        error_message=doc.error_message,
        page_count=doc.page_count,
        chunk_count=doc.chunk_count,
        embedding_model=doc.embedding_model,
        chunk_size=doc.chunk_size,
        chunk_overlap=doc.chunk_overlap,
        processing_duration_ms=doc.processing_duration_ms,
        created_at=doc.created_at,
        updated_at=doc.updated_at,
    )


async def read_limited(upload: UploadFile, max_bytes: int) -> bytes:
    """Read at most max_bytes + 1 so oversized files are detected without loading them fully."""
    parts: list[bytes] = []
    total = 0
    while total <= max_bytes:
        part = await upload.read(min(READ_CHUNK_BYTES, max_bytes + 1 - total))
        if not part:
            break
        parts.append(part)
        total += len(part)
    return b"".join(parts)


class DocumentService:
    def __init__(
        self,
        sessions: async_sessionmaker[AsyncSession],
        config: Settings,
        storage: FileStorageService,
        vector_store: VectorStoreService,
        settings_service: SettingsService,
    ) -> None:
        self._sessions = sessions
        self._config = config
        self._storage = storage
        self._vectors = vector_store
        self._settings = settings_service

    # --- upload ---------------------------------------------------------------------------
    async def upload(self, caller: Caller, files: Sequence[UploadFile]) -> UploadOutcome:
        if not files:
            raise ValidationAppError("Select at least one PDF to upload.")
        if len(files) > self._config.max_upload_files:
            raise InvalidFileError(f"Upload at most {self._config.max_upload_files} files at a time.")
        limit = self._config.max_documents_per_user
        async with self._sessions() as session:
            room = limit - await DocumentRepository(session).count_for_owner(caller.user_id)
        quota_message = f"Your library can hold at most {limit} documents. Delete some first."
        if room <= 0:
            raise QuotaExceededError(quota_message, {"max_documents": limit})
        effective = await self._settings.get_effective()
        items: list[UploadItemResponse] = []
        accepted: list[str] = []
        batch_checksums: set[str] = set()
        for upload in files:
            name = sanitize_display_name(upload.filename)
            try:
                if len(accepted) >= room:
                    raise QuotaExceededError(quota_message)
                doc_id = await self._accept_one(
                    caller.user_id, upload, name, batch_checksums, effective.chunk_size, effective.chunk_overlap
                )
            except AppError as exc:
                items.append(
                    UploadItemResponse(
                        filename=name, id=None, status="REJECTED", message=exc.message, error_code=exc.code
                    )
                )
                continue
            accepted.append(doc_id)
            items.append(UploadItemResponse(filename=name, id=doc_id, status="PROCESSING", message=ACCEPTED_MESSAGE))
        response = UploadResponse(items=items, accepted=len(accepted), rejected=len(items) - len(accepted))
        return UploadOutcome(response=response, accepted_ids=accepted)

    async def add_sample(self, caller: Caller) -> UploadOutcome:
        """The built-in sample PDF goes through exactly the same validation and ingestion as an upload."""
        data = await build_sample_pdf()
        outcome = await self.upload(caller, [UploadFile(file=io.BytesIO(data), filename=SAMPLE_FILENAME)])
        item = outcome.response.items[0]
        if item.error_code == DuplicateDocumentError.code:
            raise DuplicateDocumentError(item.message)
        return outcome

    async def _accept_one(
        self,
        owner_id: str,
        upload: UploadFile,
        name: str,
        batch_checksums: set[str],
        chunk_size: int,
        chunk_overlap: int,
    ) -> str:
        check_extension(name)
        data = await read_limited(upload, self._config.max_upload_bytes)
        check_size(len(data), self._config.max_upload_bytes)
        check_pdf_header(data)
        checksum = sha256_hex(data)
        if checksum in batch_checksums:
            raise DuplicateDocumentError("The same file appears more than once in this upload.")
        async with self._sessions() as session:
            existing = await DocumentRepository(session).get_by_checksum(checksum, owner_id)
        if existing is not None:
            raise DuplicateDocumentError(f"This document has already been uploaded as '{existing.filename}'.")
        await inspect_pdf(data, self._config.max_pdf_pages)
        batch_checksums.add(checksum)

        doc_id = str(uuid.uuid4())
        stored = self._storage.new_stored_filename()
        await self._storage.save(stored, data)
        now = utc_now()
        document = Document(
            id=doc_id,
            filename=name,
            stored_filename=stored,
            stored_path=stored,
            file_size=len(data),
            checksum=checksum,
            status=STATUS_PROCESSING,
            error_message=None,
            page_count=None,
            chunk_count=0,
            embedding_model=self._config.ollama_embedding_model,
            chunk_size=chunk_size,
            chunk_overlap=chunk_overlap,
            processing_duration_ms=None,
            created_at=now,
            updated_at=now,
            owner_id=owner_id,
        )
        try:
            async with self._sessions() as session:
                await DocumentRepository(session).add(document)
                await session.commit()
        except IntegrityError as exc:
            await self._storage.delete(stored)
            raise DuplicateDocumentError() from exc
        except Exception:
            await self._storage.delete(stored)
            raise
        logger.info("document_accepted", operation="upload", document_id=doc_id)
        return doc_id

    # --- read -----------------------------------------------------------------------------
    async def list(
        self, caller: Caller, page: int, size: int, search: str | None, status: str | None
    ) -> DocumentListResponse:
        owner = caller.user_id
        async with self._sessions() as session:
            repo = DocumentRepository(session)
            rows, total = await repo.list_page(owner, (page - 1) * size, size, search, status)
            counts = await repo.count_by_status(owner)
            outdated = await repo.count_outdated(self._config.ollama_embedding_model, owner)
        return DocumentListResponse(
            items=[to_document_response(d) for d in rows],
            total=total,
            page=page,
            size=size,
            counts=DocumentCounts(
                total=sum(counts.values()),
                ready=counts[STATUS_READY],
                processing=counts[STATUS_PROCESSING],
                failed=counts[STATUS_FAILED],
                outdated=outdated,
            ),
        )

    async def _require(self, session: AsyncSession, caller: Caller, document_id: str) -> Document:
        doc = await DocumentRepository(session).get_owned(document_id, caller.user_id)
        if doc is None:
            raise DocumentNotFoundError()
        return doc

    async def get(self, caller: Caller, document_id: str) -> DocumentResponse:
        async with self._sessions() as session:
            return to_document_response(await self._require(session, caller, document_id))

    async def chunks(self, caller: Caller, document_id: str, page: int, size: int) -> ChunkListResponse:
        async with self._sessions() as session:
            await self._require(session, caller, document_id)
            rows, total = await ChunkRepository(session).list_page(document_id, (page - 1) * size, size)
        return ChunkListResponse(
            items=[
                ChunkResponse(
                    id=c.id,
                    page_number=c.page_number,
                    chunk_index=c.chunk_index,
                    content=c.content,
                    token_count=c.token_count,
                    character_count=len(c.content),
                )
                for c in rows
            ],
            total=total,
            page=page,
            size=size,
        )

    async def preview(self, caller: Caller, document_id: str) -> DocumentPreviewResponse:
        async with self._sessions() as session:
            doc = await self._require(session, caller, document_id)
        data = await self._storage.read(doc.stored_filename)
        result = await extract_pages(data)
        budget = self._config.preview_max_characters
        pages: list[PreviewPage] = []
        truncated = False
        for page in result.pages:
            if budget <= 0:
                truncated = True
                break
            text = page.text if len(page.text) <= budget else page.text[:budget]
            truncated = truncated or len(text) < len(page.text)
            pages.append(PreviewPage(page_number=page.page_number, text=text))
            budget -= len(text)
        return DocumentPreviewResponse(
            document_id=doc.id, page_count=result.page_count, pages=pages, truncated=truncated
        )

    async def page_image(
        self, caller: Caller, document_id: str, page_number: int, zoom: float, chunk_id: str | None
    ) -> bytes:
        """PNG of one stored page. A chunk on that page is highlighted; any other chunk id is ignored."""
        async with self._sessions() as session:
            doc = await self._require(session, caller, document_id)
            highlight = (
                await ChunkRepository(session).content_on_page(document_id, page_number, chunk_id) if chunk_id else None
            )
        data = await self._storage.read(doc.stored_filename)
        return await render_page_png(data, page_number, zoom, highlight)

    # --- mutate ---------------------------------------------------------------------------
    async def mark_for_reprocess(self, caller: Caller, document_id: str) -> ReprocessResponse:
        effective = await self._settings.get_effective()
        async with self._sessions() as session:
            doc = await self._require(session, caller, document_id)
            if doc.status == STATUS_PROCESSING:
                raise DocumentBusyError()
            doc.status = STATUS_PROCESSING
            doc.error_message = None
            doc.chunk_size = effective.chunk_size
            doc.chunk_overlap = effective.chunk_overlap
            doc.embedding_model = self._config.ollama_embedding_model
            doc.updated_at = utc_now()
            await session.commit()
        logger.info("document_reprocess_requested", operation="reprocess", document_id=document_id)
        return ReprocessResponse(id=document_id, status="PROCESSING", message="Document queued for reprocessing")

    async def mark_all_for_reprocess(self, caller: Caller) -> tuple[Sequence[str], int]:
        """Queue every READY or FAILED document. Documents already PROCESSING are skipped, not an error."""
        effective = await self._settings.get_effective()
        queued: list[str] = []
        skipped = 0
        async with self._sessions() as session:
            now = utc_now()
            for doc in await DocumentRepository(session).list_all(caller.user_id):
                if doc.status == STATUS_PROCESSING:
                    skipped += 1
                    continue
                doc.status = STATUS_PROCESSING
                doc.error_message = None
                doc.chunk_size = effective.chunk_size
                doc.chunk_overlap = effective.chunk_overlap
                doc.embedding_model = self._config.ollama_embedding_model
                doc.updated_at = now
                queued.append(doc.id)
            await session.commit()
        logger.info("document_reprocess_all_requested", operation="reprocess_all", queued=len(queued), skipped=skipped)
        return queued, skipped

    async def delete(self, caller: Caller, document_id: str) -> None:
        """Spec 5.2 order. Vector or file failures keep the DB records so the delete can be retried."""
        async with self._sessions() as session:
            doc = await self._require(session, caller, document_id)
            if doc.status == STATUS_PROCESSING:
                raise DocumentBusyError()
            stored = doc.stored_filename
        await self._vectors.delete_document_chunks(document_id)
        async with self._sessions() as session:
            await ChunkRepository(session).delete_for_document(document_id)
            await MessageSourceRepository(session).delete_for_document(document_id)
            await session.commit()
        await self._storage.delete(stored)
        async with self._sessions() as session:
            await DocumentRepository(session).delete(document_id)
            await session.commit()
        logger.info("document_deleted", operation="delete", document_id=document_id)
