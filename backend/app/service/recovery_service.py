"""Startup tasks: storage directories and restart recovery (FR-10, FR-13)."""

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.config.logging import get_logger
from app.config.settings import Settings
from app.repository.document_repository import DocumentRepository
from app.repository.message_repository import MessageRepository
from app.service.system_service import check_schema
from app.utils.time import utc_now

logger = get_logger(__name__)

INTERRUPTED_MESSAGE = "Processing was interrupted by an application restart. Reprocess this document."


def ensure_storage_dirs(config: Settings) -> None:
    for path in (config.upload_path, config.chroma_path, config.sqlite_path.parent):
        try:
            path.mkdir(parents=True, exist_ok=True)
        except OSError as exc:
            logger.error("storage_dir_failed", error_code="STORAGE_ERROR", error_type=type(exc).__name__)


async def recover_interrupted_work(sessions: async_sessionmaker[AsyncSession]) -> None:
    if (await check_schema(sessions)).status != "UP":
        logger.warning("recovery_skipped", reason="schema_not_migrated")
        return
    now = utc_now()
    async with sessions() as session:
        documents = await DocumentRepository(session).fail_interrupted(INTERRUPTED_MESSAGE, now)
        messages = await MessageRepository(session).fail_generating(now)
        await session.commit()
    if documents or messages:
        logger.info("recovery_complete", documents_failed=documents, messages_failed=messages)
