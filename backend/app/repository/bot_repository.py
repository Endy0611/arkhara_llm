from collections.abc import Sequence
from datetime import datetime

from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.model.entity import (
    PLAYGROUND_VISITOR,
    STATUS_READY,
    Bot,
    BotDocument,
    BotKey,
    Conversation,
    Document,
)


class BotRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def add(self, bot: Bot) -> None:
        self._session.add(bot)

    async def get(self, bot_id: str) -> Bot | None:
        return await self._session.get(Bot, bot_id)

    async def slug_exists(self, slug: str) -> bool:
        return (await self._session.execute(select(Bot.id).where(Bot.slug == slug))).first() is not None

    async def list_summaries(self) -> list[tuple[Bot, int, int]]:
        """Each bot with its document count and its visitor-conversation count (playground excluded)."""
        documents = (
            select(BotDocument.bot_id, func.count().label("n")).group_by(BotDocument.bot_id).subquery("documents")
        )
        conversations = (
            select(Conversation.bot_id, func.count().label("n"))
            .where(Conversation.bot_id.is_not(None), Conversation.visitor_id != PLAYGROUND_VISITOR)
            .group_by(Conversation.bot_id)
            .subquery("conversations")
        )
        rows = await self._session.execute(
            select(Bot, func.coalesce(documents.c.n, 0), func.coalesce(conversations.c.n, 0))
            .outerjoin(documents, documents.c.bot_id == Bot.id)
            .outerjoin(conversations, conversations.c.bot_id == Bot.id)
            .order_by(Bot.updated_at.desc(), Bot.id)
        )
        return [(bot, int(d), int(c)) for bot, d, c in rows.all()]

    async def delete(self, bot_id: str) -> None:
        await self._session.execute(delete(Bot).where(Bot.id == bot_id))

    # --- documents ---------------------------------------------------------------------------
    async def document_ids(self, bot_id: str) -> list[str]:
        rows = await self._session.execute(
            select(BotDocument.document_id).where(BotDocument.bot_id == bot_id).order_by(BotDocument.document_id)
        )
        return [str(r) for r in rows.scalars().all()]

    async def set_documents(self, bot_id: str, document_ids: Sequence[str]) -> None:
        await self._session.execute(delete(BotDocument).where(BotDocument.bot_id == bot_id))
        self._session.add_all([BotDocument(bot_id=bot_id, document_id=d) for d in document_ids])

    async def ready_documents(self, bot_id: str) -> Sequence[Document]:
        rows = await self._session.execute(
            select(Document)
            .join(BotDocument, BotDocument.document_id == Document.id)
            .where(BotDocument.bot_id == bot_id, Document.status == STATUS_READY)
        )
        return rows.scalars().all()


class BotKeyRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def add(self, key: BotKey) -> None:
        self._session.add(key)

    async def get(self, bot_id: str, key_id: str) -> BotKey | None:
        rows = await self._session.execute(select(BotKey).where(BotKey.id == key_id, BotKey.bot_id == bot_id))
        return rows.scalar_one_or_none()

    async def list_for_bot(self, bot_id: str) -> Sequence[BotKey]:
        rows = await self._session.execute(
            select(BotKey).where(BotKey.bot_id == bot_id).order_by(BotKey.created_at, BotKey.id)
        )
        return rows.scalars().all()

    async def active_for_bot(self, bot_id: str) -> Sequence[BotKey]:
        rows = await self._session.execute(
            select(BotKey).where(BotKey.bot_id == bot_id, BotKey.revoked_at.is_(None)).order_by(BotKey.created_at)
        )
        return rows.scalars().all()

    async def touch(self, key_id: str, now: datetime) -> None:
        await self._session.execute(update(BotKey).where(BotKey.id == key_id).values(last_used_at=now))
