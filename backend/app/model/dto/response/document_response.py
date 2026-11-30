from datetime import datetime
from typing import Literal

from pydantic import BaseModel

DocumentStatus = Literal["PROCESSING", "READY", "FAILED"]


class UploadItemResponse(BaseModel):
    filename: str
    id: str | None
    status: Literal["PROCESSING", "REJECTED"]
    message: str
    error_code: str | None = None


class UploadResponse(BaseModel):
    items: list[UploadItemResponse]
    accepted: int
    rejected: int


class DocumentResponse(BaseModel):
    id: str
    filename: str
    file_size: int
    checksum: str
    status: DocumentStatus
    error_message: str | None
    page_count: int | None
    chunk_count: int
    embedding_model: str
    chunk_size: int
    chunk_overlap: int
    processing_duration_ms: int | None
    created_at: datetime
    updated_at: datetime


class DocumentCounts(BaseModel):
    total: int
    ready: int
    processing: int
    failed: int
    # READY documents whose embedding model differs from the configured one (they need Reprocess all).
    outdated: int


class DocumentListResponse(BaseModel):
    items: list[DocumentResponse]
    total: int
    page: int
    size: int
    counts: DocumentCounts


class ChunkResponse(BaseModel):
    id: str
    page_number: int
    chunk_index: int
    content: str
    token_count: int
    token_count_estimated: Literal[True] = True
    character_count: int


class ChunkListResponse(BaseModel):
    items: list[ChunkResponse]
    total: int
    page: int
    size: int


class PreviewPage(BaseModel):
    page_number: int
    text: str


class DocumentPreviewResponse(BaseModel):
    document_id: str
    page_count: int
    pages: list[PreviewPage]
    truncated: bool


class ReprocessAllResponse(BaseModel):
    queued: int
    skipped: int


class ReprocessResponse(BaseModel):
    id: str
    status: DocumentStatus
    message: str
