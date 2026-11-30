"""FR-2 system status (spec E3-E6)."""

from collections.abc import Callable
from pathlib import Path

import chromadb
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.service.vector_store_service import CHROMA_CLIENT_SETTINGS, COLLECTION_NAME
from tests.conftest import FakeOllama

URL = "/api/v1/system/status"


def test_status_all_up(client: TestClient) -> None:
    r = client.get(URL)
    assert r.status_code == 200
    body = r.json()
    for part in ("api", "sqlite", "chroma", "storage", "ollama"):
        assert body[part]["status"] == "UP", (part, body[part])
    assert body["ollama"]["base_url"] == "http://ollama.test:11434"
    assert body["chat_model"] == {"name": "qwen3:8b", "availability": "AVAILABLE", "install_command": None}
    assert body["embedding_model"] == {"name": "embeddinggemma", "availability": "AVAILABLE", "install_command": None}
    assert body["checked_at"].endswith(("+00:00", "Z"))


def test_status_ollama_down_models_unknown(client: TestClient, fake_ollama: FakeOllama) -> None:
    fake_ollama.down = True
    body = client.get(URL).json()
    assert body["ollama"]["status"] == "DOWN"
    assert body["ollama"]["message"] == "Ollama is not reachable. Start Ollama on the host."
    assert body["chat_model"] == {
        "name": "qwen3:8b",
        "availability": "UNKNOWN",
        "install_command": "ollama pull qwen3:8b",
    }
    assert body["embedding_model"] == {
        "name": "embeddinggemma",
        "availability": "UNKNOWN",
        "install_command": "ollama pull embeddinggemma",
    }
    for part in ("api", "sqlite", "chroma", "storage"):
        assert body[part]["status"] == "UP"


def test_status_model_missing_has_install_command(client: TestClient, fake_ollama: FakeOllama) -> None:
    fake_ollama.installed = ["qwen3:8b", "llama3.2:latest"]
    body = client.get(URL).json()
    assert body["chat_model"]["availability"] == "AVAILABLE"
    assert body["chat_model"]["install_command"] is None
    assert body["embedding_model"]["availability"] == "MISSING"
    assert body["embedding_model"]["install_command"] == "ollama pull embeddinggemma"


def test_status_latest_tag_counts_as_available(client: TestClient, fake_ollama: FakeOllama) -> None:
    fake_ollama.installed = ["qwen3:8b", "embeddinggemma:latest"]
    assert client.get(URL).json()["embedding_model"]["availability"] == "AVAILABLE"


def test_status_unmigrated_db_reports_down(app_factory: Callable[..., FastAPI]) -> None:
    with TestClient(app_factory(migrate_db=False), raise_server_exceptions=False) as c:
        body = c.get(URL).json()
    assert body["sqlite"] == {
        "status": "DOWN",
        "message": "Database schema is not up to date. Run: uv run alembic upgrade head",
    }


def test_status_chroma_model_mismatch(app_factory: Callable[..., FastAPI], tmp_path: Path) -> None:
    chroma_dir = tmp_path / "chroma"
    chromadb.PersistentClient(path=str(chroma_dir), settings=CHROMA_CLIENT_SETTINGS).get_or_create_collection(
        COLLECTION_NAME,
        metadata={"embedding_model": "nomic-embed-text"},
        configuration={"hnsw": {"space": "cosine"}},
        embedding_function=None,
    )
    with TestClient(app_factory(), raise_server_exceptions=False) as c:
        body = c.get(URL).json()
    assert body["chroma"]["status"] == "DOWN"
    assert "nomic-embed-text" in body["chroma"]["message"]
    assert "Reset or reindex before use." in body["chroma"]["message"]


def test_status_storage_not_writable(app_factory: Callable[..., FastAPI], tmp_path: Path) -> None:
    (tmp_path / "uploads").write_text("not a directory")
    with TestClient(app_factory(), raise_server_exceptions=False) as c:
        body = c.get(URL).json()
    assert body["storage"] == {"status": "DOWN", "message": "Local storage is not writable."}


def test_status_hides_paths(app_factory: Callable[..., FastAPI], tmp_path: Path) -> None:
    (tmp_path / "uploads").write_text("not a directory")
    with TestClient(app_factory(migrate_db=False), raise_server_exceptions=False) as c:
        text = c.get(URL).text
    assert tmp_path.name not in text
    assert "Traceback" not in text
