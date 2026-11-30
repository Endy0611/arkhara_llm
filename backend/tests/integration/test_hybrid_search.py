"""Hybrid search: FTS5 trigram keyword index fused with vector search (migration 0003)."""

import sqlite3
from collections.abc import Callable
from pathlib import Path

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.config.database import build_engine, build_session_factory
from app.config.settings import Settings
from app.repository.chunk_repository import ChunkRepository, build_fts_query
from app.service.retrieval_service import cosine_distance, reciprocal_rank_fusion
from tests.conftest import fake_embedding, make_pdf, run_migrations
from tests.integration.test_chat_api import ask, new_conversation
from tests.integration.test_database import insert_document

# Filler pages are close to the question for the bag-of-words fake embedding but share no keyword
# of 3+ characters with it, so only the rare page can match "XQ-7731" by keyword.
FILLER = [f"Is it in? It is in, so it is in the {word} box." for word in ("one", "two", "three", "four", "five", "six")]
RARE = "Inventory code XQ-7731 belongs to the spare parts shelf."
QUESTION = "Is XQ-7731 in?"
QUERY_PREFIX = "task: search result | query: "
DOC_PREFIX = "title: none | text: "

KM_WORD = "\u1780\u1798\u17d2\u1796\u17bb\u1787\u17b6"  # Cambodia
KM_OTHER = "\u1794\u17d2\u179a\u1791\u17c1\u179f"  # country
ZWSP = "\u200b"


def db_file(tmp_path: Path) -> Path:
    return tmp_path / "sqlite" / "test.db"


def upload_pages(client: TestClient, pages: list[str], name: str = "stock.pdf") -> str:
    r = client.post("/api/v1/documents/upload", files=[("files", (name, make_pdf(pages), "application/pdf"))])
    doc_id = r.json()["items"][0]["id"]
    assert client.get(f"/api/v1/documents/{doc_id}").json()["status"] == "READY"
    return doc_id


def fts_count(tmp_path: Path, doc_id: str) -> int:
    with sqlite3.connect(db_file(tmp_path)) as conn:
        return int(
            conn.execute("SELECT count(*) FROM document_chunks_fts WHERE document_id = ?", (doc_id,)).fetchone()[0]
        )


# --- pure helpers ---------------------------------------------------------------------------
def test_fts_query_quotes_terms_and_drops_short_or_common_words() -> None:
    assert build_fts_query("Which crate holds XQ-7731?") == '"crate" OR "holds" OR "XQ-7731"'
    assert build_fts_query('a "b" OR NEAR(x) is') == '"NEAR"'
    assert build_fts_query("is it ok?") is None
    assert build_fts_query("") is None


def test_fts_query_splits_unspaced_khmer_into_windows() -> None:
    query = build_fts_query(KM_WORD + KM_OTHER + KM_WORD)
    assert query is not None and query.count(" OR ") >= 2
    assert build_fts_query(f"{KM_WORD}{ZWSP}{KM_OTHER}") == f'"{KM_WORD}" OR "{KM_OTHER}"'


def test_rrf_and_cosine_distance() -> None:
    assert reciprocal_rank_fusion([["a", "b", "c"], ["c", "d"]]) == ["c", "a", "b", "d"]
    assert cosine_distance([1.0, 0.0], [1.0, 0.0]) == 0.0
    assert abs(cosine_distance([1.0, 0.0], [0.0, 1.0]) - 1.0) < 1e-12


# --- repository and triggers ----------------------------------------------------------------
def _insert_chunk(conn: sqlite3.Connection, chunk_id: str, doc_id: str, index: int, content: str) -> None:
    conn.execute(
        "INSERT INTO document_chunks (id, document_id, page_number, chunk_index, content, token_count, created_at)"
        " VALUES (?, ?, 1, ?, ?, 1, '2026-01-01 00:00:00.000000')",
        (chunk_id, doc_id, index, content),
    )


