"""RAG Studio admin API: bots, documents, origins, status rules, keys, embed, stats, playground, cascades."""

import hashlib
import re
import sqlite3
from collections.abc import Callable
from typing import Any

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.service.prompt_builder import BOT_NO_INFO_ANSWERS
from tests.conftest import FakeOllama, make_pdf, parse_sse
from tests.integration.bot_support import (
    BOTS,
    MISSING_ID,
    ORIGIN,
    PLANTS,
    VISITOR,
    bot_body,
    create_bot,
    make_bot,
    public_chat,
    upload,
)


def db(client: TestClient) -> sqlite3.Connection:
    return sqlite3.connect(client.app.state.settings.sqlite_path)  # type: ignore[attr-defined]


def playground(client: TestClient, bot_id: str, question: str = "What is dependency injection?", **body: Any) -> Any:
    return client.post(f"{BOTS}/{bot_id}/playground/messages", json={"question": question, **body})


# --- CRUD ---------------------------------------------------------------------------------------
def test_create_bot_defaults(client: TestClient) -> None:
    r = client.post(BOTS, json={"name": "  Support Bot  ", "description": "Shop help"})
    assert r.status_code == 201
    bot = r.json()
    assert bot["name"] == "Support Bot" and bot["slug"] == "support-bot" and bot["description"] == "Shop help"
    assert bot["status"] == "DRAFT" and bot["keys"] == [] and bot["document_ids"] == [] and bot["allowed_origins"] == []
    assert bot["system_prompt"] is None and bot["chat_model"] is None and bot["language"] == "auto"
    assert bot["temperature"] == 0.2 and bot["top_k"] == 3 and bot["show_sources"] is True
    assert bot["theme"] == {
        "primary_color": "#2563eb",
        "position": "bottom-right",
        "title": "Support Bot",
        "launcher_label": None,
    }
    assert client.get(f"{BOTS}/{bot['id']}").json() == bot


def test_slugs_are_unique(client: TestClient) -> None:
    slugs = [client.post(BOTS, json={"name": "Help"}).json()["slug"] for _ in range(3)]
    assert slugs == ["help", "help-2", "help-3"]
    khmer = client.post(BOTS, json={"name": "\u1781\u17d2\u1789\u17bb\u17c6"}).json()["slug"]
    assert khmer == "bot"


def test_create_validation_and_unknown_bot(client: TestClient) -> None:
    for body in (
        {},
        {"name": "  "},
        {"name": "x" * 81},
        {"name": "ok", "description": "d" * 501},
        {"name": "a", "x": 1},
    ):
        assert client.post(BOTS, json=body).status_code == 422, body
    r = client.get(f"{BOTS}/{MISSING_ID}")
    assert r.status_code == 404 and r.json()["error"]["code"] == "BOT_NOT_FOUND"
    assert client.get(f"{BOTS}/not-a-uuid").status_code == 422


def test_list_bots_counts(client: TestClient) -> None:
    doc = upload(client)
    bot_id, key = make_bot(client, [doc], name="Alpha")
    create_bot(client, "Beta")
    public_chat(client, bot_id, key)
    items = {i["name"]: i for i in client.get(BOTS).json()["items"]}
    assert client.get(BOTS).json()["total"] == 2
    assert items["Alpha"]["document_count"] == 1 and items["Alpha"]["conversation_count"] == 1
    assert items["Alpha"]["status"] == "PUBLISHED" and items["Beta"]["document_count"] == 0
    assert set(items["Alpha"]) == {"id", "name", "slug", "status", "document_count", "conversation_count", "updated_at"}


