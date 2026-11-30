"""FastAPI application factory. Schema comes from Alembic only; no create_all (RL-25)."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.trustedhost import TrustedHostMiddleware

from app.config.database import build_engine, build_session_factory
from app.config.logging import configure_logging, get_logger
from app.config.middleware import RequestContextMiddleware, RequestGuardMiddleware
from app.config.settings import APP_VERSION, Settings, get_settings
from app.controller import (
    chat_controller,
    conversation_controller,
    document_controller,
    retrieval_controller,
    system_controller,
    tools_controller,
)
from app.exception.handlers import register_exception_handlers
from app.service.chat_service import GenerationRegistry
from app.service.document_processor import DocumentProcessor
from app.service.file_storage_service import FileStorageService
from app.service.mcp_client_service import McpManager
from app.service.ollama_service import OllamaService
from app.service.recovery_service import ensure_storage_dirs, recover_interrupted_work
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
        mcp = McpManager(config.mcp_config_file)
        app.state.mcp_manager = mcp
        await recover_interrupted_work(sessions)
        await mcp.start()
        logger.info("startup_complete", app_env=config.app_env, version=APP_VERSION)
        try:
            yield
        finally:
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
    app.add_middleware(
        CORSMiddleware,
        allow_origins=config.cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["Content-Type", "X-Request-ID"],
        expose_headers=["X-Request-ID"],
    )
    app.add_middleware(
        RequestGuardMiddleware,
        allowed_origins=config.cors_origins,
        max_body_bytes=config.max_upload_bytes * config.max_upload_files + MULTIPART_OVERHEAD_BYTES,
    )
    # Blocks DNS-rebinding style access: only expected Host headers are served.
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=config.allowed_hosts)
    app.add_middleware(RequestContextMiddleware)

    app.include_router(system_controller.health_router)
    for module in (
        system_controller,
        document_controller,
        conversation_controller,
        chat_controller,
        retrieval_controller,
        tools_controller,
    ):
        app.include_router(module.router, prefix=config.api_prefix)
    return app


def _default_app() -> FastAPI:
    return create_app()


app = _default_app()
