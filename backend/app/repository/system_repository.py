"""Database liveness and schema revision lookups."""

from sqlalchemy import text
from sqlalchemy.exc import OperationalError
from sqlalchemy.ext.asyncio import AsyncSession


class SystemRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def ping(self) -> None:
        await self._session.execute(text("SELECT 1"))

    async def schema_revision(self) -> str | None:
        """Current Alembic revision, or None when the version table is missing."""
        try:
            result = await self._session.execute(text("SELECT version_num FROM alembic_version LIMIT 1"))
        except OperationalError:
            return None
        return result.scalar_one_or_none()
