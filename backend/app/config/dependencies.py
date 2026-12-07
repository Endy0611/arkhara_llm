"""FastAPI dependency providers. Long-lived objects live on app.state; services are built per request."""

from typing import Annotated

from fastapi import Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.config.settings import Settings
from app.exception.errors import ForbiddenError
from app.security.caller import Caller, caller_from_headers
from app.service.backup_service import BackupService
from app.service.bot_chat_service import BotChatService
from app.service.bot_key_service import BotKeyService
from app.service.bot_service import BotService
from app.service.chat_service import ChatService, GenerationRegistry
from app.service.conversation_service import ConversationService
from app.service.document_processor import DocumentProcessor
from app.service.document_service import DocumentService
from app.service.embedding_service import EmbeddingService
from app.service.file_storage_service import FileStorageService
from app.service.mcp_client_service import McpManager
from app.service.ollama_service import OllamaService
from app.service.ownership_service import LegacyAdoption
from app.service.rate_limiter import PublicLimiter
from app.service.retrieval_service import RetrievalService
from app.service.settings_service import SettingsService
from app.service.system_service import SystemService
from app.service.tool_service import ToolService
from app.service.vector_store_service import VectorStoreService


def get_config(request: Request) -> Settings:
    return request.app.state.settings


def get_sessions(request: Request) -> async_sessionmaker[AsyncSession]:
    return request.app.state.session_factory


def get_ollama_service(request: Request) -> OllamaService:
    return request.app.state.ollama_service


def get_vector_store(request: Request) -> VectorStoreService:
    return request.app.state.vector_store


def get_file_storage(request: Request) -> FileStorageService:
    return request.app.state.file_storage


def get_document_processor(request: Request) -> DocumentProcessor:
    return request.app.state.document_processor


def get_generation_registry(request: Request) -> GenerationRegistry:
    return request.app.state.generation_registry


def get_mcp_manager(request: Request) -> McpManager | None:
    return getattr(request.app.state, "mcp_manager", None)


ConfigDep = Annotated[Settings, Depends(get_config)]
SessionsDep = Annotated[async_sessionmaker[AsyncSession], Depends(get_sessions)]


async def get_caller(request: Request, sessions: SessionsDep) -> Caller:
    """The signed-in user from X-User-Id / X-User-Role. Trusted only behind InternalTokenMiddleware.

    Applied to every admin router (main.py), so a request without a user is refused with 401 before any handler.
    """
    caller = caller_from_headers(request.headers.get("x-user-id"), request.headers.get("x-user-role"))
    adoption: LegacyAdoption = request.app.state.legacy_adoption
    await adoption.ensure(sessions, caller)
    return caller


CallerDep = Annotated[Caller, Depends(get_caller)]


def require_admin(caller: CallerDep) -> Caller:
    if not caller.is_admin:
        raise ForbiddenError()
    return caller


AdminDep = Annotated[Caller, Depends(require_admin)]
OllamaDep = Annotated[OllamaService, Depends(get_ollama_service)]
VectorDep = Annotated[VectorStoreService, Depends(get_vector_store)]


def get_settings_service(sessions: SessionsDep, config: ConfigDep, ollama: OllamaDep) -> SettingsService:
    return SettingsService(sessions, config, ollama)


SettingsServiceDep = Annotated[SettingsService, Depends(get_settings_service)]


def get_embedding_service(config: ConfigDep, ollama: OllamaDep) -> EmbeddingService:
    return EmbeddingService(
        ollama,
        config.ollama_embedding_model,
        config.embedding_batch_size,
        config.embedding_document_prefix,
        config.embedding_query_prefix,
    )


def get_system_service(
    sessions: SessionsDep, config: ConfigDep, ollama: OllamaDep, vectors: VectorDep, settings: SettingsServiceDep
) -> SystemService:
    return SystemService(sessions, config, ollama, vectors, settings)


def get_document_service(
    sessions: SessionsDep,
    config: ConfigDep,
    vectors: VectorDep,
    settings: SettingsServiceDep,
    storage: Annotated[FileStorageService, Depends(get_file_storage)],
) -> DocumentService:
    return DocumentService(sessions, config, storage, vectors, settings)


def get_backup_service(config: ConfigDep) -> BackupService:
    return BackupService(config)


def get_conversation_service(sessions: SessionsDep) -> ConversationService:
    return ConversationService(sessions)


def get_tool_service(
    sessions: SessionsDep, config: ConfigDep, mcp: Annotated[McpManager | None, Depends(get_mcp_manager)]
) -> ToolService:
    return ToolService(config, sessions, mcp)


ToolServiceDep = Annotated[ToolService, Depends(get_tool_service)]


def get_chat_service(
    sessions: SessionsDep,
    config: ConfigDep,
    ollama: OllamaDep,
    vectors: VectorDep,
    settings: SettingsServiceDep,
    embeddings: Annotated[EmbeddingService, Depends(get_embedding_service)],
    registry: Annotated[GenerationRegistry, Depends(get_generation_registry)],
    tools: ToolServiceDep,
) -> ChatService:
    return ChatService(
        sessions,
        config,
        settings,
        RetrievalService(sessions, vectors, hybrid=config.hybrid_search),
        embeddings,
        ollama,
        registry,
        tools,
    )


ChatServiceDep = Annotated[ChatService, Depends(get_chat_service)]


def get_public_limiter(request: Request) -> PublicLimiter:
    return request.app.state.public_limiter


def get_bot_service(sessions: SessionsDep, config: ConfigDep, ollama: OllamaDep) -> BotService:
    return BotService(sessions, config, ollama)


def get_bot_key_service(sessions: SessionsDep) -> BotKeyService:
    return BotKeyService(sessions)


def get_bot_chat_service(
    sessions: SessionsDep,
    config: ConfigDep,
    chat: ChatServiceDep,
    keys: Annotated[BotKeyService, Depends(get_bot_key_service)],
    limiter: Annotated[PublicLimiter, Depends(get_public_limiter)],
) -> BotChatService:
    return BotChatService(sessions, config, chat, keys, limiter)
