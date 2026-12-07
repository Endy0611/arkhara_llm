from datetime import datetime

from sqlalchemy import ForeignKey, Index, String
from sqlalchemy.orm import Mapped, mapped_column

from app.model.entity.base import Base, UTCDateTime


class Conversation(Base):
    __tablename__ = "conversations"
    __table_args__ = (Index("ix_conversations_bot_visitor", "bot_id", "visitor_id"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    title: Mapped[str] = mapped_column(String(120))
    created_at: Mapped[datetime] = mapped_column(UTCDateTime)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime, index=True)
    # RAG Studio: visitor chats belong to a bot. The personal list shows only rows where bot_id IS NULL.
    bot_id: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("bots.id", ondelete="CASCADE"), nullable=True, index=True
    )
    visitor_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    # The user who owns it; for a bot conversation, the bot's owner (decision D-32).
    owner_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
