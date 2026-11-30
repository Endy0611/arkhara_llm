from datetime import datetime

from sqlalchemy import Boolean, Float, Integer, String, Text, true
from sqlalchemy.orm import Mapped, mapped_column

from app.model.entity.base import Base, UTCDateTime

DEFAULT_SETTINGS_ID = "default"


class AppSettings(Base):
    __tablename__ = "app_settings"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)
    chat_model: Mapped[str] = mapped_column(String(200))
    temperature: Mapped[float] = mapped_column(Float)
    top_k: Mapped[int] = mapped_column(Integer)
    max_context_characters: Mapped[int] = mapped_column(Integer)
    chunk_size: Mapped[int] = mapped_column(Integer)
    chunk_overlap: Mapped[int] = mapped_column(Integer)
    system_prompt: Mapped[str] = mapped_column(Text)
    tools_enabled: Mapped[bool] = mapped_column(Boolean, server_default=true())
    internet_tools_enabled: Mapped[bool] = mapped_column(Boolean, server_default="0")
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime)
