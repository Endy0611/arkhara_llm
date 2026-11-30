"""System status and models (FR-2, FR-3). Each check fails independently and never leaks details."""

import asyncio
import uuid

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.config.database import get_migration_head
from app.config.logging import get_logger
from app.config.settings import Settings
from app.exception.errors import OllamaUnavailableError
from app.model.dto.response.system_response import (
    ApiComponent,
    ComponentStatus,
    ModelInfo,
    ModelsResponse,
    ModelStatus,
    OllamaComponent,
    SystemStatusResponse,
)
from app.repository.system_repository import SystemRepository
from app.security.path_guard import resolve_inside
from app.service.ollama_service import InstalledModel, OllamaService, model_matches
from app.service.settings_service import SettingsService
from app.service.vector_store_service import VectorStoreService
from app.utils.time import utc_now

logger = get_logger(__name__)

SCHEMA_OUTDATED = "Database schema is not up to date. Run: uv run alembic upgrade head"
DB_UNAVAILABLE = "Database is unavailable."
STORAGE_NOT_WRITABLE = "Local storage is not writable."
OLLAMA_NOT_REACHABLE = "Ollama is not reachable. Start Ollama on the host."


async def check_schema(sessions: async_sessionmaker[AsyncSession]) -> ComponentStatus:
    try:
        async with sessions() as session:
            repo = SystemRepository(session)
            await repo.ping()
            revision = await repo.schema_revision()
    except Exception as exc:
        logger.warning("sqlite_check_failed", error_code="STORAGE_ERROR", error_type=type(exc).__name__)
        return ComponentStatus(status="DOWN", message=DB_UNAVAILABLE)
    if revision is None or revision != get_migration_head():
        return ComponentStatus(status="DOWN", message=SCHEMA_OUTDATED)
    return ComponentStatus(status="UP")


def _probe_storage(config: Settings) -> None:
    probe = resolve_inside(config.upload_path, f".probe-{uuid.uuid4().hex}")
    probe.write_bytes(b"ok")
    probe.unlink()


class SystemService:
    def __init__(
        self,
        sessions: async_sessionmaker[AsyncSession],
        config: Settings,
        ollama: OllamaService,
        vector_store: VectorStoreService,
        settings_service: SettingsService,
    ) -> None:
        self._sessions = sessions
        self._config = config
        self._ollama = ollama
        self._vectors = vector_store
        self._settings = settings_service

    async def _storage(self) -> ComponentStatus:
        try:
            await asyncio.to_thread(_probe_storage, self._config)
        except Exception as exc:
            logger.warning("storage_check_failed", error_code="STORAGE_ERROR", error_type=type(exc).__name__)
            return ComponentStatus(status="DOWN", message=STORAGE_NOT_WRITABLE)
        return ComponentStatus(status="UP")

    async def _chroma(self) -> ComponentStatus:
        health = await self._vectors.health_check()
        return ComponentStatus(status=health.status, message=health.message)

    async def _installed(self) -> list[InstalledModel] | None:
        try:
            return await self._ollama.list_models(timeout=self._config.ollama_status_timeout_seconds)
        except OllamaUnavailableError:
            return None

    async def _chat_model_name(self, sqlite_up: bool) -> str:
        if not sqlite_up:
            return self._config.ollama_chat_model
        try:
            return (await self._settings.get_effective()).chat_model
        except Exception:
            return self._config.ollama_chat_model

    @staticmethod
    def _model_status(name: str, installed: list[InstalledModel] | None) -> ModelStatus:
        if installed is None:
            return ModelStatus(name=name, availability="UNKNOWN", install_command=f"ollama pull {name}")
        if model_matches(name, [m.name for m in installed]):
            return ModelStatus(name=name, availability="AVAILABLE", install_command=None)
        return ModelStatus(name=name, availability="MISSING", install_command=f"ollama pull {name}")

    async def status(self) -> SystemStatusResponse:
        sqlite, chroma, storage, installed = await asyncio.gather(
            check_schema(self._sessions), self._chroma(), self._storage(), self._installed()
        )
        chat_name = await self._chat_model_name(sqlite.status == "UP")
        ollama = OllamaComponent(
            status="UP" if installed is not None else "DOWN",
            message=None if installed is not None else OLLAMA_NOT_REACHABLE,
            base_url=self._config.ollama_base_url,
        )
        return SystemStatusResponse(
            api=ApiComponent(status="UP"),
            sqlite=sqlite,
            chroma=chroma,
            storage=storage,
            ollama=ollama,
            chat_model=self._model_status(chat_name, installed),
            embedding_model=self._model_status(self._config.ollama_embedding_model, installed),
            checked_at=utc_now(),
        )

    async def models(self) -> ModelsResponse:
        installed = await self._ollama.list_models()
        effective = await self._settings.get_effective()
        return ModelsResponse(
            models=[
                ModelInfo(
                    name=m.name,
                    size_bytes=m.size_bytes,
                    modified_at=m.modified_at,
                    family=m.family,
                    parameter_size=m.parameter_size,
                )
                for m in sorted(installed, key=lambda m: m.name)
            ],
            chat_model=effective.chat_model,
            embedding_model=self._config.ollama_embedding_model,
        )
