"""FR-9 schema and FR-13 restart recovery (spec E13)."""

import sqlite3
from collections.abc import Callable
from pathlib import Path

from alembic.autogenerate import compare_metadata
from alembic.runtime.migration import MigrationContext
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text

from app.config.database import build_engine, include_in_autogenerate
from app.config.settings import Settings
from app.model.entity import Base
from tests.conftest import run_migrations

OLD = "2026-01-01 00:00:00.000000"
INTERRUPTED = "Processing was interrupted by an application restart. Reprocess this document."


def db_file(tmp_path: Path) -> Path:
    return tmp_path / "sqlite" / "test.db"


def test_migrations_match_models(make_settings: Callable[..., Settings], tmp_path: Path) -> None:
    run_migrations(make_settings())
    engine = create_engine(f"sqlite:///{db_file(tmp_path).as_posix()}")
    with engine.connect() as conn:
        context = MigrationContext.configure(conn, opts={"include_name": include_in_autogenerate})
        diff = compare_metadata(context, Base.metadata)
    engine.dispose()
    assert diff == []


async def test_sqlite_foreign_keys_enabled(make_settings: Callable[..., Settings]) -> None:
    settings = make_settings()
    run_migrations(settings)
    engine = build_engine(settings)
    async with engine.connect() as conn:
        assert (await conn.execute(text("PRAGMA foreign_keys"))).scalar() == 1
    await engine.dispose()


def insert_document(conn: sqlite3.Connection, doc_id: str, status: str, error: str | None = None) -> None:
    conn.execute(
        "INSERT INTO documents (id, filename, stored_filename, stored_path, file_size, checksum, status,"
        " error_message, page_count, chunk_count, embedding_model, chunk_size, chunk_overlap,"
        " processing_duration_ms, created_at, updated_at)"
        " VALUES (?, ?, ?, ?, 10, ?, ?, ?, NULL, 0, 'embeddinggemma', 800, 120, NULL, ?, ?)",
        (
            doc_id,
            f"{doc_id}.pdf",
            f"{doc_id}-stored.pdf",
            f"uploads/{doc_id}-stored.pdf",
            f"sum-{doc_id}",
            status,
            error,
            OLD,
            OLD,
        ),
    )


def seed(tmp_path: Path) -> None:
    with sqlite3.connect(db_file(tmp_path)) as conn:
        insert_document(conn, "doc-a", "PROCESSING")
        insert_document(conn, "doc-b", "READY")
        insert_document(conn, "doc-c", "FAILED", "x")
        conn.execute(
            "INSERT INTO conversations (id, title, created_at, updated_at) VALUES ('c1', 't', ?, ?)", (OLD, OLD)
        )
        for msg_id, status, content in (("m1", "GENERATING", "partial"), ("m2", "COMPLETE", "done")):
            conn.execute(
                "INSERT INTO messages (id, conversation_id, role, content, status, model_name, temperature,"
                " created_at, updated_at) VALUES (?, 'c1', 'ASSISTANT', ?, ?, 'qwen3:8b', 0.2, ?, ?)",
                (msg_id, content, status, OLD, OLD),
            )


def start_app(app_factory: Callable[..., FastAPI], make_settings: Callable[..., Settings], tmp_path: Path) -> None:
    run_migrations(make_settings())
    seed(tmp_path)
    with TestClient(app_factory(migrate_db=False), raise_server_exceptions=False) as c:
        assert c.get("/health").status_code == 200


def test_recovery_marks_interrupted_documents_failed(
    app_factory: Callable[..., FastAPI], make_settings: Callable[..., Settings], tmp_path: Path
) -> None:
    start_app(app_factory, make_settings, tmp_path)
    with sqlite3.connect(db_file(tmp_path)) as conn:
        rows = dict((r[0], r[1:]) for r in conn.execute("SELECT id, status, error_message, updated_at FROM documents"))
    assert rows["doc-a"][0:2] == ("FAILED", INTERRUPTED)
    assert rows["doc-a"][2] > OLD
    assert rows["doc-b"] == ("READY", None, OLD)
    assert rows["doc-c"] == ("FAILED", "x", OLD)


def test_recovery_marks_generating_messages_failed_keeps_content(
    app_factory: Callable[..., FastAPI], make_settings: Callable[..., Settings], tmp_path: Path
) -> None:
    start_app(app_factory, make_settings, tmp_path)
    with sqlite3.connect(db_file(tmp_path)) as conn:
        rows = dict((r[0], r[1:]) for r in conn.execute("SELECT id, status, content, updated_at FROM messages"))
    assert rows["m1"][0:2] == ("FAILED", "partial")
    assert rows["m1"][2] > OLD
    assert rows["m2"] == ("COMPLETE", "done", OLD)


def test_recovery_skipped_when_not_migrated(app_factory: Callable[..., FastAPI]) -> None:
    with TestClient(app_factory(migrate_db=False), raise_server_exceptions=False) as c:
        assert c.get("/health").status_code == 200
