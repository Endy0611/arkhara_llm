"""All entities are imported here so `Base.metadata` is complete for Alembic."""

from app.model.entity.app_settings import DEFAULT_SETTINGS_ID, AppSettings
from app.model.entity.base import Base, UTCDateTime
from app.model.entity.bot import (
    BOT_DISABLED,
    BOT_DRAFT,
    BOT_PUBLISHED,
    PLAYGROUND_VISITOR,
    Bot,
    BotDocument,
    BotKey,
)
from app.model.entity.conversation import Conversation
from app.model.entity.document import STATUS_FAILED, STATUS_PROCESSING, STATUS_READY, Document
from app.model.entity.document_chunk import DocumentChunk
from app.model.entity.message import (
    MSG_CANCELLED,
    MSG_COMPLETE,
    MSG_FAILED,
    MSG_GENERATING,
    ROLE_ASSISTANT,
    ROLE_USER,
    Message,
)
from app.model.entity.message_source import MessageSource

__all__ = [
    "BOT_DISABLED",
    "BOT_DRAFT",
    "BOT_PUBLISHED",
    "DEFAULT_SETTINGS_ID",
    "MSG_CANCELLED",
    "MSG_COMPLETE",
    "MSG_FAILED",
    "MSG_GENERATING",
    "PLAYGROUND_VISITOR",
    "ROLE_ASSISTANT",
    "ROLE_USER",
    "STATUS_FAILED",
    "STATUS_PROCESSING",
    "STATUS_READY",
    "AppSettings",
    "Base",
    "Bot",
    "BotDocument",
    "BotKey",
    "Conversation",
    "Document",
    "DocumentChunk",
    "Message",
    "MessageSource",
    "UTCDateTime",
]
