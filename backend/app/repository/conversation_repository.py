from collections.abc import Sequence

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.model.entity import Conversation


class ConversationRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def add(self, conversation: Conversation) -> None:
        self._session.add(conversation)

    async def get(self, conversation_id: str) -> Conversation | None:
        return await self._session.get(Conversation, conversation_id)

    async def list_page(self, offset: int, limit: int) -> tuple[Sequence[Conversation], int]:
        total = (await self._session.execute(select(func.count()).select_from(Conversation))).scalar_one()
        rows = await self._session.execute(
            select(Conversation).order_by(Conversation.updated_at.desc(), Conversation.id).offset(offset).limit(limit)
        )
        return rows.scalars().all(), int(total)

    async def delete(self, conversation_id: str) -> None:
        await self._session.execute(delete(Conversation).where(Conversation.id == conversation_id))
