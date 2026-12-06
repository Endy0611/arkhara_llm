"""RAG Studio plumbing: public host gate, origin guard exemption, retention and migration 0004."""

import asyncio
import sqlite3
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
from alembic.config import Config
from fastapi import FastAPI
from fastapi.testclient import TestClient

from alembic import command
from app.config.database import build_engine, build_session_factory
from app.config.settings import BACKEND_DIR, Settings
from app.model.entity import (
    BOT_PUBLISHED,
    MSG_COMPLETE,
    PLAYGROUND_VISITOR,
    ROLE_USER,
    Bot,
    Conversation,
    Message,
)
from app.service.retention_service import RetentionService
from tests.conftest import run_migrations
from tests.integration.bot_support import BOTS, ORIGIN, VISITOR, make_bot, public_chat, public_headers

PUBLIC_HOST = "bots.example.com"


# --- PublicHostGate -----------------------------------------------------------------------------
def test_public_host_serves_only_public_and_health(app_factory: Callable[..., FastAPI]) -> None:
    with TestClient(app_factory(public_host=PUBLIC_HOST), raise_server_exceptions=False) as c:
        bot_id, key = make_bot(c)  # the admin host (testserver) is unaffected
        assert c.get(BOTS).status_code == 200
        for host in (PUBLIC_HOST, "BOTS.Example.com", f"{PUBLIC_HOST}:8443"):
            headers = {"Host": host}
            for path in (
                BOTS,
                f"{BOTS}/{bot_id}",
                "/api/v1/documents",
                "/api/v1/system/backup",
                "/docs",
                "/openapi.json",
                "/",
            ):
                r = c.get(path, headers=headers)
                assert r.status_code == 404, (host, path)
                assert r.json() == {"error": {"code": "NOT_FOUND", "message": "Resource not found.", "details": None}}
            for method in ("post", "put", "delete"):
                assert getattr(c, method)(BOTS, headers=headers).status_code == 404
            assert c.get("/health", headers=headers).status_code == 200
            assert (
                c.get(f"/public/v1/bots/{bot_id}/config", headers={**headers, **public_headers(key)}).status_code == 200
            )


def test_public_host_is_trusted_without_being_listed_in_allowed_hosts(app_factory: Callable[..., FastAPI]) -> None:
    with TestClient(app_factory(public_host=PUBLIC_HOST), raise_server_exceptions=False) as c:
        assert c.get("/health", headers={"Host": PUBLIC_HOST}).status_code == 200
        assert c.get("/health", headers={"Host": "attacker.example"}).status_code == 400  # others stay refused


def test_without_public_host_nothing_is_gated(client: TestClient) -> None:
    assert client.get(BOTS, headers={"Host": "localhost"}).status_code == 200


# --- RequestGuardMiddleware ---------------------------------------------------------------------
def test_origin_guard_still_protects_the_admin_api(app_factory: Callable[..., FastAPI]) -> None:
    with TestClient(app_factory(public_host=PUBLIC_HOST), raise_server_exceptions=False) as c:
        bot_id, key = make_bot(c)
        for method, path in (("post", BOTS), ("put", f"{BOTS}/{bot_id}"), ("delete", f"{BOTS}/{bot_id}")):
            r = c.request(method.upper(), path, json={"name": "x"}, headers={"Origin": ORIGIN})
            assert r.status_code == 403 and r.json()["error"]["code"] == "FORBIDDEN_ORIGIN", (method, path)
        r = c.post(f"{BOTS}/{bot_id}/playground/messages", json={"question": "q"}, headers={"Origin": ORIGIN})
        assert r.status_code == 403
        assert c.get(BOTS, headers={"Origin": ORIGIN}).status_code == 200  # reads stay governed by CORS
        # The public POST, from the same foreign origin, is allowed because the bot lists it.
        assert public_chat(c, bot_id, key, origin=ORIGIN)[0] == 200
        # ... and refused (by the public router, not the guard) from an origin the bot does not list.
        status, _, r = public_chat(c, bot_id, key, origin="https://evil.example.com")
        assert status == 403 and r.json()["error"]["code"] == "FORBIDDEN_ORIGIN"


def test_body_cap_still_applies_to_public_posts(app_factory: Callable[..., FastAPI]) -> None:
    with TestClient(app_factory(max_upload_size_mb=1, max_upload_files=1), raise_server_exceptions=False) as c:
        bot_id, key = make_bot(c)
        r = c.post(
            f"/public/v1/bots/{bot_id}/chat",
            content=b"x" * 10,
            headers={**public_headers(key), "Content-Length": str(5 * 1024 * 1024)},
        )
        assert r.status_code == 413


