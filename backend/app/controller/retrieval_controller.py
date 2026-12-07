from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends

from app.config.dependencies import CallerDep, get_conversation_service
from app.model.dto.response.retrieval_response import RetrievalResponse
from app.service.conversation_service import ConversationService

router = APIRouter(tags=["retrieval"])


@router.get("/messages/{message_id}/retrieval", response_model=RetrievalResponse)
async def retrieval(
    message_id: UUID, service: Annotated[ConversationService, Depends(get_conversation_service)], caller: CallerDep
) -> RetrievalResponse:
    return await service.retrieval(caller, str(message_id))
