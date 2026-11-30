"""Local PDF storage. Server-generated names only; every path goes through the path guard (RL-7)."""

import asyncio
import uuid
from pathlib import Path

from app.exception.errors import StorageError
from app.security.path_guard import resolve_inside


class FileStorageService:
    def __init__(self, upload_dir: Path) -> None:
        self._dir = upload_dir

    @staticmethod
    def new_stored_filename() -> str:
        return f"{uuid.uuid4().hex}.pdf"

    def _write(self, name: str, data: bytes) -> None:
        self._dir.mkdir(parents=True, exist_ok=True)
        path = resolve_inside(self._dir, name)
        with path.open("xb") as fh:
            fh.write(data)

    def _read(self, name: str) -> bytes:
        return resolve_inside(self._dir, name).read_bytes()

    def _delete(self, name: str) -> None:
        resolve_inside(self._dir, name).unlink(missing_ok=True)

    async def save(self, name: str, data: bytes) -> None:
        try:
            await asyncio.to_thread(self._write, name, data)
        except OSError as exc:
            raise StorageError("Saving the uploaded file failed.") from exc

    async def read(self, name: str) -> bytes:
        try:
            return await asyncio.to_thread(self._read, name)
        except FileNotFoundError as exc:
            raise StorageError("The stored PDF file is missing. Delete the document and upload it again.") from exc
        except OSError as exc:
            raise StorageError("Reading the stored PDF failed.") from exc

    async def delete(self, name: str) -> None:
        try:
            await asyncio.to_thread(self._delete, name)
        except OSError as exc:
            raise StorageError("Removing the stored PDF failed. The document was kept; try again.") from exc