# --- retention ----------------------------------------------------------------------------------
async def seed_conversations(settings: Settings, now: datetime) -> None:
    engine = build_engine(settings)
    sessions = build_session_factory(engine)
    async with sessions() as session:
        theme = {"primary_color": "#000000", "position": "bottom-right", "title": "t", "launcher_label": None}
        session.add(
            Bot(
                id="b1",
                name="b",
                slug="b",
                description="",
                status=BOT_PUBLISHED,
                temperature=0.2,
                top_k=3,
                welcome_message="",
                suggested_questions=[],
                language="auto",
                show_sources=True,
                theme=theme,
                allowed_origins=[],
                created_at=now,
                updated_at=now,
            )
        )
        await session.flush()
        rows = [
            ("old-visitor", "b1", VISITOR, 40),
            ("new-visitor", "b1", VISITOR, 5),
            ("old-playground", "b1", PLAYGROUND_VISITOR, 8),
            ("new-playground", "b1", PLAYGROUND_VISITOR, 2),
            ("old-personal", None, None, 400),
        ]
        for cid, bot_id, visitor, age in rows:
            stamp = now - timedelta(days=age)
            session.add(
                Conversation(id=cid, title="t", created_at=stamp, updated_at=stamp, bot_id=bot_id, visitor_id=visitor)
            )
            session.add(
                Message(
                    id=f"m-{cid}",
                    conversation_id=cid,
                    role=ROLE_USER,
                    content="q",
                    status=MSG_COMPLETE,
                    created_at=stamp,
                    updated_at=stamp,
                )
            )
        await session.commit()
    await engine.dispose()


async def surviving(settings: Settings) -> tuple[set[str], set[str]]:
    with sqlite3.connect(settings.sqlite_path) as conn:
        conversations = {r[0] for r in conn.execute("SELECT id FROM conversations")}
        messages = {r[0] for r in conn.execute("SELECT id FROM messages")}
    return conversations, messages


@pytest.mark.parametrize(
    ("days", "expected"),
    [
        (30, {"new-visitor", "new-playground", "old-personal"}),
        (0, {"old-visitor", "new-visitor", "new-playground", "old-personal"}),
        (3, {"new-playground", "old-personal"}),
    ],
)
async def test_retention_cleanup(make_settings: Callable[..., Settings], days: int, expected: set[str]) -> None:
    settings = make_settings()
    run_migrations(settings)
    now = datetime.now(UTC)
    await seed_conversations(settings, now)
    engine = build_engine(settings)
    await RetentionService(build_session_factory(engine), days).run_once(now)
    await engine.dispose()
    conversations, messages = await surviving(settings)
    assert conversations == expected  # personal chats are never touched, playground goes after 7 days
    assert messages == {f"m-{c}" for c in expected}  # messages go with their conversation


async def test_retention_loop_runs_at_start_then_repeats_and_stops_on_cancel(
    make_settings: Callable[..., Settings], monkeypatch: pytest.MonkeyPatch
) -> None:
    settings = make_settings()
    run_migrations(settings)
    engine = build_engine(settings)
    service = RetentionService(build_session_factory(engine), 30)
    runs: list[int] = []

    async def fake_run_once(now: datetime | None = None) -> tuple[int, int]:
        runs.append(1)
        if len(runs) == 1:
            raise RuntimeError("a failed pass must not stop the loop")
        return 0, 0

    monkeypatch.setattr(service, "run_once", fake_run_once)
    task = asyncio.create_task(service.run_forever(interval_seconds=0.01))
    for _ in range(200):
        if len(runs) >= 3:
            break
        await asyncio.sleep(0.01)
    assert len(runs) >= 3
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    await engine.dispose()


async def test_retention_skips_an_unmigrated_database(make_settings: Callable[..., Settings]) -> None:
    settings = make_settings()
    settings.sqlite_path.parent.mkdir(parents=True, exist_ok=True)
    engine = build_engine(settings)
    service = RetentionService(build_session_factory(engine), 30)
    task = asyncio.create_task(service.run_forever(interval_seconds=0.01))
    await asyncio.sleep(0.05)
    assert not task.done()  # it logs and keeps waiting instead of crashing the app
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    await engine.dispose()


def test_lifespan_starts_and_cancels_the_retention_task(
    app_factory: Callable[..., FastAPI], monkeypatch: pytest.MonkeyPatch
) -> None:
    state = {"started": False, "cancelled": False}

    async def fake_run_forever(self: RetentionService, interval_seconds: float = 0) -> None:
        state["started"] = True
        try:
            await asyncio.sleep(3600)
        except asyncio.CancelledError:
            state["cancelled"] = True
            raise

    monkeypatch.setattr(RetentionService, "run_forever", fake_run_forever)
    with TestClient(app_factory(), raise_server_exceptions=False) as c:
        assert c.get("/health").status_code == 200
        assert state == {"started": True, "cancelled": False}
    assert state["cancelled"] is True


# --- migration 0004 -----------------------------------------------------------------------------
def alembic_config(settings: Settings) -> Config:
    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    cfg.set_main_option("sqlalchemy.url", settings.resolved_database_url)
    return cfg


def columns(conn: sqlite3.Connection, table: str) -> set[str]:
    return {r[1] for r in conn.execute(f"PRAGMA table_info({table})")}


def tables(conn: sqlite3.Connection) -> set[str]:
    return {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}


