from datetime import datetime
from typing import Literal

from pydantic import BaseModel


class SettingsResponse(BaseModel):
    chat_model: str
    temperature: float
    top_k: int
    max_context_characters: int
    chunk_size: int
    chunk_overlap: int
    system_prompt: str
    embedding_model: str
    context_window: int
    similarity_metric: Literal["cosine"]
    max_top_k: int
    ollama_base_url: str
    updated_at: datetime
