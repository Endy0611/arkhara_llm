"""Central exception handlers (FR-6). Unhandled exceptions are handled in RequestContextMiddleware."""

from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.config.logging import get_logger
from app.exception.errors import AppError

logger = get_logger(__name__)

# Routes whose body validation errors are configuration errors rather than generic validation errors.
INVALID_CONFIGURATION_SUFFIXES = ("/system/settings",)


def error_body(code: str, message: str, details: Any = None) -> dict[str, Any]:
    return {"error": {"code": code, "message": message, "details": details}}


def _field_errors(exc: RequestValidationError) -> list[dict[str, str]]:
    fields: list[dict[str, str]] = []
    for err in exc.errors():
        loc = [str(p) for p in err.get("loc", ()) if p not in ("body", "query", "path", "form")]
        message = str(err.get("msg", "Invalid value."))
        if message.startswith("Value error, "):
            message = message.removeprefix("Value error, ")
        fields.append({"field": ".".join(loc) or "body", "message": message})
    return fields


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def _app_error(request: Request, exc: AppError) -> JSONResponse:
        logger.warning(
            "app_error",
            error_code=exc.code,
            status_code=exc.status_code,
            request_id=getattr(request.state, "request_id", None),
        )
        return JSONResponse(
            error_body(exc.code, exc.message, exc.details), status_code=exc.status_code, headers=exc.headers
        )

    @app.exception_handler(RequestValidationError)
    async def _validation(request: Request, exc: RequestValidationError) -> JSONResponse:
        if request.url.path.rstrip("/").endswith(INVALID_CONFIGURATION_SUFFIXES):
            code, message = "INVALID_CONFIGURATION", "One or more settings are invalid."
        else:
            code, message = "VALIDATION_ERROR", "The request is invalid."
        return JSONResponse(error_body(code, message, _field_errors(exc)), status_code=422)

    @app.exception_handler(StarletteHTTPException)
    async def _http(request: Request, exc: StarletteHTTPException) -> JSONResponse:
        if exc.status_code == 404:
            return JSONResponse(error_body("NOT_FOUND", "Resource not found."), status_code=404)
        if exc.status_code == 405:
            return JSONResponse(error_body("METHOD_NOT_ALLOWED", "Method not allowed."), status_code=405)
        return JSONResponse(
            error_body("HTTP_ERROR", "The request could not be completed."), status_code=exc.status_code
        )
