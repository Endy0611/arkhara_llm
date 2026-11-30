"""Conversation export (markdown) and backup download (zip)."""

import json
import re
import sqlite3
import zipfile
from io import BytesIO
from pathlib import Path
from urllib.parse import unquote

from fastapi.testclient import TestClient

from app.service.backup_service import MANIFEST_NOTE, build_backup_sync
from app.service.conversation_export import FALLBACK_STEM, ConversationExport, safe_export_filename
from tests.integration.test_chat_api import MISSING_ID, ask, new_conversation, upload_ready

KHMER_TITLE = "\u179f\u17c6\u178e\u17bd\u179a\u17a2\u17c6\u1796\u17b8\u17af\u1780\u179f\u17b6\u179a"
BACKUP = "/api/v1/system/backup"


def db_run(client: TestClient, sql: str, *args: object) -> None:
    with sqlite3.connect(client.app.state.settings.sqlite_path) as conn:  # type: ignore[attr-defined]
        conn.execute(sql, args)


# --- export -------------------------------------------------------------------------------
def test_export_contains_messages_sources_and_raw_distance(client: TestClient) -> None:
    upload_ready(client, "java.pdf")
    cid = new_conversation(client)
    ask(client, cid)
    r = client.get(f"/api/v1/conversations/{cid}/export")
    assert r.status_code == 200
    assert r.headers["content-type"] == "text/markdown; charset=utf-8"
    assert r.headers["content-disposition"].startswith('attachment; filename="What is dependency injection.md"')
    body = r.text
    assert body.startswith("# What is dependency injection?\n")
    assert re.search(r"^Exported: \d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$", body, re.M)
    assert body.index("## You") < body.index("## Answer")
    assert "What is dependency injection?" in body and "from outside [SOURCE 1]." in body
    assert re.search(r"^- \[SOURCE 1\] java\.pdf, page 1 \(cosine distance \d\.\d{4}\)$", body, re.M)
    assert "**Sources**" in body and "**Tools used**" not in body
    lowered = body.lower()
    assert "similarity" not in lowered and "confidence" not in lowered


def test_export_khmer_title_header_is_valid(client: TestClient) -> None:
    cid = new_conversation(client)
    client.patch(f"/api/v1/conversations/{cid}", json={"title": KHMER_TITLE})
    r = client.get(f"/api/v1/conversations/{cid}/export")
    assert r.status_code == 200
    header = r.headers["content-disposition"]
    header.encode("ascii")
    assert header.startswith(f"attachment; filename=\"{FALLBACK_STEM}.md\"; filename*=UTF-8''")
    assert unquote(header.split("filename*=UTF-8''", 1)[1]) == f"{KHMER_TITLE}.md"
    assert r.text.startswith(f"# {KHMER_TITLE}\n")


def test_export_marks_stopped_answers_lists_tools_and_skips_unfinished(client: TestClient) -> None:
    upload_ready(client)
    cid = new_conversation(client)
    ask(client, cid)
    ask(client, cid, question="Second question?")
    messages = client.get(f"/api/v1/conversations/{cid}/messages").json()["items"]
    first_answer, second_answer = messages[1]["id"], messages[3]["id"]
    calls = [
        {
            "id": "c1",
            "name": "calculator",
            "source": "local",
            "internet": False,
            "arguments": "{}",
            "status": "done",
            "summary": "2 + 2 = 4",
            "duration_ms": 3,
        }
    ]
    db_run(
        client, "UPDATE messages SET status = 'CANCELLED', tool_calls = ? WHERE id = ?", json.dumps(calls), first_answer
    )
    db_run(client, "UPDATE messages SET status = 'FAILED' WHERE id = ?", second_answer)
    body = client.get(f"/api/v1/conversations/{cid}/export").text
    assert "## Answer (stopped)" in body
    assert "**Tools used**\n\n- calculator: 2 + 2 = 4" in body
    assert body.count("## Answer") == 1  # the FAILED answer is left out
    assert body.count("## You") == 2


