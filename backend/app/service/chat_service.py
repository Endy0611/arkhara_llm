"""RAG chat orchestration (spec 7.1, 9.4).

Order: embed -> retrieve -> build context -> build prompt -> generate -> validate citations -> persist.
Validation happens before the stream opens so errors return as normal JSON responses.
"""

import asyncio
import json
import re
import uuid
from collections.abc import AsyncIterator
from contextlib import aclosing
from dataclasses import dataclass
from typing import Literal

import anyio
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.config.logging import get_logger
from app.config.settings import Settings
from app.exception.errors import (
    AppError,
    ConversationNotFoundError,
    MessageBusyError,
    MessageNotFoundError,
)
from app.model.dto.request.conversation_request import AskQuestionRequest
from app.model.entity import (
    MSG_CANCELLED,
    MSG_COMPLETE,
    MSG_FAILED,
    MSG_GENERATING,
    ROLE_ASSISTANT,
    ROLE_USER,
    Message,
    MessageSource,
)
from app.repository.conversation_repository import ConversationRepository
from app.repository.message_repository import MessageRepository
from app.repository.message_source_repository import MessageSourceRepository
from app.security.caller import Caller
from app.service.citation_validator import validate_citations
from app.service.context_builder import ContextSource, build_context
from app.service.embedding_service import EmbeddingService
from app.service.ollama_service import ChatProvider, ChatTurn, ToolCallRequest
from app.service.prompt_builder import (
    NO_RESULTS_ANSWER,
    HistoryTurn,
    build_messages,
    tool_result_turn,
    trim_history,
)
from app.service.retrieval_service import RetrievalService
from app.service.settings_service import EffectiveSettings, SettingsService
from app.service.tool_service import ToolService, ToolSpec
from app.utils.sse import sse_event
from app.utils.time import utc_now
from app.utils.titles import DEFAULT_CONVERSATION_TITLE, title_from_question

logger = get_logger(__name__)

Scope = Literal["all", "selected"]

# A follow-up this short ("explain that more") is searched together with the previous question.
FOLLOW_UP_MAX_WORDS = 8
FOLLOW_UP_MAX_CHARS = 40


def retrieval_query(question: str, history: list[HistoryTurn]) -> str:
    """The text embedded for retrieval. Short follow-ups borrow the previous question's topic."""
    if history and (len(question.split()) < FOLLOW_UP_MAX_WORDS or len(question) < FOLLOW_UP_MAX_CHARS):
        return f"{history[-1].question}\n{question}"
    return question


class GenerationRegistry:
    """In-memory map of running generations so Stop can cancel them (single-process app)."""

    def __init__(self) -> None:
        self._events: dict[str, asyncio.Event] = {}

    def register(self, message_id: str) -> asyncio.Event:
        event = asyncio.Event()
        self._events[message_id] = event
        return event

    def release(self, message_id: str) -> None:
        self._events.pop(message_id, None)

    def cancel(self, message_id: str) -> bool:
        event = self._events.get(message_id)
        if event is None:
            return False
        event.set()
        return True

    def is_active(self, message_id: str) -> bool:
        return message_id in self._events


@dataclass(frozen=True)
class PreparedGeneration:
    conversation_id: str
    user_message_id: str
    assistant_message_id: str
    question: str
    scope: Scope
    requested_ids: list[str]
    search_ids: list[str]
    top_k: int
    chat_model: str
    temperature: float
    system_prompt: str
    max_context_characters: int
    tools_active: bool = False
    internet_enabled: bool = False
    tools_notice: str | None = None
    # The signed-in user the answer is for (scopes tools such as list_documents). None for bot chats.
    owner_id: str | None = None
    # Fixed reply when nothing was retrieved (a bot with no documents). None = the generic NO_RESULTS_ANSWER.
    no_results_answer: str | None = None


@dataclass(frozen=True)
class ToolState:
    active: bool
    internet: bool
    notice: str | None


