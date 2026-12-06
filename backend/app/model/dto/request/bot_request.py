from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, field_validator

from app.config.limits import (
    BOT_DESCRIPTION_MAX,
    BOT_DOCUMENTS_MAX,
    BOT_LAUNCHER_LABEL_MAX,
    BOT_NAME_MAX,
    BOT_QUESTION_MAX,
    BOT_SUGGESTED_QUESTION_MAX,
    BOT_SUGGESTED_QUESTIONS_MAX,
    BOT_THEME_TITLE_MAX,
    BOT_WELCOME_MAX,
    MODEL_NAME_MAX,
    QUESTION_MAX,
    SYSTEM_PROMPT_MAX,
    TEMPERATURE_MAX,
    TEMPERATURE_MIN,
    TOP_K_MIN,
)

Stripped = StringConstraints(strip_whitespace=True)
BotName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=BOT_NAME_MAX)]
BotStatusValue = Literal["DRAFT", "PUBLISHED", "DISABLED"]


class CreateBotRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: BotName
    description: Annotated[str, StringConstraints(strip_whitespace=True, max_length=BOT_DESCRIPTION_MAX)] = ""


class ThemeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    primary_color: Annotated[str, StringConstraints(pattern=r"^#[0-9a-fA-F]{6}$")]
    position: Literal["bottom-right", "bottom-left"]
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=BOT_THEME_TITLE_MAX)]
    launcher_label: Annotated[str, StringConstraints(strip_whitespace=True, max_length=BOT_LAUNCHER_LABEL_MAX)] | None

    @field_validator("primary_color")
    @classmethod
    def _lower(cls, value: str) -> str:
        return value.lower()

    @field_validator("launcher_label")
    @classmethod
    def _blank_label(cls, value: str | None) -> str | None:
        return value or None


class UpdateBotRequest(BaseModel):
    """All editable fields are required (PUT replaces them)."""

    model_config = ConfigDict(extra="forbid")

    name: BotName
    description: Annotated[str, StringConstraints(strip_whitespace=True, max_length=BOT_DESCRIPTION_MAX)]
    system_prompt: Annotated[str, StringConstraints(strip_whitespace=True, max_length=SYSTEM_PROMPT_MAX)] | None
    chat_model: Annotated[str, StringConstraints(strip_whitespace=True, max_length=MODEL_NAME_MAX)] | None
    temperature: float = Field(ge=TEMPERATURE_MIN, le=TEMPERATURE_MAX)
    top_k: int = Field(ge=TOP_K_MIN)
    welcome_message: Annotated[str, StringConstraints(strip_whitespace=True, max_length=BOT_WELCOME_MAX)]
    suggested_questions: list[
        Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=BOT_SUGGESTED_QUESTION_MAX)]
    ] = Field(max_length=BOT_SUGGESTED_QUESTIONS_MAX)
    language: Literal["auto", "en", "km"]
    show_sources: bool
    theme: ThemeRequest

    @field_validator("system_prompt", "chat_model")
    @classmethod
    def _blank_is_default(cls, value: str | None) -> str | None:
        return value or None


class SetBotDocumentsRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    document_ids: list[UUID] = Field(max_length=BOT_DOCUMENTS_MAX)


class SetBotOriginsRequest(BaseModel):
    """Counts and formats are checked by the service so every origin problem is INVALID_ORIGIN."""

    model_config = ConfigDict(extra="forbid")

    origins: list[str]


class SetBotStatusRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: BotStatusValue


class PlaygroundRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=QUESTION_MAX)]
    conversation_id: UUID | None = None


class PublicChatRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=BOT_QUESTION_MAX)]
    visitor_id: Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{16,64}$")]
