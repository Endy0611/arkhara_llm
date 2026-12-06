from collections.abc import Sequence
from datetime import datetime

from sqlalchemy import case, exists, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.model.entity import (
    MSG_COMPLETE,
    MSG_FAILED,
    MSG_GENERATING,
    ROLE_ASSISTANT,
    ROLE_USER,
    Conversation,
    Message,
    MessageSource,
)
from app.repository.conversation_repository import visitor_chats_of


def _unanswered() -> object:
    """A finished answer that cited nothing because retrieval found no sources."""
    return (
        (Message.role == ROLE_ASSISTANT)
        & (Message.status == MSG_COMPLETE)
        & ~exists().where(MessageSource.message_id == Message.id)
    )


class MessageRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def add(self, message: Message) -> None:
        self._session.add(message)

    async def get(self, message_id: str) -> Message | None:
        return await self._session.get(Message, message_id)

    async def list_for_conversation(self, conversation_id: str) -> Sequence[Message]:
        # Deterministic order: time, then the question before its answer, then id.
        role_order = case((Message.role == ROLE_USER, 0), else_=1)
        rows = await self._session.execute(
            select(Message)
            .where(Message.conversation_id == conversation_id)
            .order_by(Message.created_at, role_order, Message.id)
        )
        return rows.scalars().all()

    async def fail_generating(self, now: datetime) -> int:
        result = await self._session.execute(
            update(Message)
            .where(Message.status == MSG_GENERATING)
            .values(status=MSG_FAILED, error_code="GENERATION_FAILED", updated_at=now)
            .execution_options(synchronize_session=False)
        )
        return int(result.rowcount or 0)

    # --- bots ---------------------------------------------------------------------------------
    async def conversation_summaries(
        self, conversation_ids: Sequence[str]
    ) -> dict[str, tuple[int, datetime | None, int]]:
        """Per conversation: (message count, newest message time, unanswered answers)."""
        if not conversation_ids:
            return {}
        rows = await self._session.execute(
            select(
                Message.conversation_id,
                func.count(),
                func.max(Message.created_at),
                func.sum(case((_unanswered(), 1), else_=0)),
            )
            .where(Message.conversation_id.in_(list(conversation_ids)))
            .group_by(Message.conversation_id)
        )
        return {str(cid): (int(n), last, int(un or 0)) for cid, n, last, un in rows.all()}

    async def bot_daily_questions(self, bot_id: str, since: datetime) -> dict[str, int]:
        """Visitor questions per UTC day (playground excluded)."""
        day = func.date(Message.created_at)
        rows = await self._session.execute(
            select(day, func.count())
            .join(Conversation, Conversation.id == Message.conversation_id)
            .where(visitor_chats_of(bot_id), Message.role == ROLE_USER, Message.created_at >= since)
            .group_by(day)
        )
        return {str(d): int(n) for d, n in rows.all()}

    async def bot_unanswered(self, bot_id: str, since: datetime) -> int:
        result = await self._session.execute(
            select(func.count())
            .select_from(Message)
            .join(Conversation, Conversation.id == Message.conversation_id)
            .where(visitor_chats_of(bot_id), Message.created_at >= since, _unanswered())
        )
        return int(result.scalar_one())
