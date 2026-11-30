"""FR-11 ChromaDB adapter (spec E6). Uses a real local PersistentClient in a temp dir."""

from pathlib import Path

import chromadb

from app.service.vector_store_service import CHROMA_CLIENT_SETTINGS, COLLECTION_NAME, VectorStoreService


def open_client(path: Path) -> chromadb.ClientAPI:
    return chromadb.PersistentClient(path=str(path), settings=CHROMA_CLIENT_SETTINGS)


async def test_health_creates_cosine_collection(tmp_path: Path) -> None:
    service = VectorStoreService(persist_dir=tmp_path, embedding_model="embeddinggemma")
    health = await service.health_check()
    assert health.status == "UP"
    assert health.message is None

    collection = open_client(tmp_path).get_collection(COLLECTION_NAME, embedding_function=None)
    assert collection.metadata["embedding_model"] == "embeddinggemma"
    # Behavioral metric check: cosine distance of parallel vectors is 0, L2 would be 1.
    collection.add(ids=["a", "b"], embeddings=[[1.0, 0.0], [2.0, 0.0]])
    result = collection.query(query_embeddings=[[1.0, 0.0]], n_results=2)
    assert all(abs(d) < 1e-6 for d in result["distances"][0])


async def test_health_reports_model_mismatch_without_changes(tmp_path: Path) -> None:
    open_client(tmp_path).get_or_create_collection(
        COLLECTION_NAME,
        metadata={"embedding_model": "nomic-embed-text"},
        configuration={"hnsw": {"space": "cosine"}},
        embedding_function=None,
    )
    service = VectorStoreService(persist_dir=tmp_path, embedding_model="embeddinggemma")
    health = await service.health_check()
    assert health.status == "DOWN"
    assert health.message == (
        "Vector index was built with embedding model 'nomic-embed-text' but 'embeddinggemma' is configured. "
        "Reset or reindex before use."
    )
    collection = open_client(tmp_path).get_collection(COLLECTION_NAME, embedding_function=None)
    assert collection.metadata["embedding_model"] == "nomic-embed-text"


def test_chroma_telemetry_disabled() -> None:
    assert CHROMA_CLIENT_SETTINGS.anonymized_telemetry is False
