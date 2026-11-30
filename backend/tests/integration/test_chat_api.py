"""Conversations, RAG streaming, citations, cancel, regenerate, retrieval inspector (spec 9, 10, 12)."""

from pathlib import Path
from typing import Any

import chromadb
from fastapi.testclient import TestClient

from app.service.prompt_builder import NO_RESULTS_ANSWER
from app.service.vector_store_service import CHROMA_CLIENT_SETTINGS, COLLECTION_NAME
from tests.conftest import FakeOllama, make_pdf, parse_sse

JAVA = (
    "Dependency injection supplies objects from outside a class.\n\n"
    "An interface defines a contract that implementing classes must follow."
)
MISSING_ID = "00000000-0000-4000-8000-000000000000"


def upload_ready(client: TestClient, name: str = "java.pdf", text: str = JAVA) -> str:
    r = client.post("/api/v1/documents/upload", files=[("files", (name, make_pdf([text]), "application/pdf"))])
    doc_id = r.json()["items"][0]["id"]
    assert client.get(f"/api/v1/documents/{doc_id}").json()["status"] == "READY"
    return doc_id


def new_conversation(client: TestClient) -> str:
    r = client.post("/api/v1/conversations", json={})
    assert r.status_code == 201
    return r.json()["id"]


def ask(client: TestClient, conversation_id: str, **body: Any) -> tuple[int, list[tuple[str, dict[str, Any]]], Any]:
    payload = {"question": "What is dependency injection?", "document_scope": "all", "document_ids": [], **body}
    r = client.post(f"/api/v1/conversations/{conversation_id}/messages", json=payload)
    if r.headers.get("content-type", "").startswith("text/event-stream"):
        return r.status_code, parse_sse(r.text), r
    return r.status_code, [], r


# --- conversations ------------------------------------------------------------------------
def test_conversation_crud(client: TestClient) -> None:
    created = client.post("/api/v1/conversations", json={"title": "  My chat "}).json()
    assert created["title"] == "My chat"
    renamed = client.patch(f"/api/v1/conversations/{created['id']}", json={"title": "Renamed"}).json()
    assert renamed["title"] == "Renamed"
    listing = client.get("/api/v1/conversations").json()
    assert listing["total"] == 1 and listing["items"][0]["id"] == created["id"]
    assert client.get(f"/api/v1/conversations/{created['id']}/messages").json() == {"items": []}
    assert client.delete(f"/api/v1/conversations/{created['id']}").status_code == 204
    r = client.get(f"/api/v1/conversations/{created['id']}")
    assert r.status_code == 404 and r.json()["error"]["code"] == "CONVERSATION_NOT_FOUND"


def test_conversation_validation(client: TestClient) -> None:
    cid = new_conversation(client)
    assert client.patch(f"/api/v1/conversations/{cid}", json={"title": "  "}).status_code == 422
    assert client.post("/api/v1/conversations", json={"bogus": 1}).status_code == 422


# --- RAG chat -----------------------------------------------------------------------------
def test_full_rag_flow_streams_and_persists(client: TestClient, fake_ollama: FakeOllama) -> None:
    doc_id = upload_ready(client)
    cid = new_conversation(client)
    status, events, _ = ask(client, cid, top_k=3)
    assert status == 200
    names = [e for e, _ in events]
    assert names[0] == "metadata" and names[-2:] == ["sources", "done"]
    assert set(names[1:-2]) == {"token"}
    meta = events[0][1]
    assert meta["retrieval_count"] >= 1 and meta["model"] == "qwen3:8b"
    sources = events[-2][1]["items"]
    assert sources[0]["label"] == 1 and sources[0]["document_id"] == doc_id
    assert sources[0]["cited"] is True
    assert isinstance(sources[0]["cosine_distance"], float)
    done = events[-1][1]
    assert done == {
        "status": "COMPLETE",
        "content": "Dependency injection supplies objects from outside [SOURCE 1].",
        "invalid_citations": [],
    }

    # query embedding used the query prefix; system and context kept separate
    assert fake_ollama.embed_calls[-1] == ["task: search result | query: What is dependency injection?"]
    system, user = fake_ollama.chat_calls[-1]
    assert system.role == "system" and "RETRIEVED CONTEXT" not in system.content
    assert "[SOURCE 1] File: java.pdf | Page: 1" in user.content

    messages = client.get(f"/api/v1/conversations/{cid}/messages").json()["items"]
    assert [(m["role"], m["status"]) for m in messages] == [("USER", "COMPLETE"), ("ASSISTANT", "COMPLETE")]
    assert messages[1]["content"] == done["content"]
    assert messages[1]["sources"][0]["cited"] is True
    assert client.get(f"/api/v1/conversations/{cid}").json()["title"] == "What is dependency injection?"

    retrieval = client.get(f"/api/v1/messages/{meta['message_id']}/retrieval").json()
    assert retrieval["question"] == "What is dependency injection?"
    assert retrieval["embedding_model"] == "embeddinggemma"
    assert retrieval["top_k"] == 3 and retrieval["similarity_metric"] == "cosine"
    assert retrieval["retrieved_count"] == len(sources)
    chunk = retrieval["chunks"][0]
    assert chunk["rank"] == 1 and chunk["page_number"] == 1 and "Dependency injection" in chunk["content"]
    assert "Lower means a closer match" in retrieval["distance_note"]


