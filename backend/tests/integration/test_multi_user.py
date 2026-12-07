"""Multi-user data separation (decision D-32, docs/multi-user.md): identity headers, per-user data, admin-only
routes, per-user limits and adoption of rows from before migration 0005."""

import sqlite3
from collections.abc import Callable
from typing import Any

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from tests.conftest import USER_A, USER_B_HEADERS, make_pdf, parse_sse
from tests.integration.bot_support import BOTS, JAVA, MISSING_ID, PLANTS, bot_body, make_bot, upload

API = "/api/v1"
B = {"headers": USER_B_HEADERS}


def ask(client: TestClient, conversation_id: str, headers: dict[str, str] | None = None, **body: Any) -> Any:
    payload = {"question": "What is dependency injection?", "document_scope": "all", "document_ids": [], **body}
    return client.post(f"{API}/conversations/{conversation_id}/messages", json=payload, headers=headers)


def a_world(client: TestClient) -> dict[str, str]:
    """User A's document, conversation with one answered question, and a published bot with a key."""
    doc = upload(client)
    conversation = client.post(f"{API}/conversations", json={}).json()["id"]
    events = parse_sse(ask(client, conversation).text)
    message = events[0][1]["message_id"]
    bot, _ = make_bot(client, [doc])
    key = client.get(f"{BOTS}/{bot}").json()["keys"][0]["id"]
    playground = parse_sse(client.post(f"{BOTS}/{bot}/playground/messages", json={"question": "Hi?"}).text)
    assert playground[-1][0] == "done"
    return {"doc": doc, "conversation": conversation, "message": message, "bot": bot, "key": key}


# --- identity -----------------------------------------------------------------------------------
def test_missing_user_id_is_401_on_admin_routes_only(client: TestClient) -> None:
    del client.headers["x-user-id"]
    for method, path in (("GET", f"{API}/documents"), ("GET", f"{API}/system/status"), ("POST", f"{API}/bots")):
        r = client.request(method, path, json={"name": "x"} if method == "POST" else None)
        assert r.status_code == 401 and r.json()["error"]["code"] == "UNAUTHORIZED", path
    assert client.get("/health").status_code == 200
    r = client.get(f"/public/v1/bots/{MISSING_ID}/config", headers={"X-Bot-Key": "nope"})
    assert r.status_code != 401 or r.json()["error"]["code"] != "UNAUTHORIZED"


@pytest.mark.parametrize(
    "headers",
    [
        {"X-User-Id": "", "X-User-Role": "admin"},
        {"X-User-Id": "a b", "X-User-Role": "admin"},
        {"X-User-Id": "x" * 65, "X-User-Role": "admin"},
        {"X-User-Id": "user-a", "X-User-Role": "root"},
    ],
)
def test_malformed_identity_is_401(client: TestClient, headers: dict[str, str]) -> None:
    r = client.get(f"{API}/documents", headers=headers)
    assert r.status_code == 401 and r.json()["error"]["code"] == "UNAUTHORIZED"


def test_missing_role_means_user(client: TestClient) -> None:
    del client.headers["x-user-role"]
    assert client.get(f"{API}/system/settings").status_code == 200
    assert client.get(f"{API}/system/backup").status_code == 403


def test_identity_is_checked_after_the_internal_token(app_factory: Callable[..., FastAPI]) -> None:
    with TestClient(app_factory(internal_api_token="t" * 32), raise_server_exceptions=False) as c:
        r = c.get(f"{API}/documents")  # identity present, token missing
        assert r.status_code == 401 and "internal token" in r.json()["error"]["message"]
        del c.headers["x-user-id"]
        r = c.get(f"{API}/documents", headers={"X-Internal-Token": "t" * 32})
        assert r.status_code == 401 and r.json()["error"]["message"] == "A signed-in user is required."


# --- admin-only routes ------------------------------------------------------------------------------
def test_admin_only_routes_forbid_users(client: TestClient) -> None:
    settings = client.get(f"{API}/system/settings").json()
    body = {k: settings[k] for k in ("chat_model", "temperature", "top_k", "chunk_size", "chunk_overlap")}
    r = client.put(f"{API}/system/settings", json=body, **B)
    assert r.status_code == 403 and r.json()["error"]["code"] == "FORBIDDEN"
    r = client.put(f"{API}/tools/settings", json={"tools_enabled": True, "internet_tools_enabled": False}, **B)
    assert r.status_code == 403 and r.json()["error"]["code"] == "FORBIDDEN"
    assert client.get(f"{API}/system/backup", **B).status_code == 403
    for path in ("/system/status", "/system/models", "/system/settings", "/tools"):
        assert client.get(f"{API}{path}", **B).status_code == 200, path
    assert client.get(f"{API}/system/backup").status_code == 200  # the admin still can