def test_update_bot(client: TestClient, fake_ollama: FakeOllama) -> None:
    bot_id = create_bot(client)
    body = bot_body(
        name="Renamed",
        system_prompt="  Be brief.  ",
        temperature=0.5,
        top_k=4,
        language="km",
        show_sources=False,
        suggested_questions=["  One? ", "Two?"],
        theme={"primary_color": "#AABBCC", "position": "bottom-left", "title": "Chat", "launcher_label": "Ask us"},
    )
    r = client.put(f"{BOTS}/{bot_id}", json=body)
    assert r.status_code == 200
    bot = r.json()
    assert bot["name"] == "Renamed" and bot["slug"] == "support-bot"  # the slug stays stable
    assert bot["system_prompt"] == "Be brief." and bot["language"] == "km" and bot["show_sources"] is False
    assert bot["suggested_questions"] == ["One?", "Two?"]
    assert bot["theme"] == {
        "primary_color": "#aabbcc",
        "position": "bottom-left",
        "title": "Chat",
        "launcher_label": "Ask us",
    }
    fake_ollama.installed.append("llama3:8b")
    assert client.put(f"{BOTS}/{bot_id}", json=bot_body(chat_model="llama3:8b")).json()["chat_model"] == "llama3:8b"
    cleared = client.put(f"{BOTS}/{bot_id}", json=bot_body(system_prompt="  ", chat_model="")).json()
    assert cleared["system_prompt"] is None and cleared["chat_model"] is None


def test_update_validation(client: TestClient) -> None:
    bot_id = create_bot(client)
    theme = bot_body()["theme"]
    bad: list[dict[str, Any]] = [
        {"name": ""},
        {"temperature": 2.5},
        {"top_k": 0},
        {"top_k": 11},
        {"welcome_message": "w" * 301},
        {"suggested_questions": ["q"] * 5},
        {"suggested_questions": ["q" * 121]},
        {"suggested_questions": [" "]},
        {"language": "fr"},
        {"show_sources": "maybe"},
        {"theme": {**theme, "primary_color": "red"}},
        {"theme": {**theme, "position": "top"}},
        {"theme": {**theme, "title": "t" * 41}},
        {"theme": {**theme, "launcher_label": "l" * 31}},
        {"theme": {**theme, "extra": 1}},
        {"system_prompt": "p" * 8001},
    ]
    for override in bad:
        r = client.put(f"{BOTS}/{bot_id}", json=bot_body(**override))
        assert r.status_code == 422 and r.json()["error"]["code"] == "VALIDATION_ERROR", override
    incomplete = bot_body()
    del incomplete["language"]
    assert client.put(f"{BOTS}/{bot_id}", json=incomplete).status_code == 422
    assert client.put(f"{BOTS}/{MISSING_ID}", json=bot_body()).status_code == 404


def test_update_unknown_model_and_top_k_above_setting(app_factory: Callable[..., FastAPI]) -> None:
    with TestClient(app_factory(max_top_k=5), raise_server_exceptions=False) as client:
        bot_id = create_bot(client)
        r = client.put(f"{BOTS}/{bot_id}", json=bot_body(chat_model="nope:1b"))
        assert r.status_code == 422 and r.json()["error"]["code"] == "MODEL_NOT_FOUND"
        r = client.put(f"{BOTS}/{bot_id}", json=bot_body(top_k=6))
        assert r.status_code == 422 and r.json()["error"]["details"][0]["field"] == "top_k"
        assert client.put(f"{BOTS}/{bot_id}", json=bot_body(top_k=5)).status_code == 200


