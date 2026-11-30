from datetime import datetime
from typing import Literal

from pydantic import BaseModel

MessageRole = Literal["USER", "ASSISTANT"]
MessageStatus = Literal["COMPLETE", "GENERATING", "FAILED", "CANCELLED"]


class ConversationResponse(BaseModel):
    id: str
    title: str
    created_at: datetime
    updated_at: datetime


class ConversationListResponse(BaseModel):
    items: list[ConversationResponse]
    total: int
    page: int
    size: int


class SourceResponse(BaseModel):
    """A backend-provided source. `cosine_distance` is raw ChromaDB distance: lower = closer."""

    label: int
    rank: int
    document_id: str
    document_name: str
    chunk_id: str
    page_number: int
    cosine_distance: float
    cited: bool
    # "vector", "keyword" or "both" (hybrid search). None for answers stored before it existed.
    match_type: str | None = None


class ToolCallResponse(BaseModel):
    """A tool the model called while answering. `internet` is true when it reached the network."""

    id: str
    name: str
    source: str
    internet: bool
    arguments: str
    status: Literal["running", "done", "error"]
    summary: str | None
    duration_ms: int | None


class MessageResponse(BaseModel):
    id: str
    conversation_id: str
    role: MessageRole
    content: str
    status: MessageStatus
    model_name: str | None
    error_code: str | None
    parent_message_id: str | None
    document_scope: Literal["all", "selected"] | None
    document_ids: list[str]
    sources: list[SourceResponse]
    tool_calls: list[ToolCallResponse] = []
    created_at: datetime
    updated_at: datetime


class MessageListResponse(BaseModel):
    items: list[MessageResponse]


class CancelResponse(BaseModel):
    message_id: str
    cancelled: bool
