"""Batched embeddings with one model for documents and queries (spec 6.3)."""

from collections.abc import Sequence

from app.exception.errors import EmbeddingFailedError
from app.service.ollama_service import EmbeddingProvider


class EmbeddingService:
    def __init__(
        self,
        provider: EmbeddingProvider,
        model: str,
        batch_size: int,
        document_prefix: str = "",
        query_prefix: str = "",
    ) -> None:
        self.model = model
        self._provider = provider
        self._batch_size = batch_size
        self._document_prefix = document_prefix
        self._query_prefix = query_prefix

    async def embed_documents(self, texts: Sequence[str]) -> list[list[float]]:
        vectors: list[list[float]] = []
        for start in range(0, len(texts), self._batch_size):
            batch = [f"{self._document_prefix}{t}" for t in texts[start : start + self._batch_size]]
            vectors.extend(await self._provider.embed(self.model, batch))
        if len(vectors) != len(texts):
            raise EmbeddingFailedError("The embedding model returned an unexpected number of vectors.")
        if vectors and len({len(v) for v in vectors}) != 1:
            raise EmbeddingFailedError("The embedding model returned vectors of different sizes.")
        return vectors

    async def embed_query(self, text: str) -> list[float]:
        vectors = await self._provider.embed(self.model, [f"{self._query_prefix}{text}"])
        if len(vectors) != 1 or not vectors[0]:
            raise EmbeddingFailedError("The embedding model returned an invalid query vector.")
        return vectors[0]