async def test_keyword_search_khmer_and_trigger_sync(make_settings: Callable[..., Settings], tmp_path: Path) -> None:
    settings = make_settings()
    run_migrations(settings)
    with sqlite3.connect(db_file(tmp_path)) as conn:
        insert_document(conn, "doc-km", "READY")
        insert_document(conn, "doc-en", "READY")
        _insert_chunk(conn, "km-1", "doc-km", 1, ZWSP.join([KM_WORD, KM_OTHER]) + "\u17d4")
        _insert_chunk(conn, "km-2", "doc-km", 2, KM_OTHER * 3)
        _insert_chunk(conn, "en-1", "doc-en", 1, RARE)
    engine = build_engine(settings)
    sessions = build_session_factory(engine)
    try:
        async with sessions() as session:
            repo = ChunkRepository(session)
            assert await repo.keyword_search(KM_WORD, ["doc-km", "doc-en"], 5) == ["km-1"]
            # An unspaced Khmer question still finds the word through overlapping windows.
            unspaced = f"{KM_WORD}\u1793\u17c5\u178e\u17b6\u1793\u17c5?"
            assert await repo.keyword_search(unspaced, ["doc-km"], 5) == ["km-1"]
            assert await repo.keyword_search("xq-7731", ["doc-km", "doc-en"], 5) == ["en-1"]
            # Restricted to the given documents; short queries give nothing.
            assert await repo.keyword_search("XQ-7731", ["doc-km"], 5) == []
            assert await repo.keyword_search("XQ", ["doc-en"], 5) == []
        with sqlite3.connect(db_file(tmp_path)) as conn:
            conn.execute("UPDATE document_chunks SET content = 'Renamed to ZZ-4410.' WHERE id = 'en-1'")
            conn.execute("DELETE FROM document_chunks WHERE id = 'km-1'")
        async with sessions() as session:
            repo = ChunkRepository(session)
            assert await repo.keyword_search("XQ-7731", ["doc-en"], 5) == []
            assert await repo.keyword_search("ZZ-4410", ["doc-en"], 5) == ["en-1"]
            assert await repo.keyword_search(KM_WORD, ["doc-km"], 5) == []
    finally:
        await engine.dispose()


def test_migration_backfills_existing_chunks(make_settings: Callable[..., Settings], tmp_path: Path) -> None:
    from alembic.config import Config

    from alembic import command
    from app.config.settings import BACKEND_DIR

    settings = make_settings()
    settings.sqlite_path.parent.mkdir(parents=True, exist_ok=True)
    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    cfg.set_main_option("sqlalchemy.url", settings.resolved_database_url)
    command.upgrade(cfg, "0002")
    with sqlite3.connect(db_file(tmp_path)) as conn:
        insert_document(conn, "doc-old", "READY")
        _insert_chunk(conn, "old-1", "doc-old", 1, RARE)
    command.upgrade(cfg, "head")
    assert fts_count(tmp_path, "doc-old") == 1
    command.downgrade(cfg, "0002")
    with sqlite3.connect(db_file(tmp_path)) as conn:
        names = {r[0] for r in conn.execute("SELECT name FROM sqlite_master")}
    assert not any(n.startswith("document_chunks_fts") for n in names)


# --- end to end -----------------------------------------------------------------------------
def test_rare_code_found_by_keyword_with_real_distance(client: TestClient, tmp_path: Path) -> None:
    doc_id = upload_pages(client, [*FILLER, RARE])
    cid = new_conversation(client)
    _, events, _ = ask(client, cid, question=QUESTION, top_k=3)
    sources = events[-2][1]["items"]
    rare = [s for s in sources if s["page_number"] == len(FILLER) + 1]
    assert len(rare) == 1 and rare[0]["match_type"] == "keyword"
    expected = cosine_distance(fake_embedding(QUERY_PREFIX + QUESTION), fake_embedding(DOC_PREFIX + RARE))
    assert abs(rare[0]["cosine_distance"] - expected) < 1e-5
    assert all(s["match_type"] in {"vector", "both"} for s in sources if s is not rare[0])

    message_id = events[0][1]["message_id"]
    stored = client.get(f"/api/v1/conversations/{cid}/messages").json()["items"][1]["sources"]
    assert {s["chunk_id"]: s["match_type"] for s in stored} == {s["chunk_id"]: s["match_type"] for s in sources}
    chunks = client.get(f"/api/v1/messages/{message_id}/retrieval").json()["chunks"]
    assert [c["match_type"] for c in chunks] == [s["match_type"] for s in sources]
    assert any(c["match_type"] == "keyword" and "XQ-7731" in c["content"] for c in chunks)
    assert fts_count(tmp_path, doc_id) == len(FILLER) + 1


def test_hybrid_off_is_vector_only(app_factory: Callable[..., FastAPI]) -> None:
    with TestClient(app_factory(hybrid_search=False), raise_server_exceptions=False) as client:
        upload_pages(client, [*FILLER, RARE])
        _, events, _ = ask(client, new_conversation(client), question=QUESTION, top_k=3)
    sources = events[-2][1]["items"]
    assert len(sources) == 3
    assert all(s["match_type"] == "vector" for s in sources)
    assert all(s["page_number"] != len(FILLER) + 1 for s in sources)
    distances = [s["cosine_distance"] for s in sources]
    assert distances == sorted(distances)


def test_reprocess_and_delete_keep_fts_in_sync(client: TestClient, tmp_path: Path) -> None:
    doc_id = upload_pages(client, [*FILLER[:3], RARE])
    assert fts_count(tmp_path, doc_id) == 4
    assert client.post(f"/api/v1/documents/{doc_id}/reprocess").status_code == 202
    assert client.get(f"/api/v1/documents/{doc_id}").json()["status"] == "READY"
    assert fts_count(tmp_path, doc_id) == 4
    assert client.delete(f"/api/v1/documents/{doc_id}").status_code == 204
    assert fts_count(tmp_path, doc_id) == 0
