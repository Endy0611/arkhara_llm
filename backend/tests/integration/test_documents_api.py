"""Spec 5.2 / 6 / 18.2: upload, process, store, inspect, reprocess, delete."""

from pathlib import Path
from typing import Any

import chromadb
from fastapi.testclient import TestClient

from app.service.vector_store_service import CHROMA_CLIENT_SETTINGS, COLLECTION_NAME
from tests.conftest import FakeOllama, make_pdf, make_scanned_pdf

UPLOAD = "/api/v1/documents/upload"
JAVA = (
    "Dependency injection supplies objects from outside a class.\n\n"
    "An interface defines a contract that implementing classes must follow."
)
PYTHON = "Python decorators wrap functions.\n\nGenerators yield values lazily."


def upload(client: TestClient, *files: tuple[str, bytes, str]) -> dict[str, Any]:
    r = client.post(UPLOAD, files=[("files", f) for f in files])
    assert r.status_code == 200, r.text
    return r.json()


def pdf_file(name: str = "java-oop.pdf", pages: tuple[str, ...] = (JAVA, PYTHON)) -> tuple[str, bytes, str]:
    return (name, make_pdf(list(pages)), "application/pdf")


def vector_ids(tmp_path: Path, document_id: str) -> list[str]:
    client = chromadb.PersistentClient(path=str(tmp_path / "chroma"), settings=CHROMA_CLIENT_SETTINGS)
    collection = client.get_collection(COLLECTION_NAME, embedding_function=None)
    return list(collection.get(where={"document_id": document_id}, include=[])["ids"])


def test_upload_processes_to_ready_with_chunks_and_vectors(client: TestClient, tmp_path: Path) -> None:
    body = upload(client, pdf_file())
    item = body["items"][0]
    assert (body["accepted"], body["rejected"]) == (1, 0)
    assert item["status"] == "PROCESSING" and item["message"] == "Document accepted for processing"
    doc = client.get(f"/api/v1/documents/{item['id']}").json()
    assert doc["status"] == "READY", doc
    assert doc["page_count"] == 2
    assert doc["chunk_count"] >= 2
    assert doc["embedding_model"] == "embeddinggemma"
    assert (doc["chunk_size"], doc["chunk_overlap"]) == (800, 120)
    assert doc["processing_duration_ms"] is not None
    assert "stored_path" not in doc and "stored_filename" not in doc

    chunks = client.get(f"/api/v1/documents/{item['id']}/chunks").json()
    assert chunks["total"] == doc["chunk_count"]
    first = chunks["items"][0]
    assert first["id"] == f"{item['id']}_page0001_chunk0001"
    assert first["page_number"] == 1 and first["token_count_estimated"] is True
    assert {c["page_number"] for c in chunks["items"]} == {1, 2}
    assert sorted(vector_ids(tmp_path, item["id"])) == sorted(c["id"] for c in chunks["items"])

    preview = client.get(f"/api/v1/documents/{item['id']}/preview").json()
    assert preview["page_count"] == 2
    assert "Dependency injection" in preview["pages"][0]["text"]

    files = list((tmp_path / "uploads").iterdir())
    assert len(files) == 1 and files[0].name != "java-oop.pdf"


def test_document_embedding_uses_document_prefix(client: TestClient, fake_ollama: FakeOllama) -> None:
    upload(client, pdf_file())
    assert fake_ollama.embed_calls and all(t.startswith("title: none | text: ") for t in fake_ollama.embed_calls[0])


def test_duplicate_upload_rejected(client: TestClient) -> None:
    original = pdf_file()
    upload(client, original)
    body = upload(client, ("copy.pdf", original[1], "application/pdf"))
    assert body["items"][0]["status"] == "REJECTED"
    assert body["items"][0]["error_code"] == "DUPLICATE_DOCUMENT"
    assert "java-oop.pdf" in body["items"][0]["message"]


def test_duplicate_within_batch_rejected(client: TestClient) -> None:
    data = pdf_file()[1]
    body = upload(client, ("a.pdf", data, "application/pdf"), ("b.pdf", data, "application/pdf"))
    assert [i["status"] for i in body["items"]] == ["PROCESSING", "REJECTED"]


