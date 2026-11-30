"""The only module that imports ChromaDB (RL-23). Blocking calls run in worker threads (RL-30)."""

import asyncio
import threading
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Literal

import chromadb
from chromadb.config import Settings as ChromaSettings

from app.config.logging import get_logger
from app.exception.errors import InvalidConfigurationError, RetrievalFailedError, StorageError

logger = get_logger(__name__)

COLLECTION_NAME = "docuchat_chunks"
CHROMA_CLIENT_SETTINGS = ChromaSettings(anonymized_telemetry=False, allow_reset=False)
SIMILARITY_METRIC = "cosine"


@dataclass(frozen=True)
class VectorHealth:
    status: Literal["UP", "DOWN"]
    message: str | None = None


@dataclass(frozen=True)
class VectorChunk:
    chunk_id: str
    document_id: str
    document_name: str
    page_number: int
    chunk_index: int
    content: str
    embedding: list[float]


@dataclass(frozen=True)
class VectorHit:
    chunk_id: str
    document_id: str
    document_name: str
    page_number: int
    chunk_index: int
    content: str
    distance: float
    embedding_model: str
    # How retrieval found it: "vector", "keyword" or "both" (hybrid search).
    match: str = "vector"


def mismatch_message(stored: str, configured: str) -> str:
    return (
        f"Vector index was built with embedding model '{stored}' but '{configured}' is configured. "
        "Reset or reindex before use."
    )


