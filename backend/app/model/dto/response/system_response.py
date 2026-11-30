from datetime import datetime
from typing import Literal

from pydantic import BaseModel

ComponentState = Literal["UP", "DOWN"]
Availability = Literal["AVAILABLE", "MISSING", "UNKNOWN"]


class HealthResponse(BaseModel):
    status: Literal["ok"]
    app_name: str
    version: str


class ApiComponent(BaseModel):
    status: Literal["UP"]


class ComponentStatus(BaseModel):
    status: ComponentState
    message: str | None = None


class OllamaComponent(ComponentStatus):
    base_url: str


class ModelStatus(BaseModel):
    name: str
    availability: Availability
    install_command: str | None


class SystemStatusResponse(BaseModel):
    api: ApiComponent
    sqlite: ComponentStatus
    chroma: ComponentStatus
    storage: ComponentStatus
    ollama: OllamaComponent
    chat_model: ModelStatus
    embedding_model: ModelStatus
    checked_at: datetime


class ModelInfo(BaseModel):
    name: str
    size_bytes: int | None
    modified_at: datetime | None
    family: str | None
    parameter_size: str | None


class ModelsResponse(BaseModel):
    models: list[ModelInfo]
    chat_model: str
    embedding_model: str
