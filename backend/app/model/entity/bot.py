from datetime import datetime
from typing import Any

from sqlalchemy import JSON, Boolean, CheckConstraint, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.model.entity.base import Base, UTCDateTime

BOT_DRAFT = "DRAFT"
BOT_PUBLISHED = "PUBLISHED"
BOT_DISABLED = "DISABLED"
PLAYGROUND_VISITOR = "playground"


class Bot(Base):
    """A chatbot built from a chosen set of Ready documents (RAG Studio, decision D-30)."""

    __tablename__ = "bots"
    __table_args__ = (CheckConstraint("status IN ('DRAFT', 'PUBLISHED', 'DISABLED')", name="ck_bots_status"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    name: Mapped[str] = mapped_column(String(80))
    slug: Mapped[str] = mapped_column(String(60), unique=True)
    description: Mapped[str] = mapped_column(String(500), default="")
    status: Mapped[str] = mapped_column(String(16), index=True)
    # NULL = the default bot prompt; NULL chat_model = the global chat model.
    system_prompt: Mapped[str | None] = mapped_column(Text, nullable=True)
    chat_model: Mapped[str | None] = mapped_column(String(200), nullable=True)
    temperature: Mapped[float] = mapped_column(Float)
    top_k: Mapped[int] = mapped_column(Integer)
    welcome_message: Mapped[str] = mapped_column(String(300), default="")
    suggested_questions: Mapped[list[str]] = mapped_column(JSON)
    language: Mapped[str] = mapped_column(String(8), default="auto")
    show_sources: Mapped[bool] = mapped_column(Boolean, default=True)
    theme: Mapped[dict[str, Any]] = mapped_column(JSON)
    allowed_origins: Mapped[list[str]] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime)
    owner_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)


class BotDocument(Base):
    __tablename__ = "bot_documents"

    bot_id: Mapped[str] = mapped_column(String(36), ForeignKey("bots.id", ondelete="CASCADE"), primary_key=True)
    document_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("documents.id", ondelete="CASCADE"), primary_key=True, index=True
    )


class BotKey(Base):
    """A publishable key. Only the SHA-256 of the key is stored; the full key is shown once."""

    __tablename__ = "bot_keys"

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    bot_id: Mapped[str] = mapped_column(String(36), ForeignKey("bots.id", ondelete="CASCADE"), index=True)
    prefix: Mapped[str] = mapped_column(String(12))
    key_hash: Mapped[str] = mapped_column(String(64), unique=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime)
    last_used_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
    revoked_at: Mapped[datetime | None] = mapped_column(UTCDateTime, nullable=True)
