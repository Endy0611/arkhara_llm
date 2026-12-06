"""Public bot API (/public/v1). The only part reachable from the internet; see docs/rag-studio.md section 5.

Auth is the bot id, the Origin header (must be in the bot's list) and the X-Bot-Key header. No cookies.
"""

import ipaddress
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import ValidationError

from app.config.dependencies import get_bot_chat_service
from app.controller.chat_controller import SSE_DOC, SSE_HEADERS
from app.exception.errors import NotFoundError, PayloadTooLargeError, ValidationAppError
from app.model.dto.request.bot_request import PublicChatRequest
from app.model.dto.response.public_response import PublicConfigResponse, PublicHistoryResponse
from app.model.entity import Bot
from app.service.bot_chat_service import BotChatService

router = APIRouter(prefix="/public/v1", tags=["public"])

BotChatDep = Annotated[BotChatService, Depends(get_bot_chat_service)]
STATIC_DIR = Path(__file__).resolve().parents[1] / "static"
WIDGET_FILE = STATIC_DIR / "widget.js"
MAX_BODY_BYTES = 8 * 1024
VISITOR_ID_PATTERN = r"^[A-Za-z0-9_-]{16,64}$"


async def authenticated_bot(bot_id: str, request: Request, service: BotChatDep) -> Bot:
    return await service.authenticate(bot_id, request.headers.get("origin"), request.headers.get("x-bot-key"))


BotDep = Annotated[Bot, Depends(authenticated_bot)]


def client_ip(request: Request) -> str:
    """The first X-Forwarded-For hop only when TRUST_PROXY_HEADERS is on; otherwise the socket peer."""
    if request.app.state.settings.trust_proxy_headers:
        first = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
        try:
            return str(ipaddress.ip_address(first))
        except ValueError:
            pass
    return request.client.host if request.client else "unknown"


async def _read_chat_request(request: Request) -> PublicChatRequest:
    declared = request.headers.get("content-length", "")
    if declared.isdigit() and int(declared) > MAX_BODY_BYTES:
        raise PayloadTooLargeError()
    body = bytearray()
    async for chunk in request.stream():
        body.extend(chunk)
        if len(body) > MAX_BODY_BYTES:
            raise PayloadTooLargeError()
    try:
        return PublicChatRequest.model_validate_json(bytes(body))
    except ValidationError as exc:
        fields = [
            {"field": ".".join(str(p) for p in err["loc"]) or "body", "message": str(err["msg"])}
            for err in exc.errors()
        ]
        raise ValidationAppError("The request is invalid.", fields) from None


@router.get("/widget.js", response_class=FileResponse, responses={200: {"content": {"application/javascript": {}}}})
async def widget() -> FileResponse:
    if not WIDGET_FILE.is_file():
        raise NotFoundError()
    return FileResponse(
        WIDGET_FILE,
        media_type="application/javascript; charset=utf-8",
        headers={"Cache-Control": "public, max-age=300"},
    )


@router.get("/bots/{bot_id}/config", response_model=PublicConfigResponse)
async def config(bot: BotDep, service: BotChatDep) -> PublicConfigResponse:
    return service.public_config(bot)


@router.get("/bots/{bot_id}/history", response_model=PublicHistoryResponse)
async def history(
    bot: BotDep, service: BotChatDep, visitor_id: Annotated[str, Query(pattern=VISITOR_ID_PATTERN)]
) -> PublicHistoryResponse:
    return await service.public_history(bot, visitor_id)


@router.post("/bots/{bot_id}/chat", responses=SSE_DOC, response_class=StreamingResponse)
async def chat(bot: BotDep, request: Request, service: BotChatDep) -> StreamingResponse:
    body = await _read_chat_request(request)
    frames = await service.start_public_chat(bot, body, client_ip(request))
    return StreamingResponse(frames, media_type="text/event-stream", headers=SSE_HEADERS)