# --- documents ----------------------------------------------------------------------------------
def test_set_documents(client: TestClient, fake_ollama: FakeOllama) -> None:
    doc_a, doc_b = upload(client), upload(client, "plants.pdf", PLANTS)
    bot_id = create_bot(client)
    r = client.put(f"{BOTS}/{bot_id}/documents", json={"document_ids": [doc_a, doc_b, doc_a]})
    assert r.status_code == 200 and sorted(r.json()["document_ids"]) == sorted([doc_a, doc_b])
    assert client.put(f"{BOTS}/{bot_id}/documents", json={"document_ids": [doc_b]}).json()["document_ids"] == [doc_b]
    assert client.put(f"{BOTS}/{bot_id}/documents", json={"document_ids": []}).json()["document_ids"] == []

    r = client.put(f"{BOTS}/{bot_id}/documents", json={"document_ids": [MISSING_ID]})
    assert r.status_code == 404 and r.json()["error"]["details"] == {"missing": [MISSING_ID]}
    fake_ollama.embed_down = True
    failed = client.post(
        "/api/v1/documents/upload", files=[("files", ("bad.pdf", make_pdf(["Other text."]), "application/pdf"))]
    ).json()["items"][0]["id"]
    r = client.put(f"{BOTS}/{bot_id}/documents", json={"document_ids": [failed]})
    assert r.status_code == 422 and r.json()["error"]["details"] == {"not_ready": [failed]}
    assert client.put(f"{BOTS}/{bot_id}/documents", json={"document_ids": ["x"]}).status_code == 422
    assert client.put(f"{BOTS}/{bot_id}/documents", json={"document_ids": [MISSING_ID] * 101}).status_code == 422


# --- origins ------------------------------------------------------------------------------------
def test_set_origins_normalises_and_dedupes(client: TestClient) -> None:
    bot_id = create_bot(client)
    r = client.put(
        f"{BOTS}/{bot_id}/origins",
        json={"origins": ["HTTPS://Shop.Example.com/", "https://shop.example.com:443", "http://localhost:3000"]},
    )
    assert r.status_code == 200
    assert r.json()["allowed_origins"] == ["https://shop.example.com", "http://localhost:3000"]
    assert client.put(f"{BOTS}/{bot_id}/origins", json={"origins": []}).json()["allowed_origins"] == []


def test_invalid_origin_reports_the_offending_value(client: TestClient) -> None:
    bot_id = create_bot(client)
    for bad in ("https://example.com/path", "*", "https://*.example.com", "ftp://example.com", "example.com", ""):
        r = client.put(f"{BOTS}/{bot_id}/origins", json={"origins": ["https://ok.example.com", bad]})
        assert r.status_code == 422, bad
        assert r.json()["error"]["code"] == "INVALID_ORIGIN" and r.json()["error"]["details"] == {"origin": bad}
    assert client.get(f"{BOTS}/{bot_id}").json()["allowed_origins"] == []
    too_many = [f"https://site{n}.example.com" for n in range(21)]
    r = client.put(f"{BOTS}/{bot_id}/origins", json={"origins": too_many})
    assert r.status_code == 422 and r.json()["error"]["code"] == "INVALID_ORIGIN"
    ok = client.put(f"{BOTS}/{bot_id}/origins", json={"origins": too_many[:20]})
    assert ok.status_code == 200 and len(ok.json()["allowed_origins"]) == 20


# --- publish rules and the kill switch ------------------------------------------------------------
def test_publish_rules_list_what_is_missing(client: TestClient) -> None:
    bot_id = create_bot(client)

    def publish() -> Any:
        return client.post(f"{BOTS}/{bot_id}/status", json={"status": "PUBLISHED"})

    r = publish()
    assert r.status_code == 422 and r.json()["error"]["code"] == "BOT_NOT_READY"
    assert r.json()["error"]["details"] == {"missing": ["documents", "keys", "origins"]}
    client.put(f"{BOTS}/{bot_id}/documents", json={"document_ids": [upload(client)]})
    assert publish().json()["error"]["details"] == {"missing": ["keys", "origins"]}
    key = client.post(f"{BOTS}/{bot_id}/keys").json()
    assert publish().json()["error"]["details"] == {"missing": ["origins"]}
    client.put(f"{BOTS}/{bot_id}/origins", json={"origins": [ORIGIN]})
    r = publish()
    assert r.status_code == 200 and r.json()["status"] == "PUBLISHED"
    # A revoked key no longer counts as an active key.
    assert client.post(f"{BOTS}/{bot_id}/status", json={"status": "DRAFT"}).json()["status"] == "DRAFT"
    client.delete(f"{BOTS}/{bot_id}/keys/{key['id']}")
    assert publish().json()["error"]["details"] == {"missing": ["keys"]}
    assert client.post(f"{BOTS}/{bot_id}/status", json={"status": "bogus"}).status_code == 422


