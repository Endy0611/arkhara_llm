from datetime import datetime

from sqlalchemy import CheckConstraint, Float, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.model.entity.base import Base, UTCDateTime

ROLE_USER = "USER"
ROLE_ASSISTANT = "ASSISTANT"
MSG_COMPLETE = "COMPLETE"
MSG_GENERATING = "GENERATING"
MSG_FAILED = "FAILED"
MSG_CANCELLED = "CANCELLED"


class Message(Base):
    """A chat message. Assistant messages also carry their retrieval run (decision D-9)."""

    __tablename__ = "messages"
    __table_args__ = (
        CheckConstraint("role IN ('USER', 'ASSISTANT')", name="ck_messages_role"),
        CheckConstraint("status IN ('COMPLETE', 'GENERATING', 'FAILED', 'CANCELLED')", name="ck_messages_status"),
        Index("ix_messages_conversation_created", "conversation_id", "created_at"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    conversation_id: Mapped[str] = mapped_column(String(36), ForeignKey("conversations.id", ondelete="CASCADE"))
    role: Mapped[str] = mapped_column(String(16))
    content: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(16))
    model_name: Mapped[str | None] = mapped_column(String(200), nullable=True)
    temperature: Mapped[float | None] = mapped_column(Float, nullable=True)
    parent_message_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("messages.id", ondelete="SET NULL"), nullable=True, index=True
    )
    document_scope: Mapped[str | None] = mapped_column(String(16), nullable=True)
    document_ids: Mapped[str | None] = mapped_column(Text, nullable=True)
    top_k: Mapped[int | None] = mapped_column(Integer, nullable=True)
    embedding_model: Mapped[str | None] = mapped_column(String(200), nullable=True)
    retrieval_duration_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    error_code: Mapped[str | None] = mapped_column(String(64), nullable=True)
    # JSON list of tool calls made while answering (decision D-19).
    tool_calls: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime)