def test_migration_0004_up_and_down_keeps_existing_data(make_settings: Callable[..., Settings], tmp_path: Path) -> None:
    settings = make_settings()
    settings.sqlite_path.parent.mkdir(parents=True, exist_ok=True)
    cfg = alembic_config(settings)
    command.upgrade(cfg, "0003")
    now = "2026-01-01 00:00:00.000000"
    with sqlite3.connect(settings.sqlite_path) as conn:
        assert "bots" not in tables(conn)
        conn.execute(
            "INSERT INTO conversations (id, title, created_at, updated_at) VALUES ('c1', 't', ?, ?)", (now, now)
        )
        conn.execute(
            "INSERT INTO messages (id, conversation_id, role, content, status, created_at, updated_at)"
            " VALUES ('m1', 'c1', 'USER', 'hello', 'COMPLETE', ?, ?)",
            (now, now),
        )

    command.upgrade(cfg, "head")
    with sqlite3.connect(settings.sqlite_path) as conn:
        conn.execute("PRAGMA foreign_keys=ON")
        assert {"bots", "bot_documents", "bot_keys"} <= tables(conn)
        assert {"bot_id", "visitor_id"} <= columns(conn, "conversations")
        assert conn.execute("SELECT id, title, bot_id, visitor_id FROM conversations").fetchall() == [
            ("c1", "t", None, None)
        ]
        assert conn.execute("SELECT content FROM messages").fetchall() == [("hello",)]  # nothing was cascaded away
        fks = {(r[2], r[6]) for r in conn.execute("PRAGMA foreign_key_list(conversations)")}
        assert fks == {("bots", "CASCADE")}
        names = {r[1] for r in conn.execute("PRAGMA index_list(conversations)")}
        assert {"ix_conversations_bot_id", "ix_conversations_bot_visitor", "ix_conversations_updated_at"} <= names
        theme = '{"primary_color": "#000000", "position": "bottom-right", "title": "t", "launcher_label": null}'
        conn.execute(
            "INSERT INTO bots (id, name, slug, description, status, temperature, top_k, welcome_message,"
            " suggested_questions, language, show_sources, theme, allowed_origins, created_at, updated_at)"
            " VALUES ('b1', 'b', 'b', '', 'DRAFT', 0.2, 3, '', '[]', 'auto', 1, ?, '[]', ?, ?)",
            (theme, now, now),
        )
        conn.execute(
            "INSERT INTO conversations (id, title, created_at, updated_at, bot_id, visitor_id)"
            " VALUES ('c2', 't', ?, ?, 'b1', 'visitor-aaaaaaaaaaaa')",
            (now, now),
        )
        conn.execute(
            "INSERT INTO messages (id, conversation_id, role, content, status, created_at, updated_at)"
            " VALUES ('m2', 'c2', 'USER', 'visitor', 'COMPLETE', ?, ?)",
            (now, now),
        )
        conn.commit()
        conn.execute("DELETE FROM bots WHERE id = 'b1'")  # the cascade reaches conversations and messages
        conn.commit()
        assert conn.execute("SELECT id FROM conversations").fetchall() == [("c1",)]
        assert conn.execute("SELECT id FROM messages").fetchall() == [("m1",)]
        conn.execute(
            "INSERT INTO bots (id, name, slug, description, status, temperature, top_k, welcome_message,"
            " suggested_questions, language, show_sources, theme, allowed_origins, created_at, updated_at)"
            " VALUES ('b2', 'b', 'b2', '', 'DRAFT', 0.2, 3, '', '[]', 'auto', 1, ?, '[]', ?, ?)",
            (theme, now, now),
        )
        conn.execute(
            "INSERT INTO conversations (id, title, created_at, updated_at, bot_id, visitor_id)"
            " VALUES ('c3', 't', ?, ?, 'b2', 'visitor-aaaaaaaaaaaa')",
            (now, now),
        )
        conn.commit()

    command.downgrade(cfg, "0003")
    with sqlite3.connect(settings.sqlite_path) as conn:
        assert not ({"bots", "bot_documents", "bot_keys"} & tables(conn))
        assert columns(conn, "conversations") == {"id", "title", "created_at", "updated_at"}
        assert conn.execute("SELECT id FROM conversations").fetchall() == [("c1",)]  # visitor chats are dropped
        assert conn.execute("SELECT content FROM messages").fetchall() == [("hello",)]
        assert conn.execute("PRAGMA foreign_keys").fetchone() is not None
        assert conn.execute("SELECT version_num FROM alembic_version").fetchone() == ("0003",)
        names = {r[1] for r in conn.execute("PRAGMA index_list(conversations)")}
        assert "ix_conversations_updated_at" in names and "ix_conversations_bot_id" not in names

    command.upgrade(cfg, "head")  # and up again
    with sqlite3.connect(settings.sqlite_path) as conn:
        assert conn.execute("SELECT version_num FROM alembic_version").fetchone() == ("0004",)
        assert conn.execute("SELECT content FROM messages").fetchall() == [("hello",)]
