"""Page image with highlight, sample document, reprocess-all and the outdated count."""

import hashlib
import sqlite3
from pathlib import Path
from typing import Any

import pymupdf
from fastapi.testclient import TestClient

from app.service.pdf_extraction_service import highlight_fragments
from app.service.sample_document import SAMPLE_FILENAME
from tests.conftest import FakeOllama, make_pdf
from tests.integration.test_chat_api import MISSING_ID, ask, new_conversation, upload_ready

DOCS = "/api/v1/documents"
PAGE_ONE = "Dependency injection supplies objects from outside a class.\n\nAn interface defines a contract."
PAGE_TWO = "Repairs are approved by the IT desk before any money is spent."


def two_page_doc(client: TestClient) -> str:
    r = client.post(DOCS + "/upload", files=[("files", ("two.pdf", make_pdf([PAGE_ONE, PAGE_TWO]), "application/pdf"))])
    doc_id = r.json()["items"][0]["id"]
    assert client.get(f"{DOCS}/{doc_id}").json()["status"] == "READY"
    return doc_id


def chunk_on_page(client: TestClient, doc_id: str, page: int) -> str:
    items = client.get(f"{DOCS}/{doc_id}/chunks").json()["items"]
    return str(next(c["id"] for c in items if c["page_number"] == page))


def pixels(png: bytes) -> tuple[int, int, bytes]:
    pix = pymupdf.Pixmap(png)
    return pix.width, pix.height, bytes(pix.samples)


def db_execute(client: TestClient, sql: str, *args: Any) -> None:
    with sqlite3.connect(client.app.state.settings.sqlite_path) as conn:  # type: ignore[attr-defined]
        conn.execute(sql, args)


# --- page image ---------------------------------------------------------------------------
def test_page_image_is_png_with_cache_header(client: TestClient) -> None:
    doc_id = two_page_doc(client)
    r = client.get(f"{DOCS}/{doc_id}/pages/1/image")
    assert r.status_code == 200
    assert r.headers["content-type"] == "image/png"
    assert r.headers["cache-control"] == "private, max-age=300"
    assert r.content.startswith(b"\x89PNG")


def test_highlight_changes_pixels_and_adds_color(client: TestClient) -> None:
    doc_id = two_page_doc(client)
    chunk_id = chunk_on_page(client, doc_id, 1)
    plain = client.get(f"{DOCS}/{doc_id}/pages/1/image").content
    marked = client.get(f"{DOCS}/{doc_id}/pages/1/image", params={"chunk_id": chunk_id}).content
    w1, h1, p1 = pixels(plain)
    w2, h2, p2 = pixels(marked)
    assert (w1, h1) == (w2, h2)
    assert p1 != p2
    # The plain page is black text on white (R == G == B); the highlight adds a tinted (non-gray) pixel.
    tinted = sum(1 for i in range(0, len(p2), 3) if p2[i] != p2[i + 2])
    assert tinted > 100
    assert sum(1 for i in range(0, len(p1), 3) if p1[i] != p1[i + 2]) == 0


def test_chunk_from_another_page_renders_without_highlight(client: TestClient) -> None:
    doc_id = two_page_doc(client)
    other = chunk_on_page(client, doc_id, 2)
    plain = client.get(f"{DOCS}/{doc_id}/pages/1/image").content
    r = client.get(f"{DOCS}/{doc_id}/pages/1/image", params={"chunk_id": other})
    assert r.status_code == 200 and r.content == plain
    r = client.get(f"{DOCS}/{doc_id}/pages/1/image", params={"chunk_id": "no-such-chunk"})
    assert r.status_code == 200 and r.content == plain


def test_zoom_scales_the_image(client: TestClient) -> None:
    doc_id = two_page_doc(client)
    small = pixels(client.get(f"{DOCS}/{doc_id}/pages/1/image", params={"zoom": 1.0}).content)
    default = pixels(client.get(f"{DOCS}/{doc_id}/pages/1/image").content)
    large = pixels(client.get(f"{DOCS}/{doc_id}/pages/1/image", params={"zoom": 3.0}).content)
    assert small[0] < default[0] < large[0]
    assert large[0] == round(small[0] * 3)


def test_page_image_validation_errors(client: TestClient) -> None:
    doc_id = two_page_doc(client)
    for url in (
        f"{DOCS}/{doc_id}/pages/3/image",
        f"{DOCS}/{doc_id}/pages/0/image",
        f"{DOCS}/{doc_id}/pages/-1/image",
        f"{DOCS}/{doc_id}/pages/1/image?zoom=0.5",
        f"{DOCS}/{doc_id}/pages/1/image?zoom=3.5",
        f"{DOCS}/{doc_id}/pages/1/image?zoom=abc",
    ):
        r = client.get(url)
        assert r.status_code == 422, url
        assert r.json()["error"]["code"] == "VALIDATION_ERROR", url


def test_page_image_unknown_document_and_missing_file(client: TestClient, tmp_path: Path) -> None:
    r = client.get(f"{DOCS}/{MISSING_ID}/pages/1/image")
    assert r.status_code == 404 and r.json()["error"]["code"] == "DOCUMENT_NOT_FOUND"
    doc_id = two_page_doc(client)
    for stored in (tmp_path / "uploads").iterdir():
        stored.unlink()
    r = client.get(f"{DOCS}/{doc_id}/pages/1/image")
    assert r.status_code == 500 and r.json()["error"]["code"] == "STORAGE_ERROR"
    assert str(tmp_path) not in r.text


