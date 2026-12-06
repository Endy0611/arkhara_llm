"""Deletes old bot conversations: visitor chats after BOT_CONVERSATION_RETENTION_DAYS (0 keeps them),
admin playground chats after 7 days. Messages and their sources go with the conversation (cascade)."""

import asyncio
from datetime import datetime, timedelta

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.config.logging import get_logger
from app.repository.conversation_repository import ConversationRepository
from app.service.system_service import check_schema
from app.utils.time import utc_now

logger = get_logger(__name__)

PLAYGROUND_RETENTION_DAYS = 7
CLEANUP_INTERVAL_SECONDS = 6 * 60 * 60


class RetentionService:
    def __init__(self, sessions: async_sessionmaker[AsyncSession], retention_days: int) -> None:
        self._sessions = sessions
        self._retention_days = retention_days

    async def run_once(self, now: datetime | None = None) -> tuple[int, int]:
        """Returns (visitor conversations deleted, playground conversations deleted)."""
        now = now or utc_now()
        visitor_before = now - timedelta(days=self._retention_days) if self._retention_days > 0 else None
        async with self._sessions() as session:
            visitor, playground = await ConversationRepository(session).delete_expired(
                visitor_before, now - timedelta(days=PLAYGROUND_RETENTION_DAYS)
            )
            await session.commit()
        if visitor or playground:
            logger.info("bot_conversations_deleted", visitor_conversations=visitor, playground_conversations=playground)
        return visitor, playground

    async def run_forever(self, interval_seconds: float = CLEANUP_INTERVAL_SECONDS) -> None:
        """At startup and then every 6 hours. A failed pass is logged and retried at the next interval."""
        while True:
            try:
                if (await check_schema(self._sessions)).status == "UP":
                    await self.run_once()
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                logger.warning("retention_failed", error_code="STORAGE_ERROR", error_type=type(exc).__name__)
            await asyncio.sleep(interval_seconds)
