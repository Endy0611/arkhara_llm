"""FR-10 storage directories are created at startup."""

from collections.abc import Callable
from pathlib import Path

from fastapi import FastAPI
from fastapi.testclient import TestClient


def test_startup_creates_storage_dirs(app_factory: Callable[..., FastAPI], tmp_path: Path) -> None:
    assert not (tmp_path / "uploads").exists()
    assert not (tmp_path / "chroma").exists()
    with TestClient(app_factory(migrate_db=False), raise_server_exceptions=False):
        pass
    assert (tmp_path / "uploads").is_dir()
    assert (tmp_path / "chroma").is_dir()
    assert (tmp_path / "sqlite").is_dir()
