"""FR-4, FR-5 settings (spec E7, E8)."""

import sqlite3
from datetime import datetime
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from tests.conftest import FakeOllama

URL = "/api/v1/system/settings"
VALID: dict[str, Any] = {
    "chat_model": "qwen3:8b",
    "temperature": 0.7,
    "top_k": 5,
    "max_context_characters": 12000,
    "chunk_size": 600,
    "chunk_overlap": 100,
    "system_prompt": "Be brief.",
}


def settings_rows(tmp_path: Path) -> list[tuple[Any, ...]]:
    with sqlite3.connect(tmp_path / "sqlite" / "test.db") as conn:
        return conn.execute("SELECT id, chat_model, temperature, top_k FROM app_settings").fetchall()


def test_get_settings_creates_default_row_once(client: TestClient, tmp_path: Path) -> None:
    first = client.get(URL)
    second = client.get(URL)
    assert first.status_code == second.status_code == 200
    body = first.json()
    assert body["chat_model"] == "qwen3:8b"
    assert body["temperature"] == 0.2
    assert body["top_k"] == 3
    assert body["max_context_characters"] == 18000
    assert body["chunk_size"] == 800
    assert body["chunk_overlap"] == 120
    assert body["system_prompt"].startswith("You are អក្ខរា (Akkhara), a private document assistant.")
    rows = settings_rows(tmp_path)
    assert len(rows) == 1 and rows[0][0] == "default"


def test_get_settings_read_only_fields_from_config(client: TestClient) -> None:
    body = client.get(URL).json()
    assert body["embedding_model"] == "embeddinggemma"
    assert body["context_window"] == 8192
    assert body["similarity_metric"] == "cosine"
    assert body["max_top_k"] == 10
    assert body["ollama_base_url"] == "http://ollama.test:11434"


def test_put_settings_valid_updates(client: TestClient, tmp_path: Path) -> None:
    r = client.put(URL, json=VALID)
    assert r.status_code == 200, r.text
    body = r.json()
    for key, value in VALID.items():
        assert body[key] == value
    assert client.get(URL).json()["top_k"] == 5
    assert settings_rows(tmp_path)[0][1:] == ("qwen3:8b", 0.7, 5)


def test_settings_updated_at_is_utc(client: TestClient) -> None:
    body = client.put(URL, json=VALID).json()
    parsed = datetime.fromisoformat(body["updated_at"].replace("Z", "+00:00"))
    assert parsed.utcoffset() is not None and parsed.utcoffset().total_seconds() == 0


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("temperature", 0.0),
        ("temperature", 2.0),
        ("top_k", 1),
        ("top_k", 10),
        ("max_context_characters", 1000),
        ("max_context_characters", 100000),
        ("chunk_size", 200),
        ("chunk_size", 2000),
        ("system_prompt", "x"),
        ("system_prompt", "x" * 8000),
    ],
)
def test_settings_bounds_valid_edges(client: TestClient, field: str, value: Any) -> None:
    body = {**VALID, field: value}
    if field == "chunk_size":
        body["chunk_overlap"] = 0
    r = client.put(URL, json=body)
    assert r.status_code == 200, r.text


@pytest.mark.parametrize("overlap", [0, 399])
def test_settings_overlap_valid_edges(client: TestClient, overlap: int) -> None:
    r = client.put(URL, json={**VALID, "chunk_size": 800, "chunk_overlap": overlap})
    assert r.status_code == 200, r.text


@pytest.mark.parametrize(
    ("field", "value", "extra"),
    [
        ("temperature", -0.1, {}),
        ("temperature", 2.1, {}),
        ("top_k", 0, {}),
        ("top_k", 11, {}),
        ("max_context_characters", 999, {}),
        ("max_context_characters", 100001, {}),
        ("chunk_size", 199, {"chunk_overlap": 0}),
        ("chunk_size", 2001, {"chunk_overlap": 0}),
        ("chunk_overlap", -1, {"chunk_size": 800}),
        ("chunk_overlap", 400, {"chunk_size": 800}),
        ("system_prompt", "", {}),
        ("system_prompt", "   ", {}),
        ("system_prompt", "x" * 8001, {}),
        ("chat_model", "", {}),
        ("chat_model", "m" * 201, {}),
    ],
)
def test_settings_bounds_invalid(
    client: TestClient, tmp_path: Path, field: str, value: Any, extra: dict[str, Any]
) -> None:
    client.get(URL)
    before = settings_rows(tmp_path)
    r = client.put(URL, json={**VALID, **extra, field: value})
    assert r.status_code == 422, r.text
    error = r.json()["error"]
    assert error["code"] == "INVALID_CONFIGURATION"
    assert error["details"][0]["field"] == field
    assert settings_rows(tmp_path) == before


def test_put_settings_rejects_unknown_field(client: TestClient) -> None:
    r = client.put(URL, json={**VALID, "embedding_model": "x"})
    assert r.status_code == 422
    error = r.json()["error"]
    assert error["code"] == "INVALID_CONFIGURATION"
    assert error["details"][0]["field"] == "embedding_model"


def test_put_settings_model_missing_saves_nothing(client: TestClient, tmp_path: Path) -> None:
    client.get(URL)
    before = settings_rows(tmp_path)
    r = client.put(URL, json={**VALID, "chat_model": "llama3.2"})
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "MODEL_NOT_FOUND"
    assert r.json()["error"]["details"] == {"model": "llama3.2"}
    assert settings_rows(tmp_path) == before


def test_put_settings_ollama_down_saves_nothing(client: TestClient, fake_ollama: FakeOllama, tmp_path: Path) -> None:
    client.get(URL)
    before = settings_rows(tmp_path)
    fake_ollama.down = True
    r = client.put(URL, json={**VALID, "chat_model": "llama3.2"})
    assert r.status_code == 503
    assert r.json()["error"]["code"] == "OLLAMA_UNAVAILABLE"
    assert settings_rows(tmp_path) == before


def test_put_settings_unchanged_model_skips_ollama(client: TestClient, fake_ollama: FakeOllama) -> None:
    fake_ollama.down = True
    r = client.put(URL, json=VALID)
    assert r.status_code == 200, r.text
    assert fake_ollama.calls == 0


def test_put_settings_installed_model_change_saves(client: TestClient, fake_ollama: FakeOllama) -> None:
    fake_ollama.installed = ["qwen3:8b", "embeddinggemma:latest", "llama3.2:latest"]
    r = client.put(URL, json={**VALID, "chat_model": "llama3.2"})
    assert r.status_code == 200, r.text
    assert r.json()["chat_model"] == "llama3.2"
