"""RAG Studio chat: the public widget API and the admin playground.

Both reuse `ChatService.stream` (retrieval, prompt, generation, citation validation, persistence). This service
only decides what a bot may search, builds its prompt and settings, and shapes what a visitor is allowed to see.
"""

import uuid
from collections.abc import AsyncIterator
from contextlib import aclosing

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.config.logging import get_logger
from app.config.settings import Settings
from app.exception.errors import (
    BotNotFoundError,
    BotUnavailableError,
    ConversationNotFoundError,
    ForbiddenOriginError,
    InvalidBotKeyError,
)
from app.model.dto.request.bot_request import PlaygroundRequest, PublicChatRequest
from app.model.dto.response.public_response import (
    PublicConfigResponse,
    PublicHistoryItem,
    PublicHistoryResponse,
    PublicTheme,
)
from app.model.entity import (
    BOT_PUBLISHED,
    MSG_COMPLETE,
    PLAYGROUND_VISITOR,
    ROLE_ASSISTANT,
    ROLE_USER,
    Bot,
    Conversation,
)
from app.repository.bot_repository import BotRepository
from app.repository.conversation_repository import ConversationRepository
from app.repository.message_repository import MessageRepository
from app.security.bot_keys import match_key
from app.security.caller import Caller
from app.security.origins import normalize_origin
from app.service.bot_key_service import BotKeyService
from app.service.chat_service import ChatService, PreparedGeneration
from app.service.citation_validator import CITATION
from app.service.prompt_builder import bot_no_info_answer, build_bot_system_prompt, strip_source_labels
from app.service.rate_limiter import Lease, PublicLimiter
from app.utils.sse import parse_sse_frame, sse_event
from app.utils.time import utc_now
from app.utils.titles import DEFAULT_CONVERSATION_TITLE

logger = get_logger(__name__)

HISTORY_LIMIT = 20
# A label such as "[SOURCE 12]" is at most this long; a "[" further back than this cannot still be one.
LABEL_HOLD_CHARS = 16
_UNKNOWN_HASH = "0" * 64


class LabelStripper:
    """Removes `[SOURCE n]` labels from a token stream, holding back a possibly incomplete label at the end."""

    def __init__(self) -> None:
        self._held = ""

    def feed(self, text: str) -> str:
        buffer = self._held + text
        cut = buffer.rfind("[")
        if cut != -1 and "]" not in buffer[cut:] and len(buffer) - cut <= LABEL_HOLD_CHARS:
            self._held, buffer = buffer[cut:], buffer[:cut]
        else:
            self._held = ""
        return CITATION.sub("", buffer)

    def flush(self) -> str:
        held, self._held = self._held, ""
        return CITATION.sub("", held)


