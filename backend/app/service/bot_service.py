"""RAG Studio admin: bots, their documents, allowed websites, keys' status rules, stats and visitor chats."""

import hashlib
import re
import unicodedata
import uuid
from collections.abc import Sequence
from datetime import timedelta
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.config.settings import Settings
from app.exception.errors import (
    BotNotFoundError,
    BotNotReadyError,
    ConversationNotFoundError,
    DocumentNotFoundError,
    InvalidOriginError,
    ModelNotFoundError,
    QuotaExceededError,
    ValidationAppError,
)
from app.model.dto.request.bot_request import (
    CreateBotRequest,
    SetBotDocumentsRequest,
    SetBotOriginsRequest,
    SetBotStatusRequest,
    UpdateBotRequest,
)
from app.model.dto.response.bot_response import (
    BotConversationListResponse,
    BotConversationResponse,
    BotKeyResponse,
    BotListResponse,
    BotResponse,
    BotStatsResponse,
    BotSummaryResponse,
    DailyCount,
    EmbedResponse,
    ThemeResponse,
)
from app.model.dto.response.conversation_response import MessageListResponse
from app.model.entity import BOT_DRAFT, BOT_PUBLISHED, STATUS_READY, Bot
from app.repository.bot_repository import BotKeyRepository, BotRepository
from app.repository.conversation_repository import ConversationRepository
from app.repository.document_repository import DocumentRepository
from app.repository.message_repository import MessageRepository
from app.security.caller import Caller
from app.security.origins import MAX_ORIGINS, normalize_origin
from app.service.conversation_service import ConversationService
from app.service.ollama_service import OllamaService, model_matches
from app.utils.time import utc_now

SLUG_MAX = 60
DEFAULT_WELCOME = "Hello! Ask me anything about our documents."
DEFAULT_PRIMARY_COLOR = "#2563eb"
STATS_MAX_DAYS = 90
SNIPPET = '<script src="{widget_url}" data-bot="{bot_id}" data-key="YOUR_BOT_KEY" async></script>'


def slugify(name: str) -> str:
    """Lower-case ASCII `[a-z0-9-]`, at most 60 characters. Khmer-only names fall back to `bot`."""
    ascii_name = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode("ascii").lower()
    slug = re.sub(r"[^a-z0-9]+", "-", ascii_name).strip("-")[:SLUG_MAX].strip("-")
    return slug or "bot"


def visitor_label(visitor_id: str | None) -> str:
    """Short non-reversible label for the admin list. The raw visitor id is never shown."""
    return hashlib.sha256((visitor_id or "").encode("utf-8")).hexdigest()[:6]