# --- isolation ---------------------------------------------------------------------------------------
def test_user_b_gets_404_for_every_resource_of_user_a(client: TestClient) -> None:
    a = a_world(client)
    doc, cid, mid, bot, key = a["doc"], a["conversation"], a["message"], a["bot"], a["key"]
    bot_chat = client.get(f"{BOTS}/{bot}/conversations").json()
    checks: list[tuple[str, str, dict[str, Any] | None, str]] = [
        ("GET", f"/documents/{doc}", None, "DOCUMENT_NOT_FOUND"),
        ("GET", f"/documents/{doc}/chunks", None, "DOCUMENT_NOT_FOUND"),
        ("GET", f"/documents/{doc}/preview", None, "DOCUMENT_NOT_FOUND"),
        ("GET", f"/documents/{doc}/pages/1/image", None, "DOCUMENT_NOT_FOUND"),
        ("POST", f"/documents/{doc}/reprocess", None, "DOCUMENT_NOT_FOUND"),
        ("DELETE", f"/documents/{doc}", None, "DOCUMENT_NOT_FOUND"),
        ("GET", f"/conversations/{cid}", None, "CONVERSATION_NOT_FOUND"),
        ("PATCH", f"/conversations/{cid}", {"title": "mine"}, "CONVERSATION_NOT_FOUND"),
        ("GET", f"/conversations/{cid}/messages", None, "CONVERSATION_NOT_FOUND"),
        ("GET", f"/conversations/{cid}/export", None, "CONVERSATION_NOT_FOUND"),
        (
            "POST",
            f"/conversations/{cid}/messages",
            {"question": "Hi?", "document_scope": "all"},
            "CONVERSATION_NOT_FOUND",
        ),
        ("DELETE", f"/conversations/{cid}", None, "CONVERSATION_NOT_FOUND"),
        ("POST", f"/messages/{mid}/regenerate", None, "MESSAGE_NOT_FOUND"),
        ("GET", f"/messages/{mid}/retrieval", None, "MESSAGE_NOT_FOUND"),
        ("GET", f"/bots/{bot}", None, "BOT_NOT_FOUND"),
        ("PUT", f"/bots/{bot}", bot_body(name="Mine"), "BOT_NOT_FOUND"),
        ("PUT", f"/bots/{bot}/documents", {"document_ids": []}, "BOT_NOT_FOUND"),
        ("PUT", f"/bots/{bot}/origins", {"origins": []}, "BOT_NOT_FOUND"),
        ("POST", f"/bots/{bot}/status", {"status": "DISABLED"}, "BOT_NOT_FOUND"),
        ("POST", f"/bots/{bot}/keys", None, "BOT_NOT_FOUND"),
        ("DELETE", f"/bots/{bot}/keys/{key}", None, "BOT_NOT_FOUND"),
        ("GET", f"/bots/{bot}/embed", None, "BOT_NOT_FOUND"),
        ("GET", f"/bots/{bot}/stats", None, "BOT_NOT_FOUND"),
        ("GET", f"/bots/{bot}/conversations", None, "BOT_NOT_FOUND"),
        ("GET", f"/bots/{bot}/conversations/{MISSING_ID}/messages", None, "BOT_NOT_FOUND"),
        ("POST", f"/bots/{bot}/playground/messages", {"question": "Hi?"}, "BOT_NOT_FOUND"),
        ("DELETE", f"/bots/{bot}", None, "BOT_NOT_FOUND"),
    ]
    for method, path, body, code in checks:
        r = client.request(method, f"{API}{path}", json=body, **B)
        assert r.status_code == 404 and r.json()["error"]["code"] == code, (method, path, r.status_code, r.text)
    # Cancel answers exactly as for an unknown message (no id is confirmed) and cancels nothing.
    r = client.post(f"{API}/messages/{mid}/cancel", **B)
    assert r.status_code == 200 and r.json()["cancelled"] is False
    # Nothing of A's was changed or removed.
    assert client.get(f"{API}/documents/{doc}").json()["status"] == "READY"
    assert client.get(f"{API}/conversations/{cid}").json()["title"] != "mine"
    assert client.get(f"{BOTS}/{bot}").json()["status"] == "PUBLISHED"
    assert client.get(f"{BOTS}/{bot}/conversations").json() == bot_chat


def test_lists_and_bulk_actions_are_per_user(client: TestClient) -> None:
    a_world(client)
    documents = client.get(f"{API}/documents", **B).json()
    assert documents["items"] == [] and documents["counts"]["total"] == 0
    assert client.get(f"{API}/conversations", **B).json()["total"] == 0
    assert client.get(BOTS, **B).json()["total"] == 0
    assert client.post(f"{API}/documents/reprocess-all", **B).json() == {"queued": 0, "skipped": 0}
    assert client.get(f"{API}/documents").json()["counts"]["total"] == 1  # A still sees their own


