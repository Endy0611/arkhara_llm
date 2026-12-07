"""Application configuration (FR-8). All tunables come from the environment or `backend/.env`."""

import re
import tomllib
from functools import lru_cache
from pathlib import Path
from typing import Annotated, Literal

from pydantic import Field, PositiveFloat, PositiveInt, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

from app.config.limits import MAX_TOP_K_LIMIT, TEMPERATURE_MAX, TEMPERATURE_MIN

BACKEND_DIR = Path(__file__).resolve().parents[2]
SQLITE_URL_PREFIX = "sqlite+aiosqlite:///"
_ORIGIN = re.compile(r"^https?://[A-Za-z0-9.\-]+(:\d{1,5})?$")
_HOSTNAME = re.compile(r"^[a-z0-9]([a-z0-9.\-]*[a-z0-9])?$")


def _read_version() -> str:
    try:
        with (BACKEND_DIR / "pyproject.toml").open("rb") as fh:
            return str(tomllib.load(fh)["project"]["version"])
    except (OSError, KeyError, tomllib.TOMLDecodeError):
        return "0.0.0"


APP_VERSION = _read_version()


def _resolve(raw: str) -> Path:
    path = Path(raw)
    return (path if path.is_absolute() else BACKEND_DIR / path).resolve()


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=BACKEND_DIR / ".env", env_file_encoding="utf-8", extra="ignore", case_sensitive=False
    )

    app_name: str = "អក្ខរា"
    app_env: Literal["development", "test", "production"] = "development"
    api_prefix: str = "/api/v1"
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR"] = "INFO"

    ollama_base_url: str = "http://localhost:11434"
    ollama_chat_model: str = Field(default="qwen3:8b", min_length=1)
    ollama_embedding_model: str = Field(default="embeddinggemma", min_length=1)
    ollama_timeout_seconds: PositiveFloat = 120
    ollama_status_timeout_seconds: PositiveFloat = 3
    ollama_context_window: PositiveInt = 8192

    database_url: str = f"{SQLITE_URL_PREFIX}./storage/sqlite/docuchat.db"
    chroma_persist_dir: str = "./storage/chroma"
    upload_dir: str = "./storage/uploads"

    max_upload_size_mb: PositiveInt = 20
    max_upload_files: PositiveInt = 5
    max_concurrent_processing: PositiveInt = 1
    embedding_batch_size: PositiveInt = 16
    # EmbeddingGemma's documented task prompts. Set both to "" for models without prompt formats.
    embedding_document_prefix: str = "title: none | text: "
    embedding_query_prefix: str = "task: search result | query: "
    # "auto": models that report the "thinking" capability think in a hidden field, so reasoning never leaks into
    # the answer (think=false is ignored by some builds, e.g. qwen3:4b). "true" / "false" force the setting.
    ollama_think: Literal["auto", "true", "false"] = "auto"
    preview_max_characters: PositiveInt = 60000

    chunk_size: PositiveInt = 800
    chunk_overlap: int = Field(default=120, ge=0)

    default_top_k: int = Field(default=3, ge=1)
    max_top_k: int = Field(default=10, ge=1, le=MAX_TOP_K_LIMIT)

    default_temperature: float = Field(default=0.2, ge=TEMPERATURE_MIN, le=TEMPERATURE_MAX)
    max_context_characters: PositiveInt = 18000
    # Fuse vector search with an FTS5 keyword search (Reciprocal Rank Fusion). False = vector only.
    hybrid_search: bool = True
    # Follow-up questions: earlier completed question/answer pairs sent with the prompt. 0 disables.
    history_turns: int = Field(default=3, ge=0, le=10)
    history_max_characters: PositiveInt = 4000

    cors_origins: Annotated[list[str], NoDecode] = ["http://localhost:3000"]
    # Host headers the API answers to (DNS-rebinding protection). "backend" is the compose service name.
    allowed_hosts: Annotated[list[str], NoDecode] = ["localhost", "127.0.0.1", "[::1]", "backend"]
    max_pdf_pages: PositiveInt = 2000

    # Tools (decision D-19). These are first-run defaults; the Settings page stores the live values.
    tools_enabled: bool = True
    internet_tools_enabled: bool = False
    max_tool_rounds: int = Field(default=4, ge=1, le=8)
    tool_timeout_seconds: PositiveFloat = 20
    tool_result_max_characters: int = Field(default=6000, ge=500, le=50000)
    # {query} is URL-encoded. Any RSS 2.0 search feed works.
    news_rss_url: str = "https://news.google.com/rss/search?q={query}&hl=en-US&gl=US&ceid=US:en"
    # MCP servers (Claude Desktop format). Only someone with access to this file can add servers.
    mcp_config_path: str = "./mcp_servers.json"

    # RAG Studio public bots (decision D-30). See docs/rag-studio.md section 5.
    # Public origin used to build the embed snippet, e.g. https://bots.example.com (no path).
    public_base_url: str | None = None
    # Host name of the public site. Requests to this Host can reach only /public/* and /health.
    public_host: str | None = None
    # Take the client IP from the first X-Forwarded-For hop. Only enable behind a proxy you control.
    trust_proxy_headers: bool = False
    public_rate_limit_per_minute: int = Field(default=10, ge=1)
    public_ip_rate_limit_per_minute: int = Field(default=30, ge=1)
    public_daily_message_cap: int = Field(default=500, ge=1)
    public_max_concurrent_generations: int = Field(default=2, ge=1)
    # Visitor conversations older than this are deleted (0 keeps everything).
    bot_conversation_retention_days: int = Field(default=30, ge=0)

    # Shared secret the Next.js server sends in X-Internal-Token (decision D-31). Empty = no check (development only).
    internal_api_token: str = Field(default="", repr=False)

    # Per-user limits (decision D-32). Reaching one answers 422 QUOTA_EXCEEDED.
    max_documents_per_user: int = Field(default=200, ge=1)
    max_bots_per_user: int = Field(default=10, ge=1)

    @property
    def mcp_config_file(self) -> Path:
        return _resolve(self.mcp_config_path)

    @field_validator("ollama_think", mode="before")
    @classmethod
    def _think_mode(cls, value: object) -> object:
        if isinstance(value, bool):
            return "true" if value else "false"
        if isinstance(value, str):
            value = value.strip().lower()
            return {"1": "true", "0": "false", "yes": "true", "no": "false"}.get(value, value)
        return value

    @field_validator("internal_api_token", mode="before")
    @classmethod
    def _strip_token(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value

    @field_validator("public_base_url", "public_host", mode="before")
    @classmethod
    def _blank_is_unset(cls, value: object) -> object:
        if isinstance(value, str):
            value = value.strip()
            return value or None
        return value

    @field_validator("public_base_url")
    @classmethod
    def _public_base_url(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.rstrip("/")
        if not _ORIGIN.match(value):
            raise ValueError("public_base_url must be an http(s)://host[:port] URL without a path")
        return value

    @field_validator("public_host")
    @classmethod
    def _public_host(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.lower()
        if not _HOSTNAME.match(value):
            raise ValueError("public_host must be a bare host name such as bots.example.com (no scheme, port or path)")
        return value

    @field_validator("allowed_hosts", mode="before")
    @classmethod
    def _split_hosts(cls, value: object) -> object:
        if isinstance(value, str):
            value = [part.strip() for part in value.split(",") if part.strip()]
        if not isinstance(value, list) or not value or "*" in value:
            raise ValueError("allowed_hosts must list host names; '*' is not allowed")
        return value

    @field_validator("cors_origins", mode="before")
    @classmethod
    def _split_origins(cls, value: object) -> object:
        if isinstance(value, str):
            value = [part.strip() for part in value.split(",") if part.strip()]
        if not isinstance(value, list) or not value:
            raise ValueError("cors_origins must list at least one origin")
        for origin in value:
            if not isinstance(origin, str) or not _ORIGIN.match(origin):
                raise ValueError("cors_origins entries must be http(s)://host[:port] origins; '*' is not allowed")
        return value

    @field_validator("database_url")
    @classmethod
    def _sqlite_only(cls, value: str) -> str:
        if not value.startswith(SQLITE_URL_PREFIX) or len(value) == len(SQLITE_URL_PREFIX):
            raise ValueError(f"database_url must start with {SQLITE_URL_PREFIX} and name a file")
        return value

    @model_validator(mode="after")
    def _cross_field(self) -> "Settings":
        if self.chunk_overlap * 2 >= self.chunk_size:
            raise ValueError("chunk_overlap must be less than half of chunk_size")
        if self.default_top_k > self.max_top_k:
            raise ValueError("default_top_k must not exceed max_top_k")
        if self.is_production and not self.internal_api_token:
            raise ValueError("INTERNAL_API_TOKEN must be set when APP_ENV=production")
        return self

    @property
    def is_production(self) -> bool:
        return self.app_env == "production"

    @property
    def upload_path(self) -> Path:
        return _resolve(self.upload_dir)

    @property
    def chroma_path(self) -> Path:
        return _resolve(self.chroma_persist_dir)

    @property
    def sqlite_path(self) -> Path:
        return _resolve(self.database_url.removeprefix(SQLITE_URL_PREFIX))

    @property
    def resolved_database_url(self) -> str:
        return f"{SQLITE_URL_PREFIX}{self.sqlite_path.as_posix()}"

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_size_mb * 1024 * 1024


@lru_cache
def get_settings() -> Settings:
    return Settings()