class VectorStoreService:
    def __init__(self, persist_dir: Path, embedding_model: str) -> None:
        self._persist_dir = persist_dir
        self._embedding_model = embedding_model
        self._client: Any = None
        self._collection: Any = None
        self._lock = threading.Lock()

    @property
    def embedding_model(self) -> str:
        return self._embedding_model

    # --- internal, sync (run in threads) -------------------------------------------------
    def _get_collection(self) -> Any:
        with self._lock:
            if self._collection is None:
                self._persist_dir.mkdir(parents=True, exist_ok=True)
                self._client = chromadb.PersistentClient(path=str(self._persist_dir), settings=CHROMA_CLIENT_SETTINGS)
                self._collection = self._client.get_or_create_collection(
                    COLLECTION_NAME,
                    metadata={"embedding_model": self._embedding_model},
                    configuration={"hnsw": {"space": SIMILARITY_METRIC}},
                    embedding_function=None,
                )
            return self._collection

    def _stored_model(self, collection: Any) -> str | None:
        metadata = collection.metadata or {}
        value = metadata.get("embedding_model")
        return str(value) if value is not None else None

    def _ensure_compatible(self, collection: Any) -> None:
        stored = self._stored_model(collection)
        if stored is not None and stored != self._embedding_model:
            raise InvalidConfigurationError(mismatch_message(stored, self._embedding_model))

    def _health_sync(self) -> VectorHealth:
        collection = self._get_collection()
        self._client.heartbeat()
        stored = self._stored_model(collection)
        if stored is not None and stored != self._embedding_model:
            return VectorHealth("DOWN", mismatch_message(stored, self._embedding_model))
        return VectorHealth("UP")

    def _add_sync(self, chunks: Sequence[VectorChunk]) -> None:
        collection = self._get_collection()
        self._ensure_compatible(collection)
        collection.upsert(
            ids=[c.chunk_id for c in chunks],
            embeddings=[c.embedding for c in chunks],
            documents=[c.content for c in chunks],
            metadatas=[
                {
                    "document_id": c.document_id,
                    "chunk_id": c.chunk_id,
                    "page_number": c.page_number,
                    "chunk_index": c.chunk_index,
                    "document_name": c.document_name,
                    "embedding_model": self._embedding_model,
                }
                for c in chunks
            ],
        )

    def _search_sync(self, embedding: list[float], top_k: int, document_ids: Sequence[str]) -> list[VectorHit]:
        collection = self._get_collection()
        self._ensure_compatible(collection)
        where: dict[str, Any] = {
            "$and": [
                {"document_id": {"$in": list(document_ids)}},
                {"embedding_model": self._embedding_model},
            ]
        }
        result = collection.query(
            query_embeddings=[embedding],
            n_results=top_k,
            where=where,
            include=["documents", "metadatas", "distances"],
        )
        hits: list[VectorHit] = []
        ids = (result.get("ids") or [[]])[0]
        docs = (result.get("documents") or [[]])[0]
        metas = (result.get("metadatas") or [[]])[0]
        dists = (result.get("distances") or [[]])[0]
        for chunk_id, content, meta, distance in zip(ids, docs, metas, dists, strict=True):
            hits.append(
                VectorHit(
                    chunk_id=str(chunk_id),
                    document_id=str(meta["document_id"]),
                    document_name=str(meta.get("document_name", "")),
                    page_number=int(meta["page_number"]),
                    chunk_index=int(meta["chunk_index"]),
                    content=str(content or ""),
                    distance=float(distance),
                    embedding_model=str(meta.get("embedding_model", self._embedding_model)),
                )
            )
        return hits

    def _get_by_ids_sync(self, chunk_ids: Sequence[str]) -> list[VectorChunk]:
        collection = self._get_collection()
        self._ensure_compatible(collection)
        result = collection.get(
            ids=list(chunk_ids),
            where={"embedding_model": self._embedding_model},
            include=["documents", "metadatas", "embeddings"],
        )
        ids = result.get("ids") or []
        docs = result.get("documents") or []
        metas = result.get("metadatas") or []
        embeddings = result.get("embeddings")
        if embeddings is None:
            embeddings = []
        return [
            VectorChunk(
                chunk_id=str(chunk_id),
                document_id=str(meta["document_id"]),
                document_name=str(meta.get("document_name", "")),
                page_number=int(meta["page_number"]),
                chunk_index=int(meta["chunk_index"]),
                content=str(content or ""),
                embedding=[float(v) for v in embedding],
            )
            for chunk_id, content, meta, embedding in zip(ids, docs, metas, embeddings, strict=True)
        ]

    def _get_ids_sync(self, document_id: str) -> list[str]:
        collection = self._get_collection()
        result = collection.get(where={"document_id": document_id}, include=[])
        return [str(i) for i in result.get("ids") or []]

    def _delete_sync(self, document_id: str) -> int:
        collection = self._get_collection()
        ids = self._get_ids_sync(document_id)
        if ids:
            collection.delete(ids=ids)
        return len(ids)

    # --- public async interface ---------------------------------------------------------
    async def health_check(self) -> VectorHealth:
        try:
            return await asyncio.to_thread(self._health_sync)
        except Exception as exc:
            logger.warning("chroma_health_failed", error_code="STORAGE_ERROR", error_type=type(exc).__name__)
            return VectorHealth("DOWN", "Vector store is unavailable.")

    async def add_chunks(self, chunks: Sequence[VectorChunk]) -> None:
        if not chunks:
            return
        try:
            await asyncio.to_thread(self._add_sync, chunks)
        except InvalidConfigurationError:
            raise
        except Exception as exc:
            logger.error("chroma_add_failed", error_code="STORAGE_ERROR", error_type=type(exc).__name__)
            raise StorageError("Storing vectors failed.") from exc

    async def search_chunks(self, embedding: list[float], top_k: int, document_ids: Sequence[str]) -> list[VectorHit]:
        if not document_ids or top_k < 1:
            return []
        try:
            return await asyncio.to_thread(self._search_sync, embedding, top_k, document_ids)
        except InvalidConfigurationError:
            raise
        except Exception as exc:
            logger.error("chroma_search_failed", error_code="RETRIEVAL_FAILED", error_type=type(exc).__name__)
            raise RetrievalFailedError() from exc

    async def get_chunks_by_ids(self, chunk_ids: Sequence[str]) -> list[VectorChunk]:
        """Stored chunks with their embeddings (for exact distances of keyword-only hits). Unknown ids are skipped."""
        if not chunk_ids:
            return []
        try:
            return await asyncio.to_thread(self._get_by_ids_sync, chunk_ids)
        except InvalidConfigurationError:
            raise
        except Exception as exc:
            logger.error("chroma_get_failed", error_code="RETRIEVAL_FAILED", error_type=type(exc).__name__)
            raise RetrievalFailedError() from exc

    async def get_document_chunks(self, document_id: str) -> list[str]:
        try:
            return await asyncio.to_thread(self._get_ids_sync, document_id)
        except Exception as exc:
            logger.error("chroma_get_failed", error_code="STORAGE_ERROR", document_id=document_id)
            raise StorageError("Reading vectors failed.") from exc

    async def delete_document_chunks(self, document_id: str) -> int:
        try:
            return await asyncio.to_thread(self._delete_sync, document_id)
        except Exception as exc:
            logger.error("chroma_delete_failed", error_code="STORAGE_ERROR", document_id=document_id)
            raise StorageError("Removing the document's vectors failed. The document was kept; try again.") from exc
