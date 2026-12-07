from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response, status

from app.config.dependencies import CallerDep, get_conversation_service
from app.config.limits import PAGE_SIZE_MAX
from app.model.dto.request.conversation_request import CreateConversationRequest, RenameConversationRequest
from app.model.dto.response.conversation_response import (
    ConversationListResponse,
    ConversationResponse,
    MessageListResponse,
)
from app.service.conversation_service import ConversationService

router = APIRouter(prefix="/conversations", tags=["conversations"])

ConversationsDep = Annotated[ConversationService, Depends(get_conversation_service)]


@router.post("", response_model=ConversationResponse, status_code=status.HTTP_201_CREATED)
async def create(body: CreateConversationRequest, service: ConversationsDep, caller: CallerDep) -> ConversationResponse:
    return await service.create(caller, body)


@router.get("", response_model=ConversationListResponse)
async def list_conversations(
    service: ConversationsDep,
    caller: CallerDep,
    page: Annotated[int, Query(ge=1)] = 1,
    size: Annotated[int, Query(ge=1, le=PAGE_SIZE_MAX)] = 20,
) -> ConversationListResponse:
    return await service.list(caller, page, size)


@router.get("/{conversation_id}", response_model=ConversationResponse)
async def get_conversation(conversation_id: UUID, service: ConversationsDep, caller: CallerDep) -> ConversationResponse:
    return await service.get(caller, str(conversation_id))


@router.patch("/{conversation_id}", response_model=ConversationResponse)
async def rename(
    conversation_id: UUID, body: RenameConversationRequest, service: ConversationsDep, caller: CallerDep
) -> ConversationResponse:
    return await service.rename(caller, str(conversation_id), body)


@router.delete("/{conversation_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete(conversation_id: UUID, service: ConversationsDep, caller: CallerDep) -> Response:
    await service.delete(caller, str(conversation_id))
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{conversation_id}/export", response_class=Response, responses={200: {"content": {"text/markdown": {}}}})
async def export(conversation_id: UUID, service: ConversationsDep, caller: CallerDep) -> Response:
    exported = await service.export(caller, str(conversation_id))
    return Response(
        content=exported.markdown.encode("utf-8"),
        media_type="text/markdown; charset=utf-8",
        headers={"Content-Disposition": exported.content_disposition},
    )


@router.get("/{conversation_id}/messages", response_model=MessageListResponse)
async def messages(conversation_id: UUID, service: ConversationsDep, caller: CallerDep) -> MessageListResponse:
    return await service.messages(caller, str(conversation_id))