@pytest.mark.parametrize("hybrid", [True, False])
def test_chat_of_user_b_never_retrieves_chunks_of_user_a(app_factory: Callable[..., FastAPI], hybrid: bool) -> None:
    with TestClient(app_factory(hybrid_search=hybrid), raise_server_exceptions=False) as c:
        a_doc = upload(c)  # A: the exact answer to the question
        r = ask(c, c.post(f"{API}/conversations", json={}, **B).json()["id"], headers=USER_B_HEADERS)
        assert r.status_code == 422 and r.json()["error"]["code"] == "NO_READY_DOCUMENTS"  # A's documents do not count
        b_doc = c.post(
            f"{API}/documents/upload", files=[("files", ("plants.pdf", make_pdf([PLANTS]), "application/pdf"))], **B
        ).json()["items"][0]["id"]
        cid = c.post(f"{API}/conversations", json={}, **B).json()["id"]
        events = parse_sse(ask(c, cid, headers=USER_B_HEADERS).text)
        sources = next(data for name, data in events if name == "sources")["items"]
        assert sources and {s["document_id"] for s in sources} == {b_doc}
        r = ask(c, cid, headers=USER_B_HEADERS, document_scope="selected", document_ids=[a_doc])
        assert r.status_code == 404 and r.json()["error"]["code"] == "DOCUMENT_NOT_FOUND"


def test_duplicate_detection_is_per_user(client: TestClient) -> None:
    pdf = make_pdf([JAVA])
    files = [("files", ("java.pdf", pdf, "application/pdf"))]
    assert client.post(f"{API}/documents/upload", files=files).json()["accepted"] == 1
    assert client.post(f"{API}/documents/upload", files=files, **B).json()["accepted"] == 1
    again = client.post(f"{API}/documents/upload", files=files, **B).json()["items"][0]
    assert again["error_code"] == "DUPLICATE_DOCUMENT"
    assert client.post(f"{API}/documents/sample").status_code == 200
    assert client.post(f"{API}/documents/sample", **B).status_code == 200
    assert client.post(f"{API}/documents/sample", **B).status_code == 409


def test_bot_documents_must_belong_to_the_bot_owner(client: TestClient) -> None:
    a_doc = upload(client)
    b_bot = client.post(BOTS, json={"name": "B bot"}, **B).json()["id"]
    r = client.put(f"{BOTS}/{b_bot}/documents", json={"document_ids": [a_doc]}, **B)
    assert r.status_code == 404 and r.json()["error"]["code"] == "DOCUMENT_NOT_FOUND"


def test_per_user_limits(app_factory: Callable[..., FastAPI]) -> None:
    with TestClient(app_factory(max_documents_per_user=1, max_bots_per_user=1), raise_server_exceptions=False) as c:
        upload(c)
        r = c.post(f"{API}/documents/upload", files=[("files", ("p.pdf", make_pdf([PLANTS]), "application/pdf"))])
        assert r.status_code == 422 and r.json()["error"]["code"] == "QUOTA_EXCEEDED"
        assert c.post(f"{API}/documents/sample", **B).status_code == 200  # B has their own allowance
        assert c.post(BOTS, json={"name": "one"}).status_code == 201
        r = c.post(BOTS, json={"name": "two"})
        assert r.status_code == 422 and r.json()["error"]["code"] == "QUOTA_EXCEEDED"
        assert c.post(BOTS, json={"name": "b"}, **B).status_code == 201


def test_quota_rejects_only_the_files_over_the_limit(app_factory: Callable[..., FastAPI]) -> None:
    with TestClient(app_factory(max_documents_per_user=1), raise_server_exceptions=False) as c:
        files = [
            ("files", ("java.pdf", make_pdf([JAVA]), "application/pdf")),
            ("files", ("plants.pdf", make_pdf([PLANTS]), "application/pdf")),
        ]
        items = c.post(f"{API}/documents/upload", files=files).json()["items"]
        assert [i["error_code"] for i in items] == [None, "QUOTA_EXCEEDED"]


# --- adoption of rows from before migration 0005 -------------------------------------------------------
def test_legacy_rows_are_adopted_by_the_first_admin_request(client: TestClient) -> None:
    upload(client)
    client.post(BOTS, json={"name": "Legacy bot"})
    client.post(f"{API}/conversations", json={"title": "Legacy chat"})
    database = client.app.state.settings.sqlite_path  # type: ignore[attr-defined]
    with sqlite3.connect(database) as conn:
        for table in ("documents", "conversations", "bots"):
            conn.execute(f"UPDATE {table} SET owner_id = NULL")  # noqa: S608  # as migration 0005 leaves existing rows
        conn.commit()
    client.app.state.legacy_adoption._done = False  # type: ignore[attr-defined]  # a fresh process

    assert client.get(f"{API}/documents", **B).json()["total"] == 0  # a user request adopts nothing
    with sqlite3.connect(database) as conn:
        assert conn.execute("SELECT count(*) FROM documents WHERE owner_id IS NULL").fetchone() == (1,)

    assert client.get(f"{API}/documents").json()["total"] == 1  # the admin's first request adopts everything
    assert client.get(f"{API}/conversations").json()["items"][0]["title"] == "Legacy chat"
    assert client.get(BOTS).json()["items"][0]["name"] == "Legacy bot"
    with sqlite3.connect(database) as conn:
        for table in ("documents", "conversations", "bots"):
            owners = conn.execute(f"SELECT DISTINCT owner_id FROM {table}").fetchall()  # noqa: S608
            assert owners == [(USER_A,)], table
    assert client.get(f"{API}/documents").json()["total"] == 1  # idempotent
