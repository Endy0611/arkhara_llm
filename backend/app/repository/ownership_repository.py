"""Adoption of rows created before multi-user accounts (migration 0005, decision D-32)."""

from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncSession

from app.model.entity import Bot, Conversation, Document


class OwnershipRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def adopt_unowned(self, owner_id: str) -> int:
        """Give every row without an owner to `owner_id`. Idempotent. Returns the number of rows changed."""
        changed = 0
        for entity in (Document, Conversation, Bot):
            result = await self._session.execute(
                update(entity)
                .where(entity.owner_id.is_(None))
                .values(owner_id=owner_id)
                .execution_options(synchronize_session=False)
            )
            changed += int(result.rowcount or 0)
        return changed
