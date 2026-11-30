from sqlalchemy import Boolean, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.model.entity.base import Base


class MessageSource(Base):
    """Snapshot of one chunk used in an answer's context. chunk_id has no FK on purpose (decision D-4)."""

    __tablename__ = "message_sources"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    message_id: Mapped[str] = mapped_column(String(36), ForeignKey("messages.id", ondelete="CASCADE"), index=True)
    document_id: Mapped[str] = mapped_column(String(36), ForeignKey("documents.id", ondelete="CASCADE"), index=True)
    chunk_id: Mapped[str] = mapped_column(String(128))
    document_name_snapshot: Mapped[str] = mapped_column(String(255))
    page_number: Mapped[int] = mapped_column(Integer)
    rank: Mapped[int] = mapped_column(Integer)
    source_label: Mapped[int] = mapped_column(Integer)
    cosine_distance: Mapped[float] = mapped_column(Float)
    excerpt_snapshot: Mapped[str] = mapped_column(Text)
    cited: Mapped[bool] = mapped_column(Boolean, default=False)
    # How retrieval found the chunk: "vector", "keyword" or "both". NULL for answers before migration 0003.
    match_type: Mapped[str | None] = mapped_column(String(16), nullable=True)
