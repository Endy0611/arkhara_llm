"""AI and retrieval settings (FR-4, FR-5). One row; created from config defaults on first read."""

from dataclasses import dataclass

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.config.settings import Settings
from app.exception.errors import ModelNotFoundError
from app.model.dto.request.settings_request import UpdateSettingsRequest
from app.model.dto.response.settings_response import SettingsResponse
from app.model.entity import AppSettings
from app.repository.app_settings_repository import AppSettingsRepository
from app.service.ollama_service import OllamaService, model_matches
from app.service.prompt_builder import DEFAULT_SYSTEM_PROMPT
from app.service.vector_store_service import SIMILARITY_METRIC
from app.utils.time import utc_now


@dataclass(frozen=True)
class EffectiveSettings:
    chat_model: str
    temperature: float
    top_k: int
    max_context_characters: int
    chunk_size: int
    chunk_overlap: int
    system_prompt: str
    tools_enabled: bool = False
    internet_tools_enabled: bool = False


class SettingsService:
    def __init__(self, sessions: async_sessionmaker[AsyncSession], config: Settings, ollama: OllamaService) -> None:
        self._sessions = sessions
        self._config = config
        self._ollama = ollama

    def _defaults(self) -> dict[str, object]:
        c = self._config
        return {
            "chat_model": c.ollama_chat_model,
            "temperature": c.default_temperature,
            "top_k": c.default_top_k,
            "max_context_characters": c.max_context_characters,
            "chunk_size": c.chunk_size,
            "chunk_overlap": c.chunk_overlap,
            "system_prompt": DEFAULT_SYSTEM_PROMPT,
            "tools_enabled": c.tools_enabled,
            "internet_tools_enabled": c.internet_tools_enabled,
            "updated_at": utc_now(),
        }

    async def _load(self, session: AsyncSession) -> AppSettings:
        repo = AppSettingsRepository(session)
        row = await repo.get()
        if row is None:
            await repo.insert_if_missing(self._defaults())
            await session.commit()
            row = await repo.get()
        assert row is not None
        return row

    async def get_effective(self) -> EffectiveSettings:
        async with self._sessions() as session:
            row = await self._load(session)
            return EffectiveSettings(
                chat_model=row.chat_model,
                temperature=row.temperature,
                top_k=min(row.top_k, self._config.max_top_k),
                max_context_characters=row.max_context_characters,
                chunk_size=row.chunk_size,
                chunk_overlap=row.chunk_overlap,
                system_prompt=row.system_prompt,
                tools_enabled=row.tools_enabled,
                internet_tools_enabled=row.internet_tools_enabled,
            )

    async def get(self) -> SettingsResponse:
        async with self._sessions() as session:
            return self._to_response(await self._load(session))

    async def update(self, request: UpdateSettingsRequest) -> SettingsResponse:
        async with self._sessions() as session:
            row = await self._load(session)
            if request.chat_model != row.chat_model:
                installed = [m.name for m in await self._ollama.list_models()]
                if not model_matches(request.chat_model, installed):
                    raise ModelNotFoundError(details={"model": request.chat_model})
            row.chat_model = request.chat_model
            row.temperature = request.temperature
            row.top_k = request.top_k
            row.max_context_characters = request.max_context_characters
            row.chunk_size = request.chunk_size
            row.chunk_overlap = request.chunk_overlap
            row.system_prompt = request.system_prompt
            row.updated_at = utc_now()
            await session.commit()
            return self._to_response(row)

    async def update_tools(self, tools_enabled: bool, internet_tools_enabled: bool) -> EffectiveSettings:
        async with self._sessions() as session:
            row = await self._load(session)
            row.tools_enabled = tools_enabled
            row.internet_tools_enabled = internet_tools_enabled
            row.updated_at = utc_now()
            await session.commit()
        return await self.get_effective()

    def _to_response(self, row: AppSettings) -> SettingsResponse:
        c = self._config
        return SettingsResponse(
            chat_model=row.chat_model,
            temperature=row.temperature,
            top_k=row.top_k,
            max_context_characters=row.max_context_characters,
            chunk_size=row.chunk_size,
            chunk_overlap=row.chunk_overlap,
            system_prompt=row.system_prompt,
            embedding_model=c.ollama_embedding_model,
            context_window=c.ollama_context_window,
            similarity_metric=SIMILARITY_METRIC,
            max_top_k=c.max_top_k,
            ollama_base_url=c.ollama_base_url,
            updated_at=row.updated_at,
        )
