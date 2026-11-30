"""Pure ASGI middleware: request ID, one access log line, last-resort 500 envelope (FR-6, FR-7)."""

import json
import re
import time
import uuid

from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.config.logging import get_logger

logger = get_logger("http")
_SAFE_REQUEST_ID = re.compile(r"^[A-Za-z0-9-]{1,64}$")
_INTERNAL_BODY = json.dumps(
    {"error": {"code": "INTERNAL_ERROR", "message": "An unexpected error occurred.", "details": None}}
).encode()


_UNSAFE_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})


def _error(code: str, message: str) -> bytes:
    return json.dumps({"error": {"code": code, "message": message, "details": None}}).encode()


class _BodyTooLarge(Exception):
    pass


async def _send_json(send: Send, status: int, body: bytes) -> None:
    await send({"type": "http.response.start", "status": status, "headers": [(b"content-type", b"application/json")]})
    await send({"type": "http.response.body", "body": body})


class RequestGuardMiddleware:
    """Local-only hardening (no auth by design):

    - Cross-site state-changing requests are rejected. A browser sends `Origin`; if it is not an allowed
      origin the request is refused (blocks CSRF-style "simple" uploads from other websites). Server-side
      callers such as the Next.js server send no Origin and are allowed.
    - Request bodies are capped while streaming, so chunked or unlabelled bodies cannot fill the disk.
    """

    def __init__(self, app: ASGIApp, allowed_origins: list[str], max_body_bytes: int) -> None:
        self.app = app
        self.allowed_origins = frozenset(allowed_origins)
        self.max_body_bytes = max_body_bytes

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        headers = dict(scope.get("headers") or [])
        origin = headers.get(b"origin", b"").decode("latin-1")
        if scope["method"] in _UNSAFE_METHODS and origin and origin not in self.allowed_origins:
            await _send_json(send, 403, _error("FORBIDDEN_ORIGIN", "Requests from this origin are not allowed."))
            return
        declared = headers.get(b"content-length", b"").decode("latin-1")
        too_large = _error("FILE_TOO_LARGE", "The request body is larger than the allowed upload size.")
        if declared.isdigit() and int(declared) > self.max_body_bytes:
            await _send_json(send, 413, too_large)
            return

        received = 0
        started = False
        overflow = False

        async def limited_receive() -> Message:
            nonlocal received, overflow
            message = await receive()
            if message["type"] == "http.request":
                received += len(message.get("body", b""))
                if received > self.max_body_bytes:
                    overflow = True
                    raise _BodyTooLarge
            return message

        async def tracking_send(message: Message) -> None:
            nonlocal started
            if overflow:
                # The body parser may translate the abort into a generic error; report it as 413.
                if message["type"] == "http.response.start" and not started:
                    started = True
                    await _send_json(send, 413, too_large)
                return
            if message["type"] == "http.response.start":
                started = True
            await send(message)

        try:
            await self.app(scope, limited_receive, tracking_send)
        except _BodyTooLarge:
            if not started:
                await _send_json(send, 413, too_large)


class RequestContextMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        incoming = dict(scope.get("headers") or []).get(b"x-request-id", b"").decode("latin-1")
        request_id = incoming if _SAFE_REQUEST_ID.match(incoming) else str(uuid.uuid4())
        scope.setdefault("state", {})["request_id"] = request_id
        started = time.perf_counter()
        status_code = 500
        response_started = False

        async def send_wrapper(message: Message) -> None:
            nonlocal status_code, response_started
            if message["type"] == "http.response.start":
                response_started = True
                status_code = message["status"]
                headers = [(k, v) for k, v in message.get("headers", []) if k.lower() != b"x-request-id"]
                headers.append((b"x-request-id", request_id.encode()))
                message["headers"] = headers
            await send(message)

        try:
            await self.app(scope, receive, send_wrapper)
        except Exception:
            logger.exception("unhandled_error", error_code="INTERNAL_ERROR", request_id=request_id)
            if not response_started:
                await send_wrapper(
                    {
                        "type": "http.response.start",
                        "status": 500,
                        "headers": [(b"content-type", b"application/json")],
                    }
                )
                await send({"type": "http.response.body", "body": _INTERNAL_BODY})
            status_code = 500
        finally:
            logger.info(
                "http_request",
                request_id=request_id,
                method=scope["method"],
                path=scope["path"],
                status_code=status_code,
                duration_ms=int((time.perf_counter() - started) * 1000),
            )
