"""Adoption of rows from before multi-user accounts: the first admin request takes them (decision D-32)."""

import asyncio

from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.config.logging import get_logger
from app.repository.ownership_repository import OwnershipRepository
from app.security.caller import Caller

logger = get_logger(__name__)


class LegacyAdoption:
    """Lives on app.state. Runs the (idempotent) adoption once per process, on the first admin request."""

    def __init__(self) -> None:
        self._done = False
        self._lock = asyncio.Lock()

    async def ensure(self, sessions: async_sessionmaker[AsyncSession], caller: Caller) -> None:
        if self._done or not caller.is_admin:
            return
        async with self._lock:
            if self._done:
                return
            try:
                async with sessions() as session:
                    changed = await OwnershipRepository(session).adopt_unowned(caller.user_id)
                    await session.commit()
            except SQLAlchemyError as exc:
                # For example a database not migrated yet: the request goes on (status still reports it), and
                # the next admin request tries again.
                logger.warning("legacy_adoption_failed", error_code="STORAGE_ERROR", error_type=type(exc).__name__)
                return
            self._done = True
        if changed:
            logger.info("legacy_rows_adopted", operation="adopt", rows=changed)