def test_disable_is_a_kill_switch_and_can_be_republished(client: TestClient) -> None:
    bot_id, key = make_bot(client)
    assert public_chat(client, bot_id, key)[0] == 200
    assert client.post(f"{BOTS}/{bot_id}/status", json={"status": "DISABLED"}).json()["status"] == "DISABLED"
    status, _, r = public_chat(client, bot_id, key)
    assert status == 403 and r.json()["error"]["code"] == "BOT_UNAVAILABLE"
    assert client.post(f"{BOTS}/{bot_id}/status", json={"status": "PUBLISHED"}).json()["status"] == "PUBLISHED"
    assert public_chat(client, bot_id, key)[0] == 200


# --- keys ---------------------------------------------------------------------------------------
def test_key_is_shown_once_and_stored_only_as_a_hash(client: TestClient) -> None:
    bot_id = create_bot(client)
    r = client.post(f"{BOTS}/{bot_id}/keys")
    assert r.status_code == 201
    created = r.json()
    assert set(created) == {"id", "key", "prefix", "created_at"}
    assert re.fullmatch(r"pk_live_[A-Za-z0-9_-]{43}", created["key"]) and created["prefix"] == created["key"][:12]
    listed = client.get(f"{BOTS}/{bot_id}").json()
    assert listed["keys"] == [
        {
            "id": created["id"],
            "prefix": created["prefix"],
            "created_at": created["created_at"],
            "last_used_at": None,
            "revoked_at": None,
        }
    ]
    assert created["key"] not in client.get(f"{BOTS}/{bot_id}").text and created["key"] not in client.get(BOTS).text
    with db(client) as conn:
        rows = conn.execute("SELECT prefix, key_hash FROM bot_keys").fetchall()
        dump = "\n".join(conn.iterdump())
    assert rows == [(created["prefix"], hashlib.sha256(created["key"].encode()).hexdigest())]
    assert created["key"] not in dump


def test_at_most_five_active_keys_and_revoke(client: TestClient) -> None:
    bot_id = create_bot(client)
    keys = [client.post(f"{BOTS}/{bot_id}/keys").json() for _ in range(5)]
    r = client.post(f"{BOTS}/{bot_id}/keys")
    assert r.status_code == 422 and r.json()["error"]["details"] == {"max_active_keys": 5}
    assert client.delete(f"{BOTS}/{bot_id}/keys/{keys[0]['id']}").status_code == 204
    assert client.delete(f"{BOTS}/{bot_id}/keys/{keys[0]['id']}").status_code == 204  # revoking twice is harmless
    assert client.post(f"{BOTS}/{bot_id}/keys").status_code == 201
    revoked = [k for k in client.get(f"{BOTS}/{bot_id}").json()["keys"] if k["revoked_at"]]
    assert [k["id"] for k in revoked] == [keys[0]["id"]]
    assert client.delete(f"{BOTS}/{bot_id}/keys/{MISSING_ID}").status_code == 404
    assert client.post(f"{BOTS}/{MISSING_ID}/keys").status_code == 404
    other = create_bot(client, "Other")
    assert client.delete(f"{BOTS}/{other}/keys/{keys[1]['id']}").status_code == 404  # not this bot's key


def test_revoked_key_stops_working(client: TestClient) -> None:
    bot_id, key = make_bot(client)
    new_key = client.post(f"{BOTS}/{bot_id}/keys").json()
    key_id = next(k["id"] for k in client.get(f"{BOTS}/{bot_id}").json()["keys"] if key.startswith(k["prefix"]))
    client.delete(f"{BOTS}/{bot_id}/keys/{key_id}")
    status, _, r = public_chat(client, bot_id, key)
    assert status == 401 and r.json()["error"]["code"] == "INVALID_BOT_KEY"
    assert public_chat(client, bot_id, new_key["key"])[0] == 200


