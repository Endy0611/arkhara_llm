from collections.abc import Sequence
from datetime import datetime

from sqlalchemy import case, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.model.entity import MSG_FAILED, MSG_GENERATING, ROLE_USER, Message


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
