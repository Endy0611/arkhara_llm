"""Publishable bot keys: create (shown once), revoke, verify, and throttled `last_used_at` updates."""

import uuid

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.config.limits import BOT_MAX_ACTIVE_KEYS
from app.exception.errors import BotNotFoundError, ValidationAppError
from app.model.dto.response.bot_response import CreatedKeyResponse
from app.model.entity import BotKey
from app.repository.bot_repository import BotKeyRepository, BotRepository
from app.security.bot_keys import generate_key, hash_key, key_prefix, match_key
from app.security.caller import Caller
from app.utils.time import utc_now


class BotKeyService:
    def __init__(self, sessions: async_sessionmaker[AsyncSession]) -> None:
        self._sessions = sessions

    async def create(self, caller: Caller, bot_id: str) -> CreatedKeyResponse:
        async with self._sessions() as session:
            bot = await BotRepository(session).get_owned(bot_id, caller.user_id)
            if bot is None:
                raise BotNotFoundError()
            keys = BotKeyRepository(session)
            if len(await keys.active_for_bot(bot_id)) >= BOT_MAX_ACTIVE_KEYS:
                raise ValidationAppError(
                    f"A bot can have at most {BOT_MAX_ACTIVE_KEYS} active keys. Revoke one first.",
                    {"max_active_keys": BOT_MAX_ACTIVE_KEYS},
                )
            now = utc_now()
            plain = generate_key()
            key = BotKey(
                id=str(uuid.uuid4()),
                bot_id=bot_id,
                prefix=key_prefix(plain),
                key_hash=hash_key(plain),
                created_at=now,
            )
            await keys.add(key)
            bot.updated_at = now
            await session.commit()
        return CreatedKeyResponse(id=key.id, key=plain, prefix=key.prefix, created_at=key.created_at)

    async def revoke(self, caller: Caller, bot_id: str, key_id: str) -> None:
        async with self._sessions() as session:
            bot = await BotRepository(session).get_owned(bot_id, caller.user_id)
            if bot is None:
                raise BotNotFoundError()
            key = await BotKeyRepository(session).get(bot_id, key_id)
            if key is None:
                raise BotNotFoundError("Key not found.")
            if key.revoked_at is None:
                key.revoked_at = utc_now()
                bot.updated_at = key.revoked_at
            await session.commit()

    async def verify(self, bot_id: str, provided: str | None) -> str | None:
        """Id of the active key that matches `provided`, or None."""
        async with self._sessions() as session:
            active = await BotKeyRepository(session).active_for_bot(bot_id)
        return match_key(provided, [(k.id, k.key_hash) for k in active])

    async def touch(self, key_id: str) -> None:
        async with self._sessions() as session:
            await BotKeyRepository(session).touch(key_id, utc_now())
            await session.commit()