# --- embed --------------------------------------------------------------------------------------
def test_embed_snippet(app_factory: Callable[..., FastAPI]) -> None:
    with TestClient(app_factory(public_base_url="https://bots.example.com/"), raise_server_exceptions=False) as c:
        bot_id = create_bot(c)
        embed = c.get(f"{BOTS}/{bot_id}/embed").json()
        assert embed["public_base_url"] == "https://bots.example.com"
        assert embed["widget_url"] == "https://bots.example.com/public/v1/widget.js"
        assert embed["snippet_template"] == (
            f'<script src="https://bots.example.com/public/v1/widget.js" data-bot="{bot_id}" '
            'data-key="YOUR_BOT_KEY" async></script>'
        )
        assert c.get(f"{BOTS}/{MISSING_ID}/embed").status_code == 404


def test_embed_is_null_without_public_base_url(client: TestClient) -> None:
    bot_id = create_bot(client)
    assert client.get(f"{BOTS}/{bot_id}/embed").json() == {
        "public_base_url": None,
        "widget_url": None,
        "snippet_template": None,
    }


# --- stats and visitor conversations -------------------------------------------------------------
def test_stats_conversations_and_unanswered(client: TestClient, fake_ollama: FakeOllama) -> None:
    doc = upload(client)
    bot_id, key = make_bot(client, [doc])
    public_chat(client, bot_id, key)
    public_chat(client, bot_id, key, question="Tell me more about it")
    public_chat(client, bot_id, key, visitor="visitor-bbbbbbbbbbbb")
    playground(client, bot_id)  # the playground never counts
    stats = client.get(f"{BOTS}/{bot_id}/stats").json()
    assert stats["days"] == 7 and stats["conversations"] == 2 and stats["messages"] == 3 and stats["unanswered"] == 0
    assert len(stats["daily"]) == 7 and sum(d["messages"] for d in stats["daily"]) == 3
    assert re.fullmatch(r"\d{4}-\d{2}-\d{2}", stats["daily"][-1]["date"]) and stats["daily"][-1]["messages"] == 3
    assert client.get(f"{BOTS}/{bot_id}/stats?days=1").json()["messages"] == 3
    assert client.get(f"{BOTS}/{bot_id}/stats?days=0").status_code == 422
    assert client.get(f"{BOTS}/{bot_id}/stats?days=91").status_code == 422

    # A bot with nothing it may search (here: documents indexed with another embedding model) answers with fixed
    # text without calling the model, and that answer counts as "unanswered".
    with db(client) as conn:
        conn.execute("UPDATE documents SET embedding_model = 'older-model'")
    calls = len(fake_ollama.chat_calls)
    status, events, _ = public_chat(client, bot_id, key, question="Anything else?")
    assert status == 200 and len(fake_ollama.chat_calls) == calls
    assert events[-1][1]["content"] == BOT_NO_INFO_ANSWERS["en"]
    stats = client.get(f"{BOTS}/{bot_id}/stats").json()
    assert stats["messages"] == 4 and stats["unanswered"] == 1

    listing = client.get(f"{BOTS}/{bot_id}/conversations").json()
    assert listing["total"] == 2 and listing["page"] == 1 and listing["size"] == 20
    first = listing["items"][0]  # newest first: the visitor who just asked the unanswered question
    assert first["message_count"] == 6 and first["unanswered"] is True
    assert re.fullmatch(r"[0-9a-f]{6}", first["visitor_label"]) and VISITOR not in str(listing)
    assert listing["items"][1]["unanswered"] is False and listing["items"][1]["message_count"] == 2
    assert "other" not in str(listing) and "visitor-bbbb" not in str(listing)
    assert (
        client.get(f"{BOTS}/{bot_id}/conversations?size=1&page=2").json()["items"][0]["id"] == listing["items"][1]["id"]
    )
    assert client.get(f"{BOTS}/{bot_id}/conversations?size=0").status_code == 422


