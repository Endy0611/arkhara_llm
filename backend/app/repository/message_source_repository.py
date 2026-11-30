from collections import defaultdict
from collections.abc import Sequence

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.model.entity import MessageSource


class MessageSourceRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def add_all(self, sources: Sequence[MessageSource]) -> None:
        self._session.add_all(list(sources))

    async def list_for_message(self, message_id: str) -> Sequence[MessageSource]:
        rows = await self._session.execute(
            select(MessageSource).where(MessageSource.message_id == message_id).order_by(MessageSource.source_label)
        )
        return rows.scalars().all()

    async def list_for_messages(self, message_ids: Sequence[str]) -> dict[str, list[MessageSource]]:
        """One query for many messages (no N+1)."""
        grouped: dict[str, list[MessageSource]] = defaultdict(list)
        if not message_ids:
            return grouped
        rows = await self._session.execute(
            select(MessageSource)
            .where(MessageSource.message_id.in_(list(message_ids)))
            .order_by(MessageSource.message_id, MessageSource.source_label)
        )
        for source in rows.scalars().all():
            grouped[source.message_id].append(source)
        return grouped

    async def delete_for_message(self, message_id: str) -> None:
        await self._session.execute(delete(MessageSource).where(MessageSource.message_id == message_id))

    async def delete_for_document(self, document_id: str) -> None:
        await self._session.execute(delete(MessageSource).where(MessageSource.document_id == document_id))