class BotChatService:
    def __init__(
        self,
        sessions: async_sessionmaker[AsyncSession],
        config: Settings,
        chat: ChatService,
        keys: BotKeyService,
        limiter: PublicLimiter,
    ) -> None:
        self._sessions = sessions
        self._config = config
        self._chat = chat
        self._keys = keys
        self._limiter = limiter

    # --- access checks (public API) --------------------------------------------------------------
    async def authenticate(self, bot_id: str, origin: str | None, key: str | None) -> Bot:
        """Bot exists and is PUBLISHED, then Origin is allowed, then the key matches (doc section 5).

        An unknown bot and a wrong key return the same error, so ids cannot be probed.
        """
        async with self._sessions() as session:
            bot = await BotRepository(session).get(bot_id)
        if bot is None:
            match_key(key, [("-", _UNKNOWN_HASH)])  # keep the cost of an unknown bot close to a wrong key
            raise InvalidBotKeyError()
        if bot.status != BOT_PUBLISHED:
            raise BotUnavailableError()
        normalized = normalize_origin(origin) if origin else None
        if normalized is None or normalized not in bot.allowed_origins:
            raise ForbiddenOriginError()
        key_id = await self._keys.verify(bot.id, key)
        if key_id is None:
            raise InvalidBotKeyError()
        if self._limiter.key_use_due(key_id):
            await self._keys.touch(key_id)
        return bot

    # --- public: config, history, chat ----------------------------------------------------------------
    @staticmethod
    def public_config(bot: Bot) -> PublicConfigResponse:
        theme = bot.theme
        return PublicConfigResponse(
            id=bot.id,
            name=bot.name,
            welcome_message=bot.welcome_message,
            suggested_questions=list(bot.suggested_questions),
            language=bot.language,  # type: ignore[arg-type]
            show_sources=bot.show_sources,
            theme=PublicTheme(
                primary_color=theme["primary_color"],
                position=theme["position"],
                title=theme["title"],
                launcher_label=theme.get("launcher_label"),
            ),
        )

    async def public_history(self, bot: Bot, visitor_id: str) -> PublicHistoryResponse:
        """The last messages of this visitor's own conversation: finished answers and the questions they answer."""
        async with self._sessions() as session:
            conversation = await ConversationRepository(session).get_for_visitor(bot.id, visitor_id)
            rows = list(await MessageRepository(session).list_for_conversation(conversation.id)) if conversation else []
        answered = {
            m.parent_message_id
            for m in rows
            if m.role == ROLE_ASSISTANT and m.status == MSG_COMPLETE and m.content.strip()
        }
        items: list[PublicHistoryItem] = []
        for m in rows:
            if m.role == ROLE_ASSISTANT and m.status == MSG_COMPLETE and m.content.strip():
                content = m.content if bot.show_sources else strip_source_labels(m.content)
                items.append(PublicHistoryItem(role="ASSISTANT", content=content))
            elif m.role == ROLE_USER and m.id in answered:
                items.append(PublicHistoryItem(role="USER", content=m.content))
        return PublicHistoryResponse(items=items[-HISTORY_LIMIT:])

    async def start_public_chat(self, bot: Bot, request: PublicChatRequest, client_ip: str) -> AsyncIterator[str]:
        """Rate limits, then the stored question. Errors raised here become normal JSON responses."""
        lease = self._limiter.admit(bot.id, request.visitor_id, client_ip)
        try:
            conversation_id = await self._conversation_for(bot, request.visitor_id)
            prepared = await self._prepare(bot, conversation_id, request.question)
        except BaseException:
            lease.release()
            raise
        logger.info("public_chat_started", bot_id=bot.id)
        return self._public_frames(self._chat.stream(prepared), bot.show_sources, lease)

    # --- admin playground -----------------------------------------------------------------------------
    async def start_playground(self, caller: Caller, bot_id: str, request: PlaygroundRequest) -> AsyncIterator[str]:
        async with self._sessions() as session:
            bot = await BotRepository(session).get_owned(bot_id, caller.user_id)
            if bot is None:
                raise BotNotFoundError()
            if request.conversation_id is not None:
                conversation = await ConversationRepository(session).get(str(request.conversation_id))
                if (
                    conversation is None
                    or conversation.bot_id != bot_id
                    or conversation.visitor_id != PLAYGROUND_VISITOR
                ):
                    raise ConversationNotFoundError()
                conversation_id = conversation.id
            else:
                conversation_id = await self._new_conversation(session, bot, PLAYGROUND_VISITOR)
        prepared = await self._prepare(bot, conversation_id, request.question)
        return self._playground_frames(self._chat.stream(prepared))

    # --- shared ---------------------------------------------------------------------------------------
    async def _conversation_for(self, bot: Bot, visitor_id: str) -> str:
        async with self._sessions() as session:
            existing = await ConversationRepository(session).get_for_visitor(bot.id, visitor_id)
            if existing is not None:
                return existing.id
            return await self._new_conversation(session, bot, visitor_id)

    @staticmethod
    async def _new_conversation(session: AsyncSession, bot: Bot, visitor_id: str) -> str:
        """Bot conversations belong to the bot's owner (decision D-32)."""
        now = utc_now()
        conversation = Conversation(
            id=str(uuid.uuid4()),
            title=DEFAULT_CONVERSATION_TITLE,
            created_at=now,
            updated_at=now,
            bot_id=bot.id,
            visitor_id=visitor_id,
            owner_id=bot.owner_id,
        )
        await ConversationRepository(session).add(conversation)
        await session.commit()
        return conversation.id

    async def _searchable_ids(self, bot_id: str) -> list[str]:
        """The bot's READY documents indexed with the current embedding model. Nothing outside the bot."""
        async with self._sessions() as session:
            docs = await BotRepository(session).ready_documents(bot_id)
        return [d.id for d in docs if d.embedding_model == self._config.ollama_embedding_model]

    async def _prepare(self, bot: Bot, conversation_id: str, question: str) -> PreparedGeneration:
        return await self._chat.prepare_scoped(
            conversation_id,
            question,
            search_ids=await self._searchable_ids(bot.id),
            top_k=bot.top_k,
            chat_model=bot.chat_model,
            temperature=bot.temperature,
            system_prompt=build_bot_system_prompt(bot.system_prompt, bot.language),
            no_results_answer=bot_no_info_answer(bot.language, question),
        )

    @staticmethod
    async def _playground_frames(frames: AsyncIterator[str]) -> AsyncIterator[str]:
        async with aclosing(frames) as stream:
            async for frame in stream:
                if parse_sse_frame(frame)[0] != "tool":
                    yield frame

    @staticmethod
    async def _public_frames(frames: AsyncIterator[str], show_sources: bool, lease: Lease) -> AsyncIterator[str]:
        """What a visitor may see: no distances, chunk ids, file paths, model names or document ids."""
        stripper = None if show_sources else LabelStripper()
        try:
            async with aclosing(frames) as stream:
                async for frame in stream:
                    event, data = parse_sse_frame(frame)
                    if event == "metadata":
                        yield sse_event("metadata", {"message_id": data["message_id"]})
                    elif event == "token":
                        text = stripper.feed(data["content"]) if stripper else data["content"]
                        if text:
                            yield sse_event("token", {"content": text})
                    elif event == "sources":
                        if show_sources:
                            items = [
                                {
                                    "label": s["label"],
                                    "document_name": s["document_name"],
                                    "page_number": s["page_number"],
                                }
                                for s in data["items"]
                            ]
                            yield sse_event("sources", {"items": items})
                    elif event in ("done", "cancelled"):
                        tail = stripper.flush() if stripper else ""
                        if tail:
                            yield sse_event("token", {"content": tail})
                        content = data["content"] if show_sources else strip_source_labels(data["content"])
                        yield sse_event("done", {"content": content})
                    elif event == "error":
                        yield sse_event("error", {"code": data["code"], "message": data["message"]})
        finally:
            lease.release()