def test_visitor_conversation_messages(client: TestClient) -> None:
    bot_id, key = make_bot(client)
    public_chat(client, bot_id, key)
    cid = client.get(f"{BOTS}/{bot_id}/conversations").json()["items"][0]["id"]
    messages = client.get(f"{BOTS}/{bot_id}/conversations/{cid}/messages").json()["items"]
    assert [(m["role"], m["status"]) for m in messages] == [("USER", "COMPLETE"), ("ASSISTANT", "COMPLETE")]
    assert "cosine_distance" in messages[1]["sources"][0]  # the admin view keeps the Retrieval Inspector data
    other = create_bot(client, "Other")
    r = client.get(f"{BOTS}/{other}/conversations/{cid}/messages")
    assert r.status_code == 404 and r.json()["error"]["code"] == "CONVERSATION_NOT_FOUND"
    assert client.get(f"{BOTS}/{MISSING_ID}/conversations").status_code == 404


def test_personal_conversation_list_excludes_bot_chats(client: TestClient) -> None:
    bot_id, key = make_bot(client)
    public_chat(client, bot_id, key)
    playground(client, bot_id)
    assert client.get("/api/v1/conversations").json() == {"items": [], "total": 0, "page": 1, "size": 20}
    mine = client.post("/api/v1/conversations", json={"title": "Mine"}).json()
    listing = client.get("/api/v1/conversations").json()
    assert listing["total"] == 1 and listing["items"][0]["id"] == mine["id"]


# --- playground ---------------------------------------------------------------------------------
def test_playground_streams_full_source_info(client: TestClient, fake_ollama: FakeOllama) -> None:
    fake_ollama.installed.append("llama3:8b")
    doc = upload(client)
    bot_id = create_bot(client)
    client.put(f"{BOTS}/{bot_id}", json=bot_body(chat_model="llama3:8b", show_sources=False))
    client.put(f"{BOTS}/{bot_id}/documents", json={"document_ids": [doc]})
    r = playground(client, bot_id)  # a draft bot with no key, origin or limit
    assert r.status_code == 200 and r.headers["content-type"].startswith("text/event-stream")
    events = parse_sse(r.text)
    names = [e for e, _ in events]
    assert names[0] == "metadata" and names[-2:] == ["sources", "done"] and "tool" not in names
    meta = events[0][1]
    assert meta["model"] == "llama3:8b" and meta["conversation_id"] and meta["retrieval_count"] >= 1
    source = events[-2][1]["items"][0]
    assert source["document_id"] == doc and source["chunk_id"] and isinstance(source["cosine_distance"], float)
    assert events[-1][1]["content"].endswith("[SOURCE 1].")  # the admin sees the raw answer with labels
    retrieval = client.get(f"/api/v1/messages/{meta['message_id']}/retrieval").json()
    assert retrieval["document_scope"] == "selected" and retrieval["document_ids"] == [doc]

    again = parse_sse(playground(client, bot_id, "And an interface?", conversation_id=meta["conversation_id"]).text)
    assert again[0][1]["conversation_id"] == meta["conversation_id"]
    assert len(fake_ollama.chat_calls[-1]) == 4  # system, earlier question, earlier answer, current question
    assert client.get(f"{BOTS}/{bot_id}/conversations").json()["total"] == 0


