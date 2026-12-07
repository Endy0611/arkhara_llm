"""Conversations and message history (spec 9.1)."""

import json
import uuid

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.exception.errors import ConversationNotFoundError, MessageNotFoundError
from app.model.dto.request.conversation_request import CreateConversationRequest, RenameConversationRequest
from app.model.dto.response.conversation_response import (
    ConversationListResponse,
    ConversationResponse,
    MessageListResponse,
    MessageResponse,
    SourceResponse,
    ToolCallResponse,
)
from app.model.dto.response.retrieval_response import RetrievalResponse, RetrievedChunkResponse
from app.model.entity import ROLE_ASSISTANT, Conversation, Message, MessageSource
from app.repository.conversation_repository import ConversationRepository
from app.repository.message_repository import MessageRepository
from app.repository.message_source_repository import MessageSourceRepository
from app.security.caller import Caller
from app.service.conversation_export import ConversationExport, render_conversation_markdown, safe_export_filename
from app.utils.time import utc_now
from app.utils.titles import DEFAULT_CONVERSATION_TITLE

DISTANCE_NOTE = "Raw cosine distance from ChromaDB. Lower means a closer match. It is not a probability or confidence."


def _conversation(c: Conversation) -> ConversationResponse:
    return ConversationResponse(id=c.id, title=c.title, created_at=c.created_at, updated_at=c.updated_at)


def _tool_calls(raw: str | None) -> list[ToolCallResponse]:
    if not raw:
        return []
    try:
        return [ToolCallResponse.model_validate(item) for item in json.loads(raw)]
    except (ValueError, TypeError):
        return []


def _ids(raw: str | None) -> list[str]:
    try:
        value = json.loads(raw or "[]")
    except json.JSONDecodeError:
        return []
    return [str(v) for v in value] if isinstance(value, list) else []


def _message(m: Message, sources: list[MessageSource]) -> MessageResponse:
    return MessageResponse(
        id=m.id,
        conversation_id=m.conversation_id,
        role=m.role,  # type: ignore[arg-type]
        content=m.content,
        status=m.status,  # type: ignore[arg-type]
        model_name=m.model_name,
        error_code=m.error_code,
        parent_message_id=m.parent_message_id,
        document_scope=m.document_scope,  # type: ignore[arg-type]
        document_ids=_ids(m.document_ids),
        sources=[
            SourceResponse(
                label=s.source_label,
                rank=s.rank,
                document_id=s.document_id,
                document_name=s.document_name_snapshot,
                chunk_id=s.chunk_id,
                page_number=s.page_number,
                cosine_distance=s.cosine_distance,
                cited=s.cited,
                match_type=s.match_type,
            )
            for s in sources
        ],
        tool_calls=_tool_calls(m.tool_calls),
        created_at=m.created_at,
        updated_at=m.updated_at,
    )


class ConversationService:
    def __init__(self, sessions: async_sessionmaker[AsyncSession]) -> None:
        self._sessions = sessions

    async def create(self, caller: Caller, request: CreateConversationRequest) -> ConversationResponse:
        now = utc_now()
        conversation = Conversation(
            id=str(uuid.uuid4()),
            title=request.title or DEFAULT_CONVERSATION_TITLE,
            created_at=now,
            updated_at=now,
            owner_id=caller.user_id,
        )
        async with self._sessions() as session:
            await ConversationRepository(session).add(conversation)
            await session.commit()
        return _conversation(conversation)

    async def list(self, caller: Caller, page: int, size: int) -> ConversationListResponse:
        async with self._sessions() as session:
            rows, total = await ConversationRepository(session).list_page(caller.user_id, (page - 1) * size, size)
        return ConversationListResponse(items=[_conversation(c) for c in rows], total=total, page=page, size=size)

    async def _require(self, session: AsyncSession, caller: Caller, conversation_id: str) -> Conversation:
        conversation = await ConversationRepository(session).get_owned(conversation_id, caller.user_id)
        if conversation is None:
            raise ConversationNotFoundError()
        return conversation

    async def get(self, caller: Caller, conversation_id: str) -> ConversationResponse:
        async with self._sessions() as session:
            return _conversation(await self._require(session, caller, conversation_id))

    async def rename(
        self, caller: Caller, conversation_id: str, request: RenameConversationRequest
    ) -> ConversationResponse:
        async with self._sessions() as session:
            conversation = await self._require(session, caller, conversation_id)
            conversation.title = request.title
            conversation.updated_at = utc_now()
            await session.commit()
            return _conversation(conversation)

    async def delete(self, caller: Caller, conversation_id: str) -> None:
        async with self._sessions() as session:
            await self._require(session, caller, conversation_id)
            await ConversationRepository(session).delete(conversation_id)
            await session.commit()

    async def messages(self, caller: Caller, conversation_id: str) -> MessageListResponse:
        async with self._sessions() as session:
            await self._require(session, caller, conversation_id)
            rows = await MessageRepository(session).list_for_conversation(conversation_id)
            sources = await MessageSourceRepository(session).list_for_messages([m.id for m in rows])
        return MessageListResponse(items=[_message(m, sources.get(m.id, [])) for m in rows])

    async def export(self, caller: Caller, conversation_id: str) -> ConversationExport:
        async with self._sessions() as session:
            conversation = await self._require(session, caller, conversation_id)
            rows = await MessageRepository(session).list_for_conversation(conversation_id)
            sources = await MessageSourceRepository(session).list_for_messages([m.id for m in rows])
        markdown = render_conversation_markdown(
            conversation.title, utc_now(), list(rows), sources, {m.id: _tool_calls(m.tool_calls) for m in rows}
        )
        return ConversationExport(markdown=markdown, filename=safe_export_filename(conversation.title))

    async def retrieval(self, caller: Caller, message_id: str) -> RetrievalResponse:
        """Stored retrieval run; vector search is never rerun (spec 12.6)."""
        async with self._sessions() as session:
            repo = MessageRepository(session)
            message = await repo.get(message_id)
            if (
                message is None
                or message.role != ROLE_ASSISTANT
                or await ConversationRepository(session).get_owned(message.conversation_id, caller.user_id) is None
            ):
                raise MessageNotFoundError()
            parent = await repo.get(message.parent_message_id) if message.parent_message_id else None
            sources = await MessageSourceRepository(session).list_for_message(message_id)
        return RetrievalResponse(
            message_id=message.id,
            question=parent.content if parent else "",
            embedding_model=message.embedding_model,
            top_k=message.top_k,
            retrieved_count=len(sources),
            retrieval_duration_ms=message.retrieval_duration_ms,
            similarity_metric="cosine",
            distance_note=DISTANCE_NOTE,
            document_scope=message.document_scope,  # type: ignore[arg-type]
            document_ids=_ids(message.document_ids),
            chunks=[
                RetrievedChunkResponse(
                    rank=s.rank,
                    label=s.source_label,
                    chunk_id=s.chunk_id,
                    document_id=s.document_id,
                    document_name=s.document_name_snapshot,
                    page_number=s.page_number,
                    cosine_distance=s.cosine_distance,
                    content=s.excerpt_snapshot,
                    embedding_model=message.embedding_model,
                    cited=s.cited,
                    match_type=s.match_type,
                )
                for s in sources
            ],
        )