def test_export_unknown_conversation_is_404(client: TestClient) -> None:
    r = client.get(f"/api/v1/conversations/{MISSING_ID}/export")
    assert r.status_code == 404 and r.json()["error"]["code"] == "CONVERSATION_NOT_FOUND"


def test_safe_export_filename_strips_separators_and_limits_length() -> None:
    assert safe_export_filename("../../etc/passwd") == "etc passwd.md"
    assert safe_export_filename('a\\b:c*d?"e<f>g|h\x00i\n') == "a b c d e f g h i.md"
    assert safe_export_filename("  ...  ") == f"{FALLBACK_STEM}.md"
    assert safe_export_filename("x" * 200) == "x" * 80 + ".md"
    disposition = ConversationExport("", safe_export_filename('say "hi"; rm')).content_disposition
    assert disposition.startswith("attachment; filename=\"say hi rm.md\"; filename*=UTF-8''")
    assert '"' not in disposition.split("filename*")[1]


# --- backup -------------------------------------------------------------------------------
def test_backup_zip_contents(client: TestClient, tmp_path: Path) -> None:
    doc_id = upload_ready(client, "java.pdf")
    stored = next((tmp_path / "uploads").iterdir())
    (tmp_path / "chroma").mkdir(exist_ok=True)
    r = client.get(BACKUP)
    assert r.status_code == 200
    assert r.headers["content-type"] == "application/zip"
    assert re.fullmatch(r'attachment; filename="akkhara-backup-\d{8}-\d{6}\.zip"', r.headers["content-disposition"]), (
        r.headers["content-disposition"]
    )
    with zipfile.ZipFile(BytesIO(r.content)) as zf:
        names = set(zf.namelist())
        assert names == {"database/docuchat.db", f"uploads/{stored.name}", "manifest.json"}
        assert zf.read(f"uploads/{stored.name}") == stored.read_bytes()
        manifest = json.loads(zf.read("manifest.json"))
        db_bytes = zf.read("database/docuchat.db")
    assert manifest["document_count"] == 1
    assert manifest["embedding_model"] == "embeddinggemma"
    assert manifest["alembic_revision"] == "0003"
    assert manifest["note"] == MANIFEST_NOTE
    assert set(manifest) == {
        "app_version",
        "created_at",
        "alembic_revision",
        "embedding_model",
        "document_count",
        "note",
    }
    assert re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ", manifest["created_at"])
    assert not any(n.startswith("/") or ":" in n or ".." in n for n in names)
    snapshot = tmp_path / "restored.db"
    snapshot.write_bytes(db_bytes)
    with sqlite3.connect(snapshot) as conn:
        assert conn.execute("PRAGMA integrity_check").fetchone() == ("ok",)
        assert conn.execute("SELECT id FROM documents").fetchall() == [(doc_id,)]
        assert conn.execute("SELECT COUNT(*) FROM document_chunks").fetchone()[0] >= 1


def test_backup_with_no_documents_and_temp_cleanup(client: TestClient) -> None:
    r = client.get(BACKUP)
    assert r.status_code == 200
    with zipfile.ZipFile(BytesIO(r.content)) as zf:
        assert set(zf.namelist()) == {"database/docuchat.db", "manifest.json"}
        assert json.loads(zf.read("manifest.json"))["document_count"] == 0


def test_build_backup_skips_hidden_files_and_cleans_up(client: TestClient, tmp_path: Path) -> None:
    upload_ready(client, "java.pdf")
    uploads = tmp_path / "uploads"
    (uploads / ".probe-abc").write_bytes(b"x")
    archive = build_backup_sync(client.app.state.settings)  # type: ignore[attr-defined]
    try:
        with zipfile.ZipFile(archive.path) as zf:
            assert not any(".probe" in n for n in zf.namelist())
        assert archive.work_dir.exists()
    finally:
        archive.cleanup()
    assert not archive.work_dir.exists()
