"""FR-8 configuration (spec E11)."""

from pathlib import Path

import pytest
from pydantic import ValidationError

from app.config.settings import BACKEND_DIR, Settings


def test_defaults_load(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    for name in (
        "OLLAMA_CHAT_MODEL",
        "OLLAMA_EMBEDDING_MODEL",
        "CHUNK_SIZE",
        "CHUNK_OVERLAP",
        "DEFAULT_TOP_K",
        "MAX_TOP_K",
        "DEFAULT_TEMPERATURE",
        "MAX_CONTEXT_CHARACTERS",
        "OLLAMA_CONTEXT_WINDOW",
        "APP_ENV",
    ):
        monkeypatch.delenv(name, raising=False)
    s = Settings(_env_file=None)
    assert s.app_name == "អក្ខរា"
    assert s.app_env == "development"
    assert s.api_prefix == "/api/v1"
    assert s.ollama_chat_model == "qwen3:8b"
    assert s.ollama_embedding_model == "embeddinggemma"
    assert (s.chunk_size, s.chunk_overlap) == (800, 120)
    assert (s.default_top_k, s.max_top_k) == (3, 10)
    assert s.default_temperature == 0.2
    assert s.max_context_characters == 18000
    assert s.ollama_context_window == 8192
    assert s.max_upload_size_mb == 20
    assert s.max_upload_files == 5
    assert s.ollama_timeout_seconds == 120
    assert s.ollama_status_timeout_seconds == 3
    assert s.cors_origins == ["http://localhost:3000"]


@pytest.mark.parametrize(
    ("env", "field"),
    [
        ({"cors_origins": "*"}, "cors_origins"),
        ({"cors_origins": "localhost:3000"}, "cors_origins"),
        ({"chunk_size": 800, "chunk_overlap": 400}, "chunk_overlap"),
        ({"chunk_overlap": -1}, "chunk_overlap"),
        ({"default_top_k": 11}, "default_top_k"),
        ({"max_top_k": 11}, "max_top_k"),
        ({"default_top_k": 0}, "default_top_k"),
        ({"database_url": "postgresql://x"}, "database_url"),
        ({"app_env": "staging"}, "app_env"),
        ({"default_temperature": 2.5}, "default_temperature"),
        ({"max_upload_size_mb": 0}, "max_upload_size_mb"),
        ({"ollama_timeout_seconds": 0}, "ollama_timeout_seconds"),
    ],
)
def test_settings_rejects_invalid(env: dict[str, object], field: str) -> None:
    with pytest.raises(ValidationError) as exc:
        Settings(_env_file=None, **env)  # type: ignore[arg-type]
    assert field in str(exc.value).lower()


def test_relative_paths_resolve_against_backend_dir(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    monkeypatch.chdir(tmp_path)
    s = Settings(
        _env_file=None,
        upload_dir="./storage/uploads",
        chroma_persist_dir="./storage/chroma",
        database_url="sqlite+aiosqlite:///./storage/sqlite/docuchat.db",
    )
    assert s.upload_path == (BACKEND_DIR / "storage" / "uploads").resolve()
    assert s.chroma_path == (BACKEND_DIR / "storage" / "chroma").resolve()
    assert s.sqlite_path == (BACKEND_DIR / "storage" / "sqlite" / "docuchat.db").resolve()
    assert s.resolved_database_url.startswith("sqlite+aiosqlite:///")
    assert Path(s.resolved_database_url.removeprefix("sqlite+aiosqlite:///")).resolve() == s.sqlite_path
