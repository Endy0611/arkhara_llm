from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse

from app.config.dependencies import CallerDep, get_chat_service
from app.model.dto.request.conversation_request import AskQuestionRequest
from app.model.dto.response.conversation_response import CancelResponse
from app.service.chat_service import ChatService

router = APIRouter(tags=["chat"])

ChatDep = Annotated[ChatService, Depends(get_chat_service)]
SSE_HEADERS = {"Cache-Control": "no-cache", "X-Accel-Buffering": "no", "Connection": "keep-alive"}
SSE_DOC = {
    200: {
        "content": {"text/event-stream": {}},
        "description": "SSE: metadata, token, sources, done | error | cancelled",
    }
}


@router.post("/conversations/{conversation_id}/messages", responses=SSE_DOC, response_class=StreamingResponse)
async def ask(
    conversation_id: UUID, body: AskQuestionRequest, service: ChatDep, caller: CallerDep
) -> StreamingResponse:
    prepared = await service.prepare_question(caller, str(conversation_id), body)
    return StreamingResponse(service.stream(prepared), media_type="text/event-stream", headers=SSE_HEADERS)


@router.post("/messages/{message_id}/regenerate", responses=SSE_DOC, response_class=StreamingResponse)
async def regenerate(message_id: UUID, service: ChatDep, caller: CallerDep) -> StreamingResponse:
    prepared = await service.prepare_regenerate(caller, str(message_id))
    return StreamingResponse(service.stream(prepared), media_type="text/event-stream", headers=SSE_HEADERS)


@router.post("/messages/{message_id}/cancel", response_model=CancelResponse)
async def cancel(message_id: UUID, service: ChatDep, caller: CallerDep) -> CancelResponse:
    return CancelResponse(message_id=str(message_id), cancelled=await service.cancel(caller, str(message_id)))