def test_invalid_files_rejected(client: TestClient) -> None:
    body = upload(
        client,
        ("notes.txt", b"hello", "text/plain"),
        ("fake.pdf", b"not a pdf at all", "application/pdf"),
        ("empty.pdf", b"", "application/pdf"),
        ("scan.pdf", make_scanned_pdf(), "application/pdf"),
    )
    codes = [(i["status"], i["error_code"]) for i in body["items"]]
    assert codes == [("REJECTED", "INVALID_FILE")] * 4
    assert "OCR is not supported" in body["items"][3]["message"]
    assert client.get("/api/v1/documents").json()["total"] == 0


def test_too_large_file_rejected(app_factory: Any) -> None:
    with TestClient(app_factory(max_upload_size_mb=1), raise_server_exceptions=False) as c:
        big = b"%PDF-1.7\n" + b"0" * (1024 * 1024 + 10)
        item = upload(c, ("big.pdf", big, "application/pdf"))["items"][0]
    assert item["error_code"] == "FILE_TOO_LARGE"


def test_too_many_files_rejected(client: TestClient) -> None:
    files = [("files", (f"f{i}.pdf", make_pdf([f"doc {i}"]), "application/pdf")) for i in range(6)]
    r = client.post(UPLOAD, files=files)
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "INVALID_FILE"


def test_processing_failure_when_ollama_down(client: TestClient, fake_ollama: FakeOllama) -> None:
    fake_ollama.embed_down = True
    item = upload(client, pdf_file())["items"][0]
    doc = client.get(f"/api/v1/documents/{item['id']}").json()
    assert doc["status"] == "FAILED"
    assert doc["error_message"] == "The local AI runtime is unavailable."
    assert doc["chunk_count"] == 0


def test_reprocess_failed_document(client: TestClient, fake_ollama: FakeOllama) -> None:
    fake_ollama.embed_down = True
    doc_id = upload(client, pdf_file())["items"][0]["id"]
    fake_ollama.embed_down = False
    r = client.post(f"/api/v1/documents/{doc_id}/reprocess")
    assert r.status_code == 202 and r.json()["status"] == "PROCESSING"
    assert client.get(f"/api/v1/documents/{doc_id}").json()["status"] == "READY"


def test_list_search_pagination_and_counts(client: TestClient, fake_ollama: FakeOllama) -> None:
    upload(client, pdf_file("alpha.pdf", (JAVA,)), pdf_file("beta_100%.pdf", (PYTHON,)))
    fake_ollama.embed_down = True
    upload(client, pdf_file("gamma.pdf", ("Gamma text only.",)))
    listing = client.get("/api/v1/documents", params={"size": 2}).json()
    assert listing["total"] == 3 and len(listing["items"]) == 2
    assert listing["counts"] == {"total": 3, "ready": 2, "processing": 0, "failed": 1, "outdated": 0}
    assert [d["filename"] for d in client.get("/api/v1/documents", params={"search": "100%"}).json()["items"]] == [
        "beta_100%.pdf"
    ]
    assert client.get("/api/v1/documents", params={"search": "%"}).json()["total"] == 1
    assert client.get("/api/v1/documents", params={"status": "FAILED"}).json()["total"] == 1


def test_delete_removes_everything(client: TestClient, tmp_path: Path) -> None:
    doc_id = upload(client, pdf_file())["items"][0]["id"]
    assert vector_ids(tmp_path, doc_id)
    r = client.delete(f"/api/v1/documents/{doc_id}")
    assert r.status_code == 204
    assert client.get(f"/api/v1/documents/{doc_id}").status_code == 404
    assert vector_ids(tmp_path, doc_id) == []
    assert list((tmp_path / "uploads").iterdir()) == []


def test_unknown_and_invalid_document_ids(client: TestClient) -> None:
    r = client.get("/api/v1/documents/00000000-0000-4000-8000-000000000000")
    assert r.status_code == 404 and r.json()["error"]["code"] == "DOCUMENT_NOT_FOUND"
    r = client.get("/api/v1/documents/not-a-uuid")
    assert r.status_code == 422 and r.json()["error"]["code"] == "VALIDATION_ERROR"
    assert client.delete("/api/v1/documents/00000000-0000-4000-8000-000000000000").status_code == 404
