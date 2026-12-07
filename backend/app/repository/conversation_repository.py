from collections.abc import Sequence
from datetime import datetime

from sqlalchemy import ColumnElement, and_, delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.model.entity import PLAYGROUND_VISITOR, Conversation


def visitor_chats_of(bot_id: str) -> ColumnElement[bool]:
    """Real visitor conversations of one bot (the admin playground is excluded)."""
    return and_(Conversation.bot_id == bot_id, func.coalesce(Conversation.visitor_id, "") != PLAYGROUND_VISITOR)


class ConversationRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def add(self, conversation: Conversation) -> None:
        self._session.add(conversation)

    async def get(self, conversation_id: str) -> Conversation | None:
        return await self._session.get(Conversation, conversation_id)

    async def get_owned(self, conversation_id: str, owner_id: str) -> Conversation | None:
        rows = await self._session.execute(
            select(Conversation).where(Conversation.id == conversation_id, Conversation.owner_id == owner_id)
        )
        return rows.scalar_one_or_none()

    async def list_page(self, owner_id: str, offset: int, limit: int) -> tuple[Sequence[Conversation], int]:
        """The personal list: bot (visitor and playground) conversations never appear here."""
        personal = Conversation.bot_id.is_(None) & (Conversation.owner_id == owner_id)
        total = (
            await self._session.execute(select(func.count()).select_from(Conversation).where(personal))
        ).scalar_one()
        rows = await self._session.execute(
            select(Conversation)
            .where(personal)
            .order_by(Conversation.updated_at.desc(), Conversation.id)
            .offset(offset)
            .limit(limit)
        )
        return rows.scalars().all(), int(total)

    async def delete(self, conversation_id: str) -> None:
        await self._session.execute(delete(Conversation).where(Conversation.id == conversation_id))

    # --- bots ---------------------------------------------------------------------------------
    async def get_for_visitor(self, bot_id: str, visitor_id: str) -> Conversation | None:
        rows = await self._session.execute(
            select(Conversation)
            .where(Conversation.bot_id == bot_id, Conversation.visitor_id == visitor_id)
            .order_by(Conversation.created_at)
            .limit(1)
        )
        return rows.scalar_one_or_none()

    async def list_for_bot(self, bot_id: str, offset: int, limit: int) -> tuple[Sequence[Conversation], int]:
        condition = visitor_chats_of(bot_id)
        total = (
            await self._session.execute(select(func.count()).select_from(Conversation).where(condition))
        ).scalar_one()
        rows = await self._session.execute(
            select(Conversation)
            .where(condition)
            .order_by(Conversation.updated_at.desc(), Conversation.id)
            .offset(offset)
            .limit(limit)
        )
        return rows.scalars().all(), int(total)

    async def count_for_bot_since(self, bot_id: str, since: datetime) -> int:
        result = await self._session.execute(
            select(func.count())
            .select_from(Conversation)
            .where(visitor_chats_of(bot_id), Conversation.created_at >= since)
        )
        return int(result.scalar_one())

    async def delete_expired(self, visitor_before: datetime | None, playground_before: datetime) -> tuple[int, int]:
        """Delete old bot conversations (messages cascade). Returns (visitor, playground) counts."""
        visitor_chats = Conversation.bot_id.is_not(None) & (
            func.coalesce(Conversation.visitor_id, "") != PLAYGROUND_VISITOR
        )
        visitor = 0
        if visitor_before is not None:
            result = await self._session.execute(
                delete(Conversation).where(visitor_chats, Conversation.updated_at < visitor_before)
            )
            visitor = int(result.rowcount or 0)
        result = await self._session.execute(
            delete(Conversation).where(
                Conversation.bot_id.is_not(None),
                Conversation.visitor_id == PLAYGROUND_VISITOR,
                Conversation.updated_at < playground_before,
            )
        )
        return visitor, int(result.rowcount or 0)