def test_invalid_citation_labels_removed(client: TestClient, fake_ollama: FakeOllama) -> None:
    upload_ready(client)
    fake_ollama.tokens = ["Answer [SOURCE 1] ", "and [SOURCE 42]."]
    _, events, _ = ask(client, new_conversation(client))
    done = events[-1][1]
    assert done["invalid_citations"] == [42]
    assert "[SOURCE 42]" not in done["content"]


def test_no_ready_documents_returns_422(client: TestClient) -> None:
    status, _, r = ask(client, new_conversation(client))
    assert status == 422 and r.json()["error"]["code"] == "NO_READY_DOCUMENTS"


def test_no_results_does_not_call_model(client: TestClient, fake_ollama: FakeOllama, tmp_path: Path) -> None:
    doc_id = upload_ready(client)
    collection = chromadb.PersistentClient(
        path=str(tmp_path / "chroma"), settings=CHROMA_CLIENT_SETTINGS
    ).get_collection(COLLECTION_NAME, embedding_function=None)
    collection.delete(where={"document_id": doc_id})
    _, events, _ = ask(client, new_conversation(client))
    assert fake_ollama.chat_calls == []
    assert events[0][1]["retrieval_count"] == 0
    assert events[-2] == ("sources", {"items": []})
    assert events[-1][1]["content"] == NO_RESULTS_ANSWER


def test_selected_scope_validation(client: TestClient, fake_ollama: FakeOllama) -> None:
    doc_id = upload_ready(client)
    fake_ollama.embed_down = True
    failed_id = client.post(
        "/api/v1/documents/upload", files=[("files", ("bad.pdf", make_pdf(["Other text."]), "application/pdf"))]
    ).json()["items"][0]["id"]
    fake_ollama.embed_down = False
    cid = new_conversation(client)

    status, _, r = ask(client, cid, document_scope="selected", document_ids=[MISSING_ID])
    assert status == 404 and r.json()["error"]["details"] == {"missing": [MISSING_ID]}
    status, _, r = ask(client, cid, document_scope="selected", document_ids=[failed_id])
    assert status == 422 and r.json()["error"]["details"] == {"not_ready": [failed_id]}
    status, _, r = ask(client, cid, document_scope="selected", document_ids=[])
    assert status == 422 and r.json()["error"]["code"] == "VALIDATION_ERROR"
    status, events, _ = ask(client, cid, document_scope="selected", document_ids=[doc_id])
    assert status == 200 and events[-1][0] == "done"


def test_request_validation(client: TestClient) -> None:
    cid = new_conversation(client)
    for body in (
        {"question": "  "},
        {"question": "q", "top_k": 11},
        {"question": "x" * 4001},
        {"question": "q", "x": 1},
    ):
        r = client.post(f"/api/v1/conversations/{cid}/messages", json=body)
        assert r.status_code == 422, body
    status, _, r = ask(client, MISSING_ID)
    assert status == 404 and r.json()["error"]["code"] == "CONVERSATION_NOT_FOUND"


