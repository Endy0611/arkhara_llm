from datetime import datetime
from typing import Literal

from pydantic import BaseModel

BotStatus = Literal["DRAFT", "PUBLISHED", "DISABLED"]


class ThemeResponse(BaseModel):
    primary_color: str
    position: Literal["bottom-right", "bottom-left"]
    title: str
    launcher_label: str | None


class BotKeyResponse(BaseModel):
    id: str
    prefix: str
    created_at: datetime
    last_used_at: datetime | None
    revoked_at: datetime | None


class BotResponse(BaseModel):
    id: str
    name: str
    slug: str
    description: str
    status: BotStatus
    system_prompt: str | None
    chat_model: str | None
    temperature: float
    top_k: int
    welcome_message: str
    suggested_questions: list[str]
    language: Literal["auto", "en", "km"]
    show_sources: bool
    theme: ThemeResponse
    allowed_origins: list[str]
    document_ids: list[str]
    keys: list[BotKeyResponse]
    created_at: datetime
    updated_at: datetime


class BotSummaryResponse(BaseModel):
    id: str
    name: str
    slug: str
    status: BotStatus
    document_count: int
    conversation_count: int
    updated_at: datetime


class BotListResponse(BaseModel):
    items: list[BotSummaryResponse]
    total: int


class CreatedKeyResponse(BaseModel):
    """The only time the full key is returned."""

    id: str
    key: str
    prefix: str
    created_at: datetime


class EmbedResponse(BaseModel):
    public_base_url: str | None
    widget_url: str | None
    snippet_template: str | None


class DailyCount(BaseModel):
    date: str
    messages: int


class BotStatsResponse(BaseModel):
    days: int
    conversations: int
    messages: int
    unanswered: int
    daily: list[DailyCount]


class BotConversationResponse(BaseModel):
    id: str
    visitor_label: str
    message_count: int
    last_message_at: datetime | None
    unanswered: bool


class BotConversationListResponse(BaseModel):
    items: list[BotConversationResponse]
    total: int
    page: int
    size: int
