"""Pure ASGI middleware: request ID, one access log line, last-resort 500 envelope (FR-6, FR-7)."""

import hmac
import json
import re
import time
import uuid
from collections.abc import Awaitable, Callable

from starlette.datastructures import MutableHeaders
from starlette.middleware.cors import CORSMiddleware
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.config.logging import get_logger
from app.security.origins import normalize_origin

logger = get_logger("http")
_SAFE_REQUEST_ID = re.compile(r"^[A-Za-z0-9-]{1,64}$")
_INTERNAL_BODY = json.dumps(
    {"error": {"code": "INTERNAL_ERROR", "message": "An unexpected error occurred.", "details": None}}
).encode()


_UNSAFE_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})
PUBLIC_PREFIX = "/public/"
_PUBLIC_BOT_PATH = re.compile(r"^/public/v1/bots/([^/]+)(?:/|$)")
PUBLIC_ALLOWED_HEADERS = "Content-Type, X-Bot-Key"
PUBLIC_ALLOWED_METHODS = "GET, POST, OPTIONS"
PUBLIC_EXPOSED_HEADERS = "X-Request-ID, Retry-After"
PREFLIGHT_MAX_AGE = "600"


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
        # /public/ does its own per-bot Origin check (public router); the body cap below still applies.
        is_public = scope["path"].startswith(PUBLIC_PREFIX)
        if scope["method"] in _UNSAFE_METHODS and origin and not is_public and origin not in self.allowed_origins:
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


def _host_of(scope: Scope) -> str:
    """Request Host, lower case, without port."""
    raw = dict(scope.get("headers") or []).get(b"host", b"").decode("latin-1").strip().lower()
    if raw.startswith("["):
        return raw[: raw.find("]") + 1] if "]" in raw else raw
    return raw.split(":", 1)[0]


class PublicHostGate:
    """When the request Host is PUBLIC_HOST, serve only /public/* and /health. Everything else is a 404 with the
    normal envelope, so the admin API cannot be reached through the public name even if the proxy is misconfigured."""

    def __init__(self, app: ASGIApp, public_host: str | None) -> None:
        self.app = app
        self.public_host = public_host.lower() if public_host else None

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if (
            scope["type"] == "http"
            and self.public_host is not None
            and _host_of(scope) == self.public_host
            and not (scope["path"].startswith(PUBLIC_PREFIX) or scope["path"] == "/health")
        ):
            await _send_json(send, 404, _error("NOT_FOUND", "Resource not found."))
            return
        await self.app(scope, receive, send)


INTERNAL_TOKEN_HEADER = b"x-internal-token"
_TOKEN_EXEMPT_PATHS = frozenset({"/health"})


class InternalTokenMiddleware:
    """Shared secret between the Next.js server and this API (decision D-31).

    When a token is configured, every request must carry it in `X-Internal-Token`, except `/public/*` (visitors of
    customer sites, protected by bot keys) and `/health` (container health checks). The compare is constant time.
    An empty token disables the check, which the settings only allow outside production. It is never logged.
    """

    def __init__(self, app: ASGIApp, token: str) -> None:
        self.app = app
        self.token = token.encode("utf-8")

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or not self.token:
            await self.app(scope, receive, send)
            return
        path = scope["path"]
        if path.startswith(PUBLIC_PREFIX) or path in _TOKEN_EXEMPT_PATHS:
            await self.app(scope, receive, send)
            return
        supplied = dict(scope.get("headers") or []).get(INTERNAL_TOKEN_HEADER, b"")
        if not hmac.compare_digest(supplied, self.token):
            await _send_json(send, 401, _error("UNAUTHORIZED", "A valid internal token is required."))
            return
        await self.app(scope, receive, send)


class ScopedCORSMiddleware(CORSMiddleware):
    """The global CORS list (the Studio) never applies to /public/, which has per-bot CORS."""

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and scope["path"].startswith(PUBLIC_PREFIX):
            await self.app(scope, receive, send)
            return
        await super().__call__(scope, receive, send)


class PublicCorsMiddleware:
    """Per-bot CORS for /public/v1/bots/{id}/...: the request Origin is echoed only when it is in that bot's list.

    A preflight is answered here. Other requests get the headers added to whatever the route answers, so a
    wrong-key or rate-limit error is readable by the widget from an allowed website (and by nobody else).
    `origins_for` returns the bot's allowed origins, or None when the bot does not exist.
    """

    def __init__(self, app: ASGIApp, origins_for: Callable[[Scope, str], Awaitable[list[str] | None]]) -> None:
        self.app = app
        self.origins_for = origins_for

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        match = _PUBLIC_BOT_PATH.match(scope["path"]) if scope["type"] == "http" else None
        if match is None:
            await self.app(scope, receive, send)
            return
        raw_origin = dict(scope.get("headers") or []).get(b"origin", b"").decode("latin-1")
        origin = normalize_origin(raw_origin) if raw_origin else None
        allowed: str | None = None
        if origin is not None:
            try:
                origins = await self.origins_for(scope, match.group(1))
            except Exception:
                logger.exception("public_cors_lookup_failed", error_code="STORAGE_ERROR")
                origins = None
            if origins and origin in origins:
                allowed = origin
        if scope["method"] == "OPTIONS":
            if allowed is None:
                await _send_json(send, 403, _error("FORBIDDEN_ORIGIN", "Requests from this origin are not allowed."))
                return
            headers = [
                (b"access-control-allow-origin", allowed.encode("latin-1")),
                (b"access-control-allow-methods", PUBLIC_ALLOWED_METHODS.encode()),
                (b"access-control-allow-headers", PUBLIC_ALLOWED_HEADERS.encode()),
                (b"access-control-max-age", PREFLIGHT_MAX_AGE.encode()),
                (b"vary", b"Origin"),
            ]
            await send({"type": "http.response.start", "status": 204, "headers": headers})
            await send({"type": "http.response.body", "body": b""})
            return
        if allowed is None:
            await self.app(scope, receive, send)
            return

        async def cors_send(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                headers["Access-Control-Allow-Origin"] = allowed
                headers["Access-Control-Expose-Headers"] = PUBLIC_EXPOSED_HEADERS
                headers.append("Vary", "Origin")
            await send(message)

        await self.app(scope, receive, cors_send)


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