def test_playground_rejects_foreign_conversations(client: TestClient) -> None:
    bot_a, key = make_bot(client, name="A")
    bot_b, _ = make_bot(client, name="B")
    public_chat(client, bot_a, key)
    visitor_cid = client.get(f"{BOTS}/{bot_a}/conversations").json()["items"][0]["id"]
    personal = client.post("/api/v1/conversations", json={}).json()["id"]
    for cid in (MISSING_ID, visitor_cid, personal):
        r = playground(client, bot_a, conversation_id=cid)
        assert r.status_code == 404 and r.json()["error"]["code"] == "CONVERSATION_NOT_FOUND", cid
    playground_cid = parse_sse(playground(client, bot_a).text)[0][1]["conversation_id"]
    assert playground(client, bot_b, conversation_id=playground_cid).status_code == 404
    assert playground(client, MISSING_ID).status_code == 404
    for body in ({"question": " "}, {"question": "q" * 4001}, {"question": "q", "x": 1}):
        assert client.post(f"{BOTS}/{bot_a}/playground/messages", json=body).status_code == 422


def test_playground_has_no_rate_limit(app_factory: Callable[..., FastAPI]) -> None:
    with TestClient(
        app_factory(public_rate_limit_per_minute=1, public_ip_rate_limit_per_minute=1, public_daily_message_cap=1),
        raise_server_exceptions=False,
    ) as c:
        bot_id, _ = make_bot(c)
        assert all(playground(c, bot_id).status_code == 200 for _ in range(4))


# --- cascades -----------------------------------------------------------------------------------
def test_deleting_a_bot_removes_its_keys_and_visitor_chats(client: TestClient) -> None:
    doc = upload(client)
    bot_id, key = make_bot(client, [doc])
    keep, _ = make_bot(client, [doc], name="Keeper")
    public_chat(client, bot_id, key)
    playground(client, bot_id)
    with db(client) as conn:
        assert conn.execute("SELECT COUNT(*) FROM conversations WHERE bot_id = ?", (bot_id,)).fetchone() == (2,)
    assert client.delete(f"{BOTS}/{bot_id}").status_code == 204
    assert client.get(f"{BOTS}/{bot_id}").status_code == 404
    assert client.delete(f"{BOTS}/{bot_id}").status_code == 404
    with db(client) as conn:
        for table in ("bot_keys", "bot_documents", "conversations"):
            assert conn.execute(f"SELECT COUNT(*) FROM {table} WHERE bot_id = ?", (bot_id,)).fetchone() == (0,)  # noqa: S608
        assert conn.execute("SELECT COUNT(*) FROM messages").fetchone() == (0,)
        assert conn.execute("SELECT COUNT(*) FROM message_sources").fetchone() == (0,)
        assert conn.execute("SELECT COUNT(*) FROM bot_documents WHERE bot_id = ?", (keep,)).fetchone() == (1,)
    assert client.get(f"/api/v1/documents/{doc}").status_code == 200  # documents are never deleted with a bot
    assert public_chat(client, bot_id, key)[0] == 401


def test_deleting_a_document_removes_it_from_bots_and_a_published_bot_keeps_working(
    client: TestClient, fake_ollama: FakeOllama
) -> None:
    doc_a, doc_b = upload(client), upload(client, "plants.pdf", PLANTS)
    bot_id, key = make_bot(client, [doc_a, doc_b])
    assert client.delete(f"/api/v1/documents/{doc_a}").status_code == 204
    assert client.get(f"{BOTS}/{bot_id}").json()["document_ids"] == [doc_b]
    assert public_chat(client, bot_id, key, question="What does photosynthesis do?")[0] == 200
    assert client.delete(f"/api/v1/documents/{doc_b}").status_code == 204
    bot = client.get(f"{BOTS}/{bot_id}").json()
    assert bot["document_ids"] == [] and bot["status"] == "PUBLISHED"
    calls = len(fake_ollama.chat_calls)
    status, events, _ = public_chat(client, bot_id, key)
    assert status == 200 and len(fake_ollama.chat_calls) == calls
    assert [e for e, _ in events] == ["metadata", "token", "sources", "done"]
    assert events[1][1]["content"] == BOT_NO_INFO_ANSWERS["en"] == events[-1][1]["content"]
    assert events[2][1] == {"items": []}
