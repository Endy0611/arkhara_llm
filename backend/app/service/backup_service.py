"""Backup download: a consistent SQLite snapshot plus every stored PDF in one zip (no vectors, no secrets)."""

import asyncio
import json
import shutil
import sqlite3
import tempfile
import zipfile
from dataclasses import dataclass
from pathlib import Path

from app.config.database import get_migration_head
from app.config.logging import get_logger
from app.config.settings import APP_VERSION, Settings
from app.exception.errors import StorageError
from app.security.path_guard import PathTraversalError, resolve_inside
from app.utils.time import utc_now

logger = get_logger(__name__)

DB_ARCHIVE_NAME = "database/docuchat.db"
UPLOADS_PREFIX = "uploads"
MANIFEST_NAME = "manifest.json"
MANIFEST_NOTE = "Vectors are not included; after restoring, use Reprocess all."


@dataclass(frozen=True)
class BackupArchive:
    path: Path
    filename: str
    work_dir: Path

    def cleanup(self) -> None:
        shutil.rmtree(self.work_dir, ignore_errors=True)


def _snapshot_database(source: Path, target: Path) -> tuple[str | None, int]:
    """Copy with SQLite's online backup API (safe while the app is writing). Returns (revision, document count)."""
    src = sqlite3.connect(source)
    try:
        dst = sqlite3.connect(target)
        try:
            src.backup(dst)
            revision = None
            try:
                row = dst.execute("SELECT version_num FROM alembic_version LIMIT 1").fetchone()
                revision = str(row[0]) if row else None
            except sqlite3.OperationalError:
                pass
            count = int(dst.execute("SELECT COUNT(*) FROM documents").fetchone()[0])
        finally:
            dst.close()
    finally:
        src.close()
    return revision, count


def _stored_pdfs(upload_dir: Path) -> list[tuple[Path, str]]:
    if not upload_dir.is_dir():
        return []
    found: list[tuple[Path, str]] = []
    for path in sorted(upload_dir.rglob("*")):
        if path.is_symlink() or not path.is_file() or path.name.startswith("."):
            continue
        relative = path.relative_to(upload_dir).as_posix()
        try:
            resolve_inside(upload_dir, relative)
        except PathTraversalError:
            continue
        found.append((path, relative))
    return found


def build_backup_sync(config: Settings) -> BackupArchive:
    created = utc_now()
    filename = f"akkhara-backup-{created.strftime('%Y%m%d-%H%M%S')}.zip"
    work_dir = Path(tempfile.mkdtemp(prefix="akkhara-backup-"))
    try:
        snapshot = work_dir / "docuchat.db"
        revision, document_count = _snapshot_database(config.sqlite_path, snapshot)
        manifest = {
            "app_version": APP_VERSION,
            "created_at": created.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "alembic_revision": revision or get_migration_head(),
            "embedding_model": config.ollama_embedding_model,
            "document_count": document_count,
            "note": MANIFEST_NOTE,
        }
        archive = work_dir / filename
        with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as zf:
            zf.write(snapshot, DB_ARCHIVE_NAME)
            for path, relative in _stored_pdfs(config.upload_path):
                zf.write(path, f"{UPLOADS_PREFIX}/{relative}")
            zf.writestr(MANIFEST_NAME, json.dumps(manifest, indent=2) + "\n")
        snapshot.unlink(missing_ok=True)
        return BackupArchive(path=archive, filename=filename, work_dir=work_dir)
    except Exception:
        shutil.rmtree(work_dir, ignore_errors=True)
        raise


class BackupService:
    def __init__(self, config: Settings) -> None:
        self._config = config

    async def create(self) -> BackupArchive:
        try:
            archive = await asyncio.to_thread(build_backup_sync, self._config)
        except (OSError, sqlite3.Error) as exc:
            logger.warning("backup_failed", error_code="STORAGE_ERROR", error_type=type(exc).__name__)
            raise StorageError("Creating the backup failed.") from exc
        logger.info("backup_created", operation="backup")
        return archive