class ChatService:
    def __init__(
        self,
        sessions: async_sessionmaker[AsyncSession],
        config: Settings,
        settings_service: SettingsService,
        retrieval: RetrievalService,
        embeddings: EmbeddingService,
        chat: ChatProvider,
        registry: GenerationRegistry,
        tools: ToolService | None = None,
    ) -> None:
        self._sessions = sessions
        self._config = config
        self._settings = settings_service
        self._retrieval = retrieval
        self._embeddings = embeddings
        self._chat = chat
        self._registry = registry
        self._tools = tools

    async def _tool_state(self, effective: EffectiveSettings) -> ToolState:
        if self._tools is None or not effective.tools_enabled:
            return ToolState(False, False, None)
        if not await self._chat.supports_tools(effective.chat_model):
            return ToolState(
                False,
                False,
                f"{effective.chat_model} cannot use tools. Pick a tool-capable model such as qwen3:8b "
                "or qwen2.5-coder:7b in Settings.",
            )
        return ToolState(True, effective.internet_tools_enabled, None)

    # --- preparation (raises AppError -> JSON) --------------------------------------------
    async def prepare_question(
        self, caller: Caller, conversation_id: str, request: AskQuestionRequest
    ) -> PreparedGeneration:
        effective = await self._settings.get_effective()
        requested = [str(i) for i in request.document_ids]
        async with self._sessions() as session:
            if await ConversationRepository(session).get_owned(conversation_id, caller.user_id) is None:
                raise ConversationNotFoundError()
        tool_state = await self._tool_state(effective)
        search_ids = await self._retrieval.resolve_scope(
            request.document_scope,
            requested,
            self._config.ollama_embedding_model,
            caller.user_id,
            allow_empty=tool_state.active,
        )
        top_k = request.top_k or effective.top_k
        user_id, assistant_id = await self._persist_turn(
            conversation_id,
            request.question,
            request.document_scope,
            requested,
            top_k,
            effective.chat_model,
            effective.temperature,
        )
        return PreparedGeneration(
            conversation_id=conversation_id,
            user_message_id=user_id,
            assistant_message_id=assistant_id,
            question=request.question,
            scope=request.document_scope,
            requested_ids=requested,
            search_ids=search_ids,
            top_k=top_k,
            chat_model=effective.chat_model,
            temperature=effective.temperature,
            system_prompt=effective.system_prompt,
            max_context_characters=effective.max_context_characters,
            tools_active=tool_state.active,
            internet_enabled=tool_state.internet,
            tools_notice=tool_state.notice,
            owner_id=caller.user_id,
        )

    async def _persist_turn(
        self,
        conversation_id: str,
        question: str,
        scope: Scope,
        requested: list[str],
        top_k: int,
        chat_model: str,
        temperature: float,
    ) -> tuple[str, str]:
        """Store the question and an empty GENERATING answer. Returns (user message id, answer message id)."""
        now = utc_now()
        user_id, assistant_id = str(uuid.uuid4()), str(uuid.uuid4())
        async with self._sessions() as session:
            conversation = await ConversationRepository(session).get(conversation_id)
            if conversation is None:
                raise ConversationNotFoundError()
            repo = MessageRepository(session)
            await repo.add(
                Message(
                    id=user_id,
                    conversation_id=conversation_id,
                    role=ROLE_USER,
                    content=question,
                    status=MSG_COMPLETE,
                    created_at=now,
                    updated_at=now,
                )
            )
            await session.flush()
            await repo.add(
                Message(
                    id=assistant_id,
                    conversation_id=conversation_id,
                    role=ROLE_ASSISTANT,
                    content="",
                    status=MSG_GENERATING,
                    model_name=chat_model,
                    temperature=temperature,
                    parent_message_id=user_id,
                    document_scope=scope,
                    document_ids=json.dumps(requested),
                    top_k=top_k,
                    embedding_model=self._config.ollama_embedding_model,
                    created_at=now,
                    updated_at=now,
                )
            )
            if conversation.title == DEFAULT_CONVERSATION_TITLE:
                conversation.title = title_from_question(question)
            conversation.updated_at = now
            await session.commit()
        return user_id, assistant_id

    async def prepare_scoped(
        self,
        conversation_id: str,
        question: str,
        *,
        search_ids: list[str],
        top_k: int,
        chat_model: str | None,
        temperature: float,
        system_prompt: str,
        no_results_answer: str | None = None,
    ) -> PreparedGeneration:
        """A question against a fixed document set with no tools (used by RAG Studio bots).

        `chat_model` None falls back to the global model; `top_k` is capped at MAX_TOP_K.
        """
        effective = await self._settings.get_effective()
        chat_model = chat_model or effective.chat_model
        top_k = min(top_k, self._config.max_top_k)
        user_id, assistant_id = await self._persist_turn(
            conversation_id, question, "selected", search_ids, top_k, chat_model, temperature
        )
        return PreparedGeneration(
            conversation_id=conversation_id,
            user_message_id=user_id,
            assistant_message_id=assistant_id,
            question=question,
            scope="selected",
            requested_ids=search_ids,
            search_ids=search_ids,
            top_k=top_k,
            chat_model=chat_model,
            temperature=temperature,
            system_prompt=system_prompt,
            max_context_characters=effective.max_context_characters,
            no_results_answer=no_results_answer,
        )

    async def _owns_message(self, session: AsyncSession, caller: Caller, message: Message | None) -> bool:
        conversations = ConversationRepository(session)
        return (
            message is not None and await conversations.get_owned(message.conversation_id, caller.user_id) is not None
        )

    async def prepare_regenerate(self, caller: Caller, message_id: str) -> PreparedGeneration:
        effective = await self._settings.get_effective()
        async with self._sessions() as session:
            repo = MessageRepository(session)
            message = await repo.get(message_id)
            if (
                message is None
                or message.role != ROLE_ASSISTANT
                or not await self._owns_message(session, caller, message)
            ):
                raise MessageNotFoundError()
            if message.status == MSG_GENERATING or self._registry.is_active(message_id):
                raise MessageBusyError()
            parent = await repo.get(message.parent_message_id) if message.parent_message_id else None
            if parent is None:
                raise MessageNotFoundError("The original question for this answer no longer exists.")
            scope: Scope = "selected" if message.document_scope == "selected" else "all"
            requested: list[str] = json.loads(message.document_ids or "[]")
            question = parent.content
            top_k = min(message.top_k or effective.top_k, self._config.max_top_k)
        tool_state = await self._tool_state(effective)
        search_ids = await self._retrieval.resolve_scope(
            scope, requested, self._config.ollama_embedding_model, caller.user_id, allow_empty=tool_state.active
        )
        async with self._sessions() as session:
            message = await MessageRepository(session).get(message_id)
            if message is None:
                raise MessageNotFoundError()
            await MessageSourceRepository(session).delete_for_message(message_id)
            message.content = ""
            message.status = MSG_GENERATING
            message.error_code = None
            message.retrieval_duration_ms = None
            message.tool_calls = None
            message.model_name = effective.chat_model
            message.temperature = effective.temperature
            message.embedding_model = self._config.ollama_embedding_model
            message.updated_at = utc_now()
            conversation = await ConversationRepository(session).get(message.conversation_id)
            if conversation is not None:
                conversation.updated_at = message.updated_at
            conversation_id = message.conversation_id
            user_id = message.parent_message_id or ""
            await session.commit()
        return PreparedGeneration(
            conversation_id=conversation_id,
            user_message_id=user_id,
            assistant_message_id=message_id,
            question=question,
            scope=scope,
            requested_ids=requested,
            search_ids=search_ids,
            top_k=top_k,
            chat_model=effective.chat_model,
            temperature=effective.temperature,
            system_prompt=effective.system_prompt,
            max_context_characters=effective.max_context_characters,
            tools_active=tool_state.active,
            internet_enabled=tool_state.internet,
            tools_notice=tool_state.notice,
            owner_id=caller.user_id,
        )

    async def cancel(self, caller: Caller, message_id: str) -> bool:
        """Another user's message answers exactly like an unknown one (not cancelled), so ids are not confirmed."""
        async with self._sessions() as session:
            if not await self._owns_message(session, caller, await MessageRepository(session).get(message_id)):
                return False
        return self._registry.cancel(message_id)

    # --- streaming ------------------------------------------------------------------------
    async def stream(self, p: PreparedGeneration) -> AsyncIterator[str]:
        cancel_event = self._registry.register(p.assistant_message_id)
        parts: list[str] = []
        sources: list[ContextSource] = []
        tool_log: list[dict[str, object]] = []
        finished = False
        try:
            history = await self._load_history(p)
            query = retrieval_query(p.question, history)
            retrieval = await self._retrieval.retrieve(query, p.search_ids, p.top_k, self._embeddings)
            context = build_context(retrieval.hits, p.max_context_characters)
            sources = context.sources
            await self._save_retrieval(p.assistant_message_id, sources, retrieval.duration_ms)
            specs = self._tools.available(p.internet_enabled) if (p.tools_active and self._tools) else []
            yield sse_event(
                "metadata",
                {
                    "message_id": p.assistant_message_id,
                    "user_message_id": p.user_message_id,
                    "conversation_id": p.conversation_id,
                    "retrieval_count": len(sources),
                    "model": p.chat_model,
                    "tools_enabled": bool(specs),
                    "internet_tools_enabled": bool(specs) and p.internet_enabled,
                    "tools_notice": p.tools_notice,
                },
            )
            if not sources and not specs:
                answer = p.no_results_answer or NO_RESULTS_ANSWER
                parts.append(answer)
                yield sse_event("token", {"content": answer})
                await self._finish(p.assistant_message_id, answer, MSG_COMPLETE, None, set())
                finished = True
                yield sse_event("sources", {"items": []})
                yield sse_event("done", {"status": MSG_COMPLETE, "content": answer, "invalid_citations": []})
                return

            messages = build_messages(p.system_prompt, context.text, p.question, tools=bool(specs), history=history)
            cancelled = False
            max_rounds = self._config.max_tool_rounds if specs else 0
            for round_index in range(max_rounds + 1):
                # The last round offers no tools, so the model must answer.
                offered = specs if round_index < max_rounds else []
                calls: list[ToolCallRequest] = []
                round_text: list[str] = []
                async with aclosing(
                    self._chat.chat_stream(
                        p.chat_model,
                        messages,
                        p.temperature,
                        self._config.ollama_context_window,
                        tools=[s.to_ollama() for s in offered] or None,
                    )
                ) as stream:
                    async for item in stream:
                        if cancel_event.is_set():
                            cancelled = True
                            break
                        if isinstance(item, ToolCallRequest):
                            calls.append(item)
                            continue
                        round_text.append(item)
                        parts.append(item)
                        yield sse_event("token", {"content": item})
                if cancelled or cancel_event.is_set() or not calls or self._tools is None:
                    break
                embedded = [c.text for c in calls if c.text]
                if embedded:
                    # The model wrote the call as JSON inside its answer: drop that text from the answer.
                    cleaned = "".join(round_text)
                    for snippet in embedded:
                        cleaned = cleaned.replace(snippet, "")
                    cleaned = re.sub(r"```(?:json)?\s*```", "", cleaned).strip()
                    del parts[len(parts) - len(round_text) :]
                    round_text = [cleaned + chr(10) + chr(10)] if cleaned else []
                    parts.extend(round_text)
                messages.append(ChatTurn(role="assistant", content="".join(round_text), tool_calls=tuple(calls)))
                for call in calls:
                    if cancel_event.is_set():
                        break
                    entry = self._tool_entry(call, specs, len(tool_log))
                    tool_log.append(entry)
                    yield sse_event("tool", entry)
                    outcome = await self._tools.call(call.name, call.arguments, p.internet_enabled, owner_id=p.owner_id)
                    entry.update(
                        status="done" if outcome.ok else "error",
                        summary=outcome.summary,
                        duration_ms=outcome.duration_ms,
                    )
                    yield sse_event("tool", entry)
                    messages.append(tool_result_turn(call.name, outcome.content))
            cancelled = cancelled or cancel_event.is_set()

            check = validate_citations("".join(parts), [s.label for s in sources])
            status = MSG_CANCELLED if cancelled else MSG_COMPLETE
            await self._finish(p.assistant_message_id, check.content, status, None, check.cited, tool_log)
            finished = True
            yield sse_event("sources", {"items": [self._source_item(s, s.label in check.cited) for s in sources]})
            if cancelled:
                yield sse_event("cancelled", {"status": MSG_CANCELLED, "content": check.content})
            else:
                yield sse_event(
                    "done",
                    {"status": MSG_COMPLETE, "content": check.content, "invalid_citations": sorted(check.invalid)},
                )
        except AppError as exc:
            content = "".join(parts)
            await self._finish(p.assistant_message_id, content, MSG_FAILED, exc.code, set(), tool_log)
            finished = True
            yield sse_event("error", {"code": exc.code, "message": exc.message})
        except (asyncio.CancelledError, GeneratorExit):
            if not finished:
                # Validate citations even on a hard disconnect so invented labels are never stored.
                check = validate_citations("".join(parts), [s.label for s in sources])
                await self._finish(p.assistant_message_id, check.content, MSG_CANCELLED, None, check.cited, tool_log)
                finished = True
            raise
        except Exception as exc:
            logger.exception("generation_crashed", error_code="GENERATION_FAILED", error_type=type(exc).__name__)
            await self._finish(p.assistant_message_id, "".join(parts), MSG_FAILED, "GENERATION_FAILED", set(), tool_log)
            finished = True
            yield sse_event(
                "error", {"code": "GENERATION_FAILED", "message": "The local model failed to generate an answer."}
            )
        finally:
            self._registry.release(p.assistant_message_id)

    async def _load_history(self, p: PreparedGeneration) -> list[HistoryTurn]:
        """Completed question/answer pairs before this generation's question, trimmed to the budget.

        Only pairs older than `p.user_message_id` count, so the current question and the answer being
        generated or regenerated are never included. Nothing new is stored.
        """
        turns_wanted = self._config.history_turns
        if turns_wanted <= 0:
            return []
        async with self._sessions() as session:
            rows = list(await MessageRepository(session).list_for_conversation(p.conversation_id))
        position = next((i for i, m in enumerate(rows) if m.id == p.user_message_id), None)
        if position is None:
            return []
        earlier = rows[:position]
        questions = {m.id: m for m in earlier if m.role == ROLE_USER}
        pairs = [
            HistoryTurn(questions[m.parent_message_id].content, m.content)
            for m in earlier
            if m.role == ROLE_ASSISTANT
            and m.status == MSG_COMPLETE
            and m.content.strip()
            and m.parent_message_id in questions
        ]
        return trim_history(pairs[-turns_wanted:], self._config.history_max_characters)

    @staticmethod
    def _tool_entry(call: ToolCallRequest, specs: list[ToolSpec], index: int) -> dict[str, object]:
        spec = next((s for s in specs if s.name == call.name), None)
        arguments = json.dumps(call.arguments, ensure_ascii=False)
        return {
            "id": f"tool-{index + 1}",
            "name": call.name,
            "source": spec.source if spec else "unknown",
            "internet": spec.internet if spec else False,
            "arguments": arguments if len(arguments) <= 500 else arguments[:500] + "...",
            "status": "running",
            "summary": None,
            "duration_ms": None,
        }

    @staticmethod
    def _source_item(source: ContextSource, cited: bool) -> dict[str, object]:
        hit = source.hit
        return {
            "label": source.label,
            "rank": source.rank,
            "document_id": hit.document_id,
            "document_name": hit.document_name,
            "chunk_id": hit.chunk_id,
            "page_number": hit.page_number,
            "cosine_distance": hit.distance,
            "cited": cited,
            "match_type": hit.match,
        }

    async def _save_retrieval(self, message_id: str, sources: list[ContextSource], duration_ms: int) -> None:
        async with self._sessions() as session:
            message = await MessageRepository(session).get(message_id)
            if message is None:
                return
            message.retrieval_duration_ms = duration_ms
            await MessageSourceRepository(session).add_all(
                [
                    MessageSource(
                        id=str(uuid.uuid4()),
                        message_id=message_id,
                        document_id=s.hit.document_id,
                        chunk_id=s.hit.chunk_id,
                        document_name_snapshot=s.hit.document_name,
                        page_number=s.hit.page_number,
                        rank=s.rank,
                        source_label=s.label,
                        cosine_distance=s.hit.distance,
                        excerpt_snapshot=s.hit.content,
                        cited=False,
                        match_type=s.hit.match,
                    )
                    for s in sources
                ]
            )
            await session.commit()

    async def _finish(
        self,
        message_id: str,
        content: str,
        status: str,
        error_code: str | None,
        cited: set[int],
        tool_log: list[dict[str, object]] | None = None,
    ) -> None:
        """Persist the final state. Shielded so a client disconnect cannot skip it."""
        with anyio.CancelScope(shield=True):
            try:
                async with self._sessions() as session:
                    message = await MessageRepository(session).get(message_id)
                    if message is None:
                        return
                    message.content = content
                    message.status = status
                    message.error_code = error_code
                    if tool_log:
                        for entry in tool_log:
                            if entry.get("status") == "running":
                                entry["status"] = "error"
                                entry["summary"] = "Stopped"
                        message.tool_calls = json.dumps(tool_log, ensure_ascii=False)
                    message.updated_at = utc_now()
                    if cited:
                        for source in await MessageSourceRepository(session).list_for_message(message_id):
                            source.cited = source.source_label in cited
                    await session.commit()
            except Exception:
                logger.exception("message_persist_failed", error_code="STORAGE_ERROR")
        logger.info("generation_finished", operation="chat", model_name=None, status=status, error_code=error_code)
