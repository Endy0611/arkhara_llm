from typing import Literal

from pydantic import BaseModel


class PublicTheme(BaseModel):
    primary_color: str
    position: Literal["bottom-right", "bottom-left"]
    title: str
    launcher_label: str | None


class PublicConfigResponse(BaseModel):
    id: str
    name: str
    welcome_message: str
    suggested_questions: list[str]
    language: Literal["auto", "en", "km"]
    show_sources: bool
    theme: PublicTheme


class PublicHistoryItem(BaseModel):
    role: Literal["USER", "ASSISTANT"]
    content: str


class PublicHistoryResponse(BaseModel):
    items: list[PublicHistoryItem]
