"""Query embedding + vector search over READY documents only (spec 7.2), optionally fused with an FTS5
keyword search (hybrid search, Reciprocal Rank Fusion)."""

import math
import time
from collections.abc import Sequence
from dataclasses import dataclass, replace
from typing import Literal

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.config.logging import get_logger
from app.exception.errors import DocumentNotFoundError, NoReadyDocumentsError, ValidationAppError
from app.model.entity import STATUS_READY
from app.repository.chunk_repository import ChunkRepository
from app.repository.document_repository import DocumentRepository
from app.service.embedding_service import EmbeddingService
from app.service.vector_store_service import VectorHit, VectorStoreService

logger = get_logger(__name__)

RRF_K = 60
CANDIDATE_FACTOR = 2


def cosine_distance(a: Sequence[float], b: Sequence[float]) -> float:
    """1 - cosine similarity, the same raw distance ChromaDB reports for a cosine collection."""
    dot = sum(x * y for x, y in zip(a, b, strict=True))
    norm = math.sqrt(sum(x * x for x in a)) * math.sqrt(sum(y * y for y in b))
    return 1.0 - dot / norm if norm else 1.0


def reciprocal_rank_fusion(rankings: Sequence[Sequence[str]], k: int = RRF_K) -> list[str]:
    """Ids ordered by the sum of 1 / (k + rank) over every ranking. Ties keep first-seen order."""
    scores: dict[str, float] = {}
    for ranking in rankings:
        for rank, item in enumerate(ranking, start=1):
            scores[item] = scores.get(item, 0.0) + 1.0 / (k + rank)
    return sorted(scores, key=lambda item: -scores[item])


@dataclass(frozen=True)
class RetrievalResult:
    hits: list[VectorHit]
    duration_ms: int
    embedding_model: str
    top_k: int


class RetrievalService:
    def __init__(
        self, sessions: async_sessionmaker[AsyncSession], vector_store: VectorStoreService, hybrid: bool = False
    ) -> None:
        self._sessions = sessions
        self._vectors = vector_store
        self._hybrid = hybrid

    async def resolve_scope(
        self,
        scope: Literal["all", "selected"],
        document_ids: Sequence[str],
        embedding_model: str,
        owner_id: str,
        allow_empty: bool = False,
    ) -> list[str]:
        """Validate the scope and return the searchable document ids. Raises before any streaming starts.

        Only `owner_id`'s documents are ever searchable: "all" is the owner's READY documents, and a "selected" id
        of another user's document is reported as missing. `allow_empty` lets scope "all" proceed with no Ready
        documents (tools can still answer).
        """
        async with self._sessions() as session:
            repo = DocumentRepository(session)
            if scope == "all":
                ids = [d for d in await repo.ready_ids(owner_id)]
                if not ids:
                    if allow_empty:
                        return []
                    raise NoReadyDocumentsError()
                docs = await repo.get_many(ids, owner_id)
                matching = [d.id for d in docs if d.embedding_model == embedding_model]
                if not matching:
                    raise ValidationAppError(
                        "Your Ready documents were indexed with a different embedding model. Reprocess them first.",
                        {"reprocess": [d.id for d in docs]},
                    )
                return matching
            unique = list(dict.fromkeys(document_ids))
            docs = {d.id: d for d in await repo.get_many(unique, owner_id)}
        missing = [i for i in unique if i not in docs]
        if missing:
            raise DocumentNotFoundError("One or more selected documents do not exist.", {"missing": missing})
        not_ready = [i for i in unique if docs[i].status != STATUS_READY]
        if not_ready:
            raise ValidationAppError("Only documents with status READY can be searched.", {"not_ready": not_ready})
        wrong_model = [i for i in unique if docs[i].embedding_model != embedding_model]
        if wrong_model:
            raise ValidationAppError(
                "Some selected documents were indexed with a different embedding model. Reprocess them first.",
                {"reprocess": wrong_model},
            )
        return unique

    async def retrieve(
        self, question: str, document_ids: Sequence[str], top_k: int, embeddings: EmbeddingService
    ) -> RetrievalResult:
        started = time.perf_counter()
        hits: list[VectorHit] = []
        if document_ids:
            vector = await embeddings.embed_query(question)
            if self._hybrid:
                hits = await self._hybrid_search(question, vector, document_ids, top_k)
            else:
                hits = await self._vectors.search_chunks(vector, top_k, document_ids)
                hits.sort(key=lambda h: h.distance)
        return RetrievalResult(
            hits=hits,
            duration_ms=int((time.perf_counter() - started) * 1000),
            embedding_model=embeddings.model,
            top_k=top_k,
        )

    async def _keyword_ids(self, question: str, document_ids: Sequence[str], limit: int) -> list[str]:
        try:
            async with self._sessions() as session:
                return await ChunkRepository(session).keyword_search(question, document_ids, limit)
        except Exception as exc:
            # Keyword search only adds candidates; vector search still answers if it fails.
            logger.warning("keyword_search_failed", error_code="RETRIEVAL_FAILED", error_type=type(exc).__name__)
            return []

    async def _hybrid_search(
        self, question: str, vector: list[float], document_ids: Sequence[str], top_k: int
    ) -> list[VectorHit]:
        """Fuse vector and keyword candidates with RRF. Every hit keeps a real cosine distance."""
        candidates = top_k * CANDIDATE_FACTOR
        vector_hits = await self._vectors.search_chunks(vector, candidates, document_ids)
        vector_hits.sort(key=lambda h: h.distance)
        keyword_ids = await self._keyword_ids(question, document_ids, candidates)
        by_id = {h.chunk_id: h for h in vector_hits}
        missing = [i for i in keyword_ids if i not in by_id]
        for chunk in await self._vectors.get_chunks_by_ids(missing):
            by_id[chunk.chunk_id] = VectorHit(
                chunk_id=chunk.chunk_id,
                document_id=chunk.document_id,
                document_name=chunk.document_name,
                page_number=chunk.page_number,
                chunk_index=chunk.chunk_index,
                content=chunk.content,
                distance=cosine_distance(vector, chunk.embedding),
                embedding_model=self._vectors.embedding_model,
            )
        # A keyword hit with no stored vector (index out of sync) is dropped: it has no real distance.
        keyword_ids = [i for i in keyword_ids if i in by_id]
        vector_ids = {h.chunk_id for h in vector_hits}
        keyword_set = set(keyword_ids)
        fused = reciprocal_rank_fusion([[h.chunk_id for h in vector_hits], keyword_ids])[:top_k]
        return [
            replace(
                by_id[i],
                match="both" if i in vector_ids and i in keyword_set else ("vector" if i in vector_ids else "keyword"),
            )
            for i in fused
        ]