class BotService:
    def __init__(
        self,
        sessions: async_sessionmaker[AsyncSession],
        config: Settings,
        ollama: OllamaService,
    ) -> None:
        self._sessions = sessions
        self._config = config
        self._ollama = ollama

    # --- helpers -------------------------------------------------------------------------------
    @staticmethod
    async def _require(session: AsyncSession, caller: Caller, bot_id: str) -> Bot:
        """The bot only when the caller owns it; another user's bot is reported as missing (404)."""
        bot = await BotRepository(session).get_owned(bot_id, caller.user_id)
        if bot is None:
            raise BotNotFoundError()
        return bot

    @staticmethod
    async def _to_response(session: AsyncSession, bot: Bot) -> BotResponse:
        keys = await BotKeyRepository(session).list_for_bot(bot.id)
        document_ids = await BotRepository(session).document_ids(bot.id)
        theme: dict[str, Any] = bot.theme
        return BotResponse(
            id=bot.id,
            name=bot.name,
            slug=bot.slug,
            description=bot.description,
            status=bot.status,  # type: ignore[arg-type]
            system_prompt=bot.system_prompt,
            chat_model=bot.chat_model,
            temperature=bot.temperature,
            top_k=bot.top_k,
            welcome_message=bot.welcome_message,
            suggested_questions=list(bot.suggested_questions),
            language=bot.language,  # type: ignore[arg-type]
            show_sources=bot.show_sources,
            theme=ThemeResponse(
                primary_color=theme["primary_color"],
                position=theme["position"],
                title=theme["title"],
                launcher_label=theme.get("launcher_label"),
            ),
            allowed_origins=list(bot.allowed_origins),
            document_ids=document_ids,
            keys=[
                BotKeyResponse(
                    id=k.id,
                    prefix=k.prefix,
                    created_at=k.created_at,
                    last_used_at=k.last_used_at,
                    revoked_at=k.revoked_at,
                )
                for k in keys
            ],
            created_at=bot.created_at,
            updated_at=bot.updated_at,
        )

    async def _unique_slug(self, session: AsyncSession, name: str) -> str:
        repo = BotRepository(session)
        base = slugify(name)
        if not await repo.slug_exists(base):
            return base
        for n in range(2, 100):
            suffix = f"-{n}"
            candidate = base[: SLUG_MAX - len(suffix)].rstrip("-") + suffix
            if not await repo.slug_exists(candidate):
                return candidate
        return base[: SLUG_MAX - 7].rstrip("-") + "-" + uuid.uuid4().hex[:6]

    # --- CRUD ----------------------------------------------------------------------------------
    async def list_bots(self, caller: Caller) -> BotListResponse:
        async with self._sessions() as session:
            rows = await BotRepository(session).list_summaries(caller.user_id)
        items = [
            BotSummaryResponse(
                id=b.id,
                name=b.name,
                slug=b.slug,
                status=b.status,  # type: ignore[arg-type]
                document_count=d,
                conversation_count=c,
                updated_at=b.updated_at,
            )
            for b, d, c in rows
        ]
        return BotListResponse(items=items, total=len(items))

    async def create(self, caller: Caller, request: CreateBotRequest) -> BotResponse:
        now = utc_now()
        limit = self._config.max_bots_per_user
        async with self._sessions() as session:
            if await BotRepository(session).count_for_owner(caller.user_id) >= limit:
                raise QuotaExceededError(f"You can have at most {limit} bots. Delete one first.", {"max_bots": limit})
            bot = Bot(
                id=str(uuid.uuid4()),
                name=request.name,
                slug=await self._unique_slug(session, request.name),
                description=request.description,
                status=BOT_DRAFT,
                system_prompt=None,
                chat_model=None,
                temperature=self._config.default_temperature,
                top_k=min(self._config.default_top_k, self._config.max_top_k),
                welcome_message=DEFAULT_WELCOME,
                suggested_questions=[],
                language="auto",
                show_sources=True,
                theme={
                    "primary_color": DEFAULT_PRIMARY_COLOR,
                    "position": "bottom-right",
                    "title": request.name[:40],
                    "launcher_label": None,
                },
                allowed_origins=[],
                created_at=now,
                updated_at=now,
                owner_id=caller.user_id,
            )
            await BotRepository(session).add(bot)
            await session.commit()
            return await self._to_response(session, bot)

    async def get(self, caller: Caller, bot_id: str) -> BotResponse:
        async with self._sessions() as session:
            return await self._to_response(session, await self._require(session, caller, bot_id))

    async def update(self, caller: Caller, bot_id: str, request: UpdateBotRequest) -> BotResponse:
        if request.top_k > self._config.max_top_k:
            raise ValidationAppError(
                "The request is invalid.",
                [{"field": "top_k", "message": f"top_k must not exceed {self._config.max_top_k}."}],
            )
        async with self._sessions() as session:
            bot = await self._require(session, caller, bot_id)
            if request.chat_model and request.chat_model != bot.chat_model:
                installed = [m.name for m in await self._ollama.list_models()]
                if not model_matches(request.chat_model, installed):
                    raise ModelNotFoundError(details={"model": request.chat_model})
            bot.name = request.name
            bot.description = request.description
            bot.system_prompt = request.system_prompt
            bot.chat_model = request.chat_model
            bot.temperature = request.temperature
            bot.top_k = request.top_k
            bot.welcome_message = request.welcome_message
            bot.suggested_questions = list(request.suggested_questions)
            bot.language = request.language
            bot.show_sources = request.show_sources
            bot.theme = request.theme.model_dump()
            bot.updated_at = utc_now()
            await session.commit()
            return await self._to_response(session, bot)

    async def delete(self, caller: Caller, bot_id: str) -> None:
        async with self._sessions() as session:
            await self._require(session, caller, bot_id)
            await BotRepository(session).delete(bot_id)
            await session.commit()

    # --- documents, origins, status --------------------------------------------------------------
    async def set_documents(self, caller: Caller, bot_id: str, request: SetBotDocumentsRequest) -> BotResponse:
        ids = list(dict.fromkeys(str(i) for i in request.document_ids))
        async with self._sessions() as session:
            bot = await self._require(session, caller, bot_id)
            docs = {d.id: d for d in await DocumentRepository(session).get_many(ids, caller.user_id)}
            missing = [i for i in ids if i not in docs]
            if missing:
                raise DocumentNotFoundError("One or more selected documents do not exist.", {"missing": missing})
            not_ready = [i for i in ids if docs[i].status != STATUS_READY]
            if not_ready:
                raise ValidationAppError("Only documents with status READY can be added.", {"not_ready": not_ready})
            await BotRepository(session).set_documents(bot_id, ids)
            bot.updated_at = utc_now()
            await session.commit()
            return await self._to_response(session, bot)

    async def set_origins(self, caller: Caller, bot_id: str, request: SetBotOriginsRequest) -> BotResponse:
        origins = self.normalize_origins(request.origins)
        async with self._sessions() as session:
            bot = await self._require(session, caller, bot_id)
            bot.allowed_origins = origins
            bot.updated_at = utc_now()
            await session.commit()
            return await self._to_response(session, bot)

    @staticmethod
    def normalize_origins(raw: Sequence[str]) -> list[str]:
        normalized: list[str] = []
        for value in raw:
            origin = normalize_origin(value)
            if origin is None:
                raise InvalidOriginError(
                    "Use a website address such as https://example.com (no path, no wildcard).",
                    {"origin": value[:255]},
                )
            if origin not in normalized:
                normalized.append(origin)
        if len(normalized) > MAX_ORIGINS:
            raise InvalidOriginError(f"At most {MAX_ORIGINS} websites are allowed.", {"max": MAX_ORIGINS})
        return normalized

    async def set_status(self, caller: Caller, bot_id: str, request: SetBotStatusRequest) -> BotResponse:
        async with self._sessions() as session:
            bot = await self._require(session, caller, bot_id)
            if request.status == BOT_PUBLISHED:
                missing: list[str] = []
                if not await BotRepository(session).ready_documents(bot_id):
                    missing.append("documents")
                if not await BotKeyRepository(session).active_for_bot(bot_id):
                    missing.append("keys")
                if not bot.allowed_origins:
                    missing.append("origins")
                if missing:
                    raise BotNotReadyError(
                        "Add the missing items before publishing: " + ", ".join(missing) + ".",
                        {"missing": missing},
                    )
            bot.status = request.status
            bot.updated_at = utc_now()
            await session.commit()
            return await self._to_response(session, bot)

    # --- embed, stats, visitor chats ---------------------------------------------------------------
    async def embed(self, caller: Caller, bot_id: str) -> EmbedResponse:
        async with self._sessions() as session:
            await self._require(session, caller, bot_id)
        base = self._config.public_base_url
        if base is None:
            return EmbedResponse(public_base_url=None, widget_url=None, snippet_template=None)
        widget_url = f"{base}/public/v1/widget.js"
        return EmbedResponse(
            public_base_url=base,
            widget_url=widget_url,
            snippet_template=SNIPPET.format(widget_url=widget_url, bot_id=bot_id),
        )

    async def stats(self, caller: Caller, bot_id: str, days: int) -> BotStatsResponse:
        days = max(1, min(days, STATS_MAX_DAYS))
        today = utc_now().replace(hour=0, minute=0, second=0, microsecond=0)
        since = today - timedelta(days=days - 1)
        async with self._sessions() as session:
            await self._require(session, caller, bot_id)
            per_day = await MessageRepository(session).bot_daily_questions(bot_id, since)
            unanswered = await MessageRepository(session).bot_unanswered(bot_id, since)
            conversations = await ConversationRepository(session).count_for_bot_since(bot_id, since)
        daily = [
            DailyCount(date=(d := (since + timedelta(days=i)).date().isoformat()), messages=per_day.get(d, 0))
            for i in range(days)
        ]
        return BotStatsResponse(
            days=days,
            conversations=conversations,
            messages=sum(item.messages for item in daily),
            unanswered=unanswered,
            daily=daily,
        )

    async def conversations(self, caller: Caller, bot_id: str, page: int, size: int) -> BotConversationListResponse:
        async with self._sessions() as session:
            await self._require(session, caller, bot_id)
            rows, total = await ConversationRepository(session).list_for_bot(bot_id, (page - 1) * size, size)
            summaries = await MessageRepository(session).conversation_summaries([c.id for c in rows])
        items = []
        for c in rows:
            count, last, unanswered = summaries.get(c.id, (0, None, 0))
            items.append(
                BotConversationResponse(
                    id=c.id,
                    visitor_label=visitor_label(c.visitor_id),
                    message_count=count,
                    last_message_at=last,
                    unanswered=unanswered > 0,
                )
            )
        return BotConversationListResponse(items=items, total=total, page=page, size=size)

    async def conversation_messages(self, caller: Caller, bot_id: str, conversation_id: str) -> MessageListResponse:
        async with self._sessions() as session:
            await self._require(session, caller, bot_id)
            conversation = await ConversationRepository(session).get(conversation_id)
            if conversation is None or conversation.bot_id != bot_id:
                raise ConversationNotFoundError()
        return await ConversationService(self._sessions).messages(caller, conversation_id)
