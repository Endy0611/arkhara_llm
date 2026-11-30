from typing import Literal

from pydantic import BaseModel


class RetrievedChunkResponse(BaseModel):
    rank: int
    label: int
    chunk_id: str
    document_id: str
    document_name: str
    page_number: int
    cosine_distance: float
    content: str
    embedding_model: str | None
    cited: bool
    # "vector", "keyword" or "both" (hybrid search). None for answers stored before it existed.
    match_type: str | None = None


class RetrievalResponse(BaseModel):
    """Stored retrieval run for one assistant answer. Never recomputed (spec 12.6)."""

    message_id: str
    question: str
    embedding_model: str | None
    top_k: int | None
    retrieved_count: int
    retrieval_duration_ms: int | None
    similarity_metric: Literal["cosine"]
    distance_note: str
    document_scope: Literal["all", "selected"] | None
    document_ids: list[str]
    chunks: list[RetrievedChunkResponse]
