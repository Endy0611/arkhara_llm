"""FastAPI application factory. Schema comes from Alembic only; no create_all (RL-25)."""

import asyncio
import contextlib
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI
from starlette.middleware.trustedhost import TrustedHostMiddleware
from starlette.types import Scope

from app.config.database import build_engine, build_session_factory
from app.config.dependencies import get_caller
from app.config.logging import configure_logging, get_logger
from app.config.middleware import (
    InternalTokenMiddleware,
    PublicCorsMiddleware,
    PublicHostGate,
    RequestContextMiddleware,
    RequestGuardMiddleware,
    ScopedCORSMiddleware,
)
from app.config.settings import APP_VERSION, Settings, get_settings
from app.controller import (
    bot_controller,
    chat_controller,
    conversation_controller,
    document_controller,
    public_controller,
    retrieval_controller,
    system_controller,
    tools_controller,
)
from app.exception.handlers import register_exception_handlers
from app.repository.bot_repository import BotRepository
from app.service.chat_service import GenerationRegistry
from app.service.document_processor import DocumentProcessor
from app.service.file_storage_service import FileStorageService
from app.service.mcp_client_service import McpManager
from app.service.ollama_service import OllamaService
from app.service.ownership_service import LegacyAdoption
from app.service.rate_limiter import PublicLimiter
from app.service.recovery_service import ensure_storage_dirs, recover_interrupted_work
from app.service.retention_service import RetentionService
from app.service.vector_store_service import VectorStoreService

logger = get_logger(__name__)
MULTIPART_OVERHEAD_BYTES = 1024 * 1024


def create_app(settings: Settings | None = None) -> FastAPI:
    config = settings or get_settings()
    configure_logging(config)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        ensure_storage_dirs(config)
        engine = build_engine(config)
        sessions = build_session_factory(engine)
        storage = FileStorageService(config.upload_path)
        vector_store = VectorStoreService(config.chroma_path, config.ollama_embedding_model)
        app.state.settings = config
        app.state.session_factory = sessions
        app.state.file_storage = storage
        app.state.vector_store = vector_store
        app.state.ollama_service = OllamaService(
            config.ollama_base_url,
            config.ollama_timeout_seconds,
            config.ollama_status_timeout_seconds,
            think=config.ollama_think,
        )
        app.state.document_processor = DocumentProcessor(
            sessions, storage, vector_store, config.max_concurrent_processing
        )
        app.state.generation_registry = GenerationRegistry()
        app.state.legacy_adoption = LegacyAdoption()
        app.state.public_limiter = PublicLimiter(
            per_visitor_per_minute=config.public_rate_limit_per_minute,
            per_ip_per_minute=config.public_ip_rate_limit_per_minute,
            daily_cap=config.public_daily_message_cap,
            max_concurrent=config.public_max_concurrent_generations,
            lease_timeout_seconds=config.ollama_timeout_seconds * 2 + 60,
        )
        mcp = McpManager(config.mcp_config_file)
        app.state.mcp_manager = mcp
        await recover_interrupted_work(sessions)
        await mcp.start()
        retention = asyncio.create_task(
            RetentionService(sessions, config.bot_conversation_retention_days).run_forever()
        )
        logger.info("startup_complete", app_env=config.app_env, version=APP_VERSION)
        try:
            yield
        finally:
            retention.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await retention
            await mcp.close()
            await engine.dispose()

    docs_enabled = not config.is_production
    app = FastAPI(
        title=config.app_name,
        version=APP_VERSION,
        description="Private, local-first document Q&A over your PDFs (RAG with local Ollama).",
        lifespan=lifespan,
        docs_url="/docs" if docs_enabled else None,
        redoc_url="/redoc" if docs_enabled else None,
        openapi_url="/openapi.json" if docs_enabled else None,
    )
    register_exception_handlers(app)

    async def public_bot_origins(scope: Scope, bot_id: str) -> list[str] | None:
        async with scope["app"].state.session_factory() as session:
            bot = await BotRepository(session).get(bot_id)
        return None if bot is None else list(bot.allowed_origins)

    # Request order (outermost first): context, trusted host, public host gate, internal token, guard,
    # per-bot CORS, Studio CORS.
    app.add_middleware(
        ScopedCORSMiddleware,
        allow_origins=config.cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["Content-Type", "X-Request-ID"],
        expose_headers=["X-Request-ID"],
    )
    app.add_middleware(PublicCorsMiddleware, origins_for=public_bot_origins)
    app.add_middleware(
        RequestGuardMiddleware,
        allowed_origins=config.cors_origins,
        max_body_bytes=config.max_upload_bytes * config.max_upload_files + MULTIPART_OVERHEAD_BYTES,
    )
    # Inside the host gate: the Next.js server proves itself with a shared secret (a no-op while the token is empty).
    app.add_middleware(InternalTokenMiddleware, token=config.internal_api_token)
    app.add_middleware(PublicHostGate, public_host=config.public_host)
    # Blocks DNS-rebinding style access: only expected Host headers are served. The public host is always allowed.
    app.add_middleware(
        TrustedHostMiddleware,
        allowed_hosts=[*config.allowed_hosts, *([config.public_host] if config.public_host else [])],
    )
    app.add_middleware(RequestContextMiddleware)

    app.include_router(system_controller.health_router)
    # Every admin route needs the signed-in user (X-User-Id, decision D-32); /health and /public/* do not.
    signed_in = [Depends(get_caller)]
    for module in (
        system_controller,
        document_controller,
        conversation_controller,
        chat_controller,
        retrieval_controller,
        tools_controller,
        bot_controller,
    ):
        app.include_router(module.router, prefix=config.api_prefix, dependencies=signed_in)
    app.include_router(public_controller.router)
    return app


def _default_app() -> FastAPI:
    return create_app()


app = _default_app()
