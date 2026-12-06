"""RAG Studio admin API. Protected by the reverse proxy in production (docs/rag-studio.md section 2)."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response, status
from fastapi.responses import StreamingResponse

from app.config.dependencies import get_bot_chat_service, get_bot_key_service, get_bot_service
from app.config.limits import PAGE_SIZE_MAX
from app.controller.chat_controller import SSE_DOC, SSE_HEADERS
from app.model.dto.request.bot_request import (
    CreateBotRequest,
    PlaygroundRequest,
    SetBotDocumentsRequest,
    SetBotOriginsRequest,
    SetBotStatusRequest,
    UpdateBotRequest,
)
from app.model.dto.response.bot_response import (
    BotConversationListResponse,
    BotListResponse,
    BotResponse,
    BotStatsResponse,
    CreatedKeyResponse,
    EmbedResponse,
)
from app.model.dto.response.conversation_response import MessageListResponse
from app.service.bot_chat_service import BotChatService
from app.service.bot_key_service import BotKeyService
from app.service.bot_service import STATS_MAX_DAYS, BotService

router = APIRouter(prefix="/bots", tags=["bots"])

BotsDep = Annotated[BotService, Depends(get_bot_service)]
KeysDep = Annotated[BotKeyService, Depends(get_bot_key_service)]
BotChatDep = Annotated[BotChatService, Depends(get_bot_chat_service)]


@router.get("", response_model=BotListResponse)
async def list_bots(service: BotsDep) -> BotListResponse:
    return await service.list_bots()


@router.post("", response_model=BotResponse, status_code=status.HTTP_201_CREATED)
async def create_bot(body: CreateBotRequest, service: BotsDep) -> BotResponse:
    return await service.create(body)


@router.get("/{bot_id}", response_model=BotResponse)
async def get_bot(bot_id: UUID, service: BotsDep) -> BotResponse:
    return await service.get(str(bot_id))


@router.put("/{bot_id}", response_model=BotResponse)
async def update_bot(bot_id: UUID, body: UpdateBotRequest, service: BotsDep) -> BotResponse:
    return await service.update(str(bot_id), body)


@router.put("/{bot_id}/documents", response_model=BotResponse)
async def set_documents(bot_id: UUID, body: SetBotDocumentsRequest, service: BotsDep) -> BotResponse:
    return await service.set_documents(str(bot_id), body)


@router.put("/{bot_id}/origins", response_model=BotResponse)
async def set_origins(bot_id: UUID, body: SetBotOriginsRequest, service: BotsDep) -> BotResponse:
    return await service.set_origins(str(bot_id), body)


@router.post("/{bot_id}/status", response_model=BotResponse)
async def set_status(bot_id: UUID, body: SetBotStatusRequest, service: BotsDep) -> BotResponse:
    return await service.set_status(str(bot_id), body)


@router.post("/{bot_id}/keys", response_model=CreatedKeyResponse, status_code=status.HTTP_201_CREATED)
async def create_key(bot_id: UUID, service: KeysDep) -> CreatedKeyResponse:
    return await service.create(str(bot_id))


@router.delete("/{bot_id}/keys/{key_id}", status_code=status.HTTP_204_NO_CONTENT)
async def revoke_key(bot_id: UUID, key_id: UUID, service: KeysDep) -> Response:
    await service.revoke(str(bot_id), str(key_id))
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("/{bot_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_bot(bot_id: UUID, service: BotsDep) -> Response:
    await service.delete(str(bot_id))
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{bot_id}/embed", response_model=EmbedResponse)
async def embed(bot_id: UUID, service: BotsDep) -> EmbedResponse:
    return await service.embed(str(bot_id))


@router.get("/{bot_id}/stats", response_model=BotStatsResponse)
async def stats(
    bot_id: UUID, service: BotsDep, days: Annotated[int, Query(ge=1, le=STATS_MAX_DAYS)] = 7
) -> BotStatsResponse:
    return await service.stats(str(bot_id), days)


@router.get("/{bot_id}/conversations", response_model=BotConversationListResponse)
async def conversations(
    bot_id: UUID,
    service: BotsDep,
    page: Annotated[int, Query(ge=1)] = 1,
    size: Annotated[int, Query(ge=1, le=PAGE_SIZE_MAX)] = 20,
) -> BotConversationListResponse:
    return await service.conversations(str(bot_id), page, size)


@router.get("/{bot_id}/conversations/{conversation_id}/messages", response_model=MessageListResponse)
async def conversation_messages(bot_id: UUID, conversation_id: UUID, service: BotsDep) -> MessageListResponse:
    return await service.conversation_messages(str(bot_id), str(conversation_id))


@router.post("/{bot_id}/playground/messages", responses=SSE_DOC, response_class=StreamingResponse)
async def playground(bot_id: UUID, body: PlaygroundRequest, service: BotChatDep) -> StreamingResponse:
    frames = await service.start_playground(str(bot_id), body)
    return StreamingResponse(frames, media_type="text/event-stream", headers=SSE_HEADERS)
