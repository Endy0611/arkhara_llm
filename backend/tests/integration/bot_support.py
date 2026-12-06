"""Helpers shared by the RAG Studio integration tests."""

from typing import Any

from fastapi.testclient import TestClient

from tests.conftest import make_pdf, parse_sse

ORIGIN = "https://shop.example.com"
VISITOR = "visitor-aaaaaaaaaaaa"
OTHER_VISITOR = "visitor-bbbbbbbbbbbb"
JAVA = (
    "Dependency injection supplies objects from outside a class.\n\n"
    "An interface defines a contract that implementing classes must follow."
)
PLANTS = "Photosynthesis converts sunlight into chemical energy inside the chloroplasts of green plants."
BOTS = "/api/v1/bots"
MISSING_ID = "00000000-0000-4000-8000-000000000000"


def upload(client: TestClient, name: str = "java.pdf", text: str = JAVA) -> str:
    r = client.post("/api/v1/documents/upload", files=[("files", (name, make_pdf([text]), "application/pdf"))])
    doc_id = r.json()["items"][0]["id"]
    assert client.get(f"/api/v1/documents/{doc_id}").json()["status"] == "READY"
    return doc_id


def bot_body(**overrides: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        "name": "Support bot",
        "description": "Answers shop questions",
        "system_prompt": None,
        "chat_model": None,
        "temperature": 0.2,
        "top_k": 3,
        "welcome_message": "Hi there",
        "suggested_questions": ["What is dependency injection?"],
        "language": "auto",
        "show_sources": True,
        "theme": {"primary_color": "#112233", "position": "bottom-right", "title": "Help", "launcher_label": None},
    }
    body.update(overrides)
    return body


def create_bot(client: TestClient, name: str = "Support bot") -> str:
    r = client.post(BOTS, json={"name": name})
    assert r.status_code == 201, r.text
    return str(r.json()["id"])


def make_bot(
    client: TestClient,
    document_ids: list[str] | None = None,
    name: str = "Support bot",
    origins: tuple[str, ...] = (ORIGIN,),
    publish: bool = True,
    **settings: Any,
) -> tuple[str, str]:
    """A bot with documents, origins and one key. Returns (bot id, full key)."""
    bot_id = create_bot(client, name)
    if settings:
        assert client.put(f"{BOTS}/{bot_id}", json=bot_body(name=name, **settings)).status_code == 200
    if document_ids is None:
        document_ids = [upload(client)]
    assert client.put(f"{BOTS}/{bot_id}/documents", json={"document_ids": document_ids}).status_code == 200
    assert client.put(f"{BOTS}/{bot_id}/origins", json={"origins": list(origins)}).status_code == 200
    key = client.post(f"{BOTS}/{bot_id}/keys").json()["key"]
    if publish:
        r = client.post(f"{BOTS}/{bot_id}/status", json={"status": "PUBLISHED"})
        assert r.status_code == 200, r.text
    return bot_id, key


def public_headers(key: str, origin: str | None = ORIGIN) -> dict[str, str]:
    headers = {"X-Bot-Key": key}
    if origin is not None:
        headers["Origin"] = origin
    return headers


def public_chat(
    client: TestClient,
    bot_id: str,
    key: str,
    question: str = "What is dependency injection?",
    visitor: str = VISITOR,
    origin: str | None = ORIGIN,
    extra_headers: dict[str, str] | None = None,
) -> tuple[int, list[tuple[str, dict[str, Any]]], Any]:
    r = client.post(
        f"/public/v1/bots/{bot_id}/chat",
        json={"question": question, "visitor_id": visitor},
        headers={**public_headers(key, origin), **(extra_headers or {})},
    )
    if r.headers.get("content-type", "").startswith("text/event-stream"):
        return r.status_code, parse_sse(r.text), r
    return r.status_code, [], r