def test_page_image_never_modifies_the_stored_file(client: TestClient, tmp_path: Path) -> None:
    doc_id = two_page_doc(client)
    stored = next((tmp_path / "uploads").iterdir())
    before = hashlib.sha256(stored.read_bytes()).hexdigest()
    chunk_id = chunk_on_page(client, doc_id, 1)
    assert client.get(f"{DOCS}/{doc_id}/pages/1/image", params={"chunk_id": chunk_id}).status_code == 200
    assert hashlib.sha256(stored.read_bytes()).hexdigest() == before


def test_highlight_fragments_split_on_word_boundaries() -> None:
    text = "First sentence is here. " + "word " * 40 + "\nSecond line."
    fragments = highlight_fragments(text)
    assert all(len(f) <= 120 for f in fragments)
    assert fragments[0] == "First sentence is here."
    assert " ".join(fragments).replace("  ", " ").count("Second line.") == 1
    assert highlight_fragments("   ") == []
    assert len(highlight_fragments("word " * 5000)) <= 120


# --- sample document ----------------------------------------------------------------------
def test_sample_document_is_ingested_like_an_upload(client: TestClient) -> None:
    r = client.post(f"{DOCS}/sample")
    assert r.status_code == 200
    body = r.json()
    assert (body["accepted"], body["rejected"]) == (1, 0)
    item = body["items"][0]
    assert item["filename"] == SAMPLE_FILENAME and item["status"] == "PROCESSING"
    doc = client.get(f"{DOCS}/{item['id']}").json()
    assert doc["status"] == "READY" and doc["page_count"] == 2 and doc["chunk_count"] >= 2
    text = " ".join(c["content"] for c in client.get(f"{DOCS}/{item['id']}/chunks").json()["items"])
    assert "XQ-7731" in text and "IT desk" in text and "dependency injection" in text.lower()


def test_sample_document_duplicate_is_409(client: TestClient) -> None:
    assert client.post(f"{DOCS}/sample").status_code == 200
    r = client.post(f"{DOCS}/sample")
    assert r.status_code == 409
    assert r.json()["error"]["code"] == "DUPLICATE_DOCUMENT"
    assert client.get(DOCS).json()["total"] == 1


def test_sample_document_answers_a_question(client: TestClient) -> None:
    doc_id = client.post(f"{DOCS}/sample").json()["items"][0]["id"]
    assert client.get(f"{DOCS}/{doc_id}").json()["status"] == "READY"
    status, events, _ = ask(client, new_conversation(client), question="What is the ticket code XQ-7731?")
    assert status == 200
    sources = next(data for name, data in events if name == "sources")["items"]
    assert sources and sources[0]["document_name"] == SAMPLE_FILENAME


# --- reprocess all and outdated -----------------------------------------------------------
def test_reprocess_all_queues_ready_and_failed_and_skips_processing(
    client: TestClient, fake_ollama: FakeOllama
) -> None:
    ready = upload_ready(client, "ready.pdf", "Ready document text.")
    fake_ollama.embed_down = True
    failed = client.post(
        DOCS + "/upload", files=[("files", ("failed.pdf", make_pdf(["Failed text."]), "application/pdf"))]
    )
    failed_id = failed.json()["items"][0]["id"]
    fake_ollama.embed_down = False
    busy = upload_ready(client, "busy.pdf", "Busy document text.")
    db_execute(client, "UPDATE documents SET status = 'PROCESSING' WHERE id = ?", busy)
    assert client.get(f"{DOCS}/{failed_id}").json()["status"] == "FAILED"

    r = client.post(f"{DOCS}/reprocess-all")
    assert r.status_code == 202
    assert r.json() == {"queued": 2, "skipped": 1}
    assert client.get(f"{DOCS}/{ready}").json()["status"] == "READY"
    failed_doc = client.get(f"{DOCS}/{failed_id}").json()
    assert failed_doc["status"] == "READY" and failed_doc["error_message"] is None
    assert client.get(f"{DOCS}/{busy}").json()["status"] == "PROCESSING"


def test_reprocess_all_with_no_documents(client: TestClient) -> None:
    r = client.post(f"{DOCS}/reprocess-all")
    assert r.status_code == 202 and r.json() == {"queued": 0, "skipped": 0}


def test_outdated_counts_ready_documents_with_another_embedding_model(client: TestClient) -> None:
    upload_ready(client, "a.pdf", "Alpha document text.")
    upload_ready(client, "b.pdf", "Beta document text.")
    assert client.get(DOCS).json()["counts"]["outdated"] == 0
    client.app.state.settings.ollama_embedding_model = "another-embedder"  # type: ignore[attr-defined]
    assert client.get(DOCS).json()["counts"]["outdated"] == 2
    assert client.post(f"{DOCS}/reprocess-all").json() == {"queued": 2, "skipped": 0}
    listing = client.get(DOCS).json()
    assert listing["counts"]["outdated"] == 0
    assert {d["embedding_model"] for d in listing["items"]} == {"another-embedder"}
