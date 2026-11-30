from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, ValidationInfo, field_validator

from app.config.limits import (
    CHUNK_SIZE_MAX,
    CHUNK_SIZE_MIN,
    MAX_CONTEXT_CHARACTERS_MAX,
    MAX_CONTEXT_CHARACTERS_MIN,
    MAX_TOP_K_LIMIT,
    MODEL_NAME_MAX,
    SYSTEM_PROMPT_MAX,
    TEMPERATURE_MAX,
    TEMPERATURE_MIN,
    TOP_K_MIN,
)


class UpdateSettingsRequest(BaseModel):
    """All editable fields are required; read-only fields are rejected as unknown (FR-5)."""

    model_config = ConfigDict(extra="forbid")

    chat_model: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=MODEL_NAME_MAX)]
    temperature: float = Field(ge=TEMPERATURE_MIN, le=TEMPERATURE_MAX)
    top_k: int = Field(ge=TOP_K_MIN, le=MAX_TOP_K_LIMIT)
    max_context_characters: int = Field(ge=MAX_CONTEXT_CHARACTERS_MIN, le=MAX_CONTEXT_CHARACTERS_MAX)
    chunk_size: int = Field(ge=CHUNK_SIZE_MIN, le=CHUNK_SIZE_MAX)
    chunk_overlap: int = Field(ge=0)
    system_prompt: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=SYSTEM_PROMPT_MAX)]

    @field_validator("chunk_overlap")
    @classmethod
    def _overlap_below_half(cls, value: int, info: ValidationInfo) -> int:
        chunk_size = info.data.get("chunk_size")
        if isinstance(chunk_size, int) and value * 2 >= chunk_size:
            raise ValueError("chunk_overlap must be less than half of chunk_size")
        return value