def test_generation_error_marks_failed_and_keeps_partial(client: TestClient, fake_ollama: FakeOllama) -> None:
    upload_ready(client)
    from app.exception.errors import GenerationFailedError

    fake_ollama.chat_error = GenerationFailedError()
    cid = new_conversation(client)
    _, events, _ = ask(client, cid)
    assert events[-1] == (
        "error",
        {"code": "GENERATION_FAILED", "message": "The local model failed to generate an answer."},
    )
    assistant = client.get(f"/api/v1/conversations/{cid}/messages").json()["items"][1]
    assert assistant["status"] == "FAILED" and assistant["error_code"] == "GENERATION_FAILED"
    assert assistant["content"] == "Dependency injection "


def test_ollama_offline_during_chat(client: TestClient, fake_ollama: FakeOllama) -> None:
    upload_ready(client)
    fake_ollama.down = True
    cid = new_conversation(client)
    _, events, _ = ask(client, cid)
    assert events == [("error", {"code": "OLLAMA_UNAVAILABLE", "message": "The local AI runtime is unavailable."})]
    assert client.get(f"/api/v1/conversations/{cid}/messages").json()["items"][1]["status"] == "FAILED"


def test_cancel_keeps_partial_content(client: TestClient, fake_ollama: FakeOllama) -> None:
    upload_ready(client)
    registry = client.app.state.generation_registry  # type: ignore[attr-defined]
    fake_ollama.on_first_token = lambda: [registry.cancel(mid) for mid in list(registry._events)]
    cid = new_conversation(client)
    _, events, _ = ask(client, cid)
    assert events[-1] == ("cancelled", {"status": "CANCELLED", "content": "Dependency injection "})
    assistant = client.get(f"/api/v1/conversations/{cid}/messages").json()["items"][1]
    assert assistant["status"] == "CANCELLED" and assistant["content"] == "Dependency injection "


def test_cancel_endpoint_for_inactive_message(client: TestClient) -> None:
    r = client.post(f"/api/v1/messages/{MISSING_ID}/cancel")
    assert r.status_code == 200 and r.json() == {"message_id": MISSING_ID, "cancelled": False}


def test_regenerate_replaces_answer_in_place(client: TestClient, fake_ollama: FakeOllama) -> None:
    upload_ready(client)
    cid = new_conversation(client)
    _, events, _ = ask(client, cid)
    message_id = events[0][1]["message_id"]
    fake_ollama.tokens = ["A new answer [SOURCE 1]."]
    r = client.post(f"/api/v1/messages/{message_id}/regenerate")
    regen = parse_sse(r.text)
    assert regen[0][1]["message_id"] == message_id
    assert regen[-1][1]["content"] == "A new answer [SOURCE 1]."
    items = client.get(f"/api/v1/conversations/{cid}/messages").json()["items"]
    assert len(items) == 2 and items[1]["content"] == "A new answer [SOURCE 1]."
    assert fake_ollama.embed_calls[-1] == ["task: search result | query: What is dependency injection?"]


def test_regenerate_and_retrieval_reject_user_messages(client: TestClient) -> None:
    upload_ready(client)
    cid = new_conversation(client)
    _, events, _ = ask(client, cid)
    user_id = events[0][1]["user_message_id"]
    assert client.post(f"/api/v1/messages/{user_id}/regenerate").json()["error"]["code"] == "MESSAGE_NOT_FOUND"
    assert client.get(f"/api/v1/messages/{user_id}/retrieval").status_code == 404


def test_deleting_document_removes_message_sources(client: TestClient) -> None:
    doc_id = upload_ready(client)
    cid = new_conversation(client)
    _, events, _ = ask(client, cid)
    message_id = events[0][1]["message_id"]
    assert client.delete(f"/api/v1/documents/{doc_id}").status_code == 204
    assert client.get(f"/api/v1/messages/{message_id}/retrieval").json()["chunks"] == []
    assert client.get(f"/api/v1/conversations/{cid}/messages").json()["items"][1]["sources"] == []


def test_deleting_conversation_cascades_messages(client: TestClient) -> None:
    upload_ready(client)
    cid = new_conversation(client)
    _, events, _ = ask(client, cid)
    client.delete(f"/api/v1/conversations/{cid}")
    assert client.get(f"/api/v1/messages/{events[0][1]['message_id']}/retrieval").status_code == 404
