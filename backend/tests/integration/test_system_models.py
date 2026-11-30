"""FR-3 installed models."""

from fastapi.testclient import TestClient

from tests.conftest import FakeOllama

URL = "/api/v1/system/models"


def test_models_sorted_with_configured_names(client: TestClient, fake_ollama: FakeOllama) -> None:
    fake_ollama.installed = ["qwen3:8b", "embeddinggemma:latest", "aaa:1b"]
    r = client.get(URL)
    assert r.status_code == 200
    body = r.json()
    assert [m["name"] for m in body["models"]] == ["aaa:1b", "embeddinggemma:latest", "qwen3:8b"]
    assert set(body["models"][0]) == {"name", "size_bytes", "modified_at", "family", "parameter_size"}
    assert body["chat_model"] == "qwen3:8b"
    assert body["embedding_model"] == "embeddinggemma"


def test_models_ollama_down_returns_503(client: TestClient, fake_ollama: FakeOllama) -> None:
    fake_ollama.down = True
    r = client.get(URL)
    assert r.status_code == 503
    assert r.json() == {
        "error": {"code": "OLLAMA_UNAVAILABLE", "message": "The local AI runtime is unavailable.", "details": None}
    }
