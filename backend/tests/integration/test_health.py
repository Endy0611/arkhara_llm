"""FR-1, FR-6, FR-7, FR-14 (spec E1, E9, E10)."""

import re
from collections.abc import Callable

from fastapi import FastAPI
from fastapi.testclient import TestClient
from structlog.testing import capture_logs

UUID4 = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$")


def test_health_ok(client: TestClient) -> None:
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok", "app_name": "អក្ខរា", "version": "0.1.0"}
    assert UUID4.match(r.headers["x-request-id"])


def test_request_id_echoes_safe_value(client: TestClient) -> None:
    r = client.get("/health", headers={"X-Request-ID": "abc-123"})
    assert r.headers["x-request-id"] == "abc-123"


def test_request_id_rejects_unsafe_value(client: TestClient) -> None:
    r = client.get("/health", headers={"X-Request-ID": "../../etc"})
    assert r.headers["x-request-id"] != "../../etc"
    assert UUID4.match(r.headers["x-request-id"])


def test_unknown_route_returns_not_found_envelope(client: TestClient) -> None:
    r = client.get("/api/v1/nope")
    assert r.status_code == 404
    assert r.json() == {"error": {"code": "NOT_FOUND", "message": "Resource not found.", "details": None}}
    assert "x-request-id" in r.headers


def _app_with_boom(app_factory: Callable[..., FastAPI]) -> FastAPI:
    app = app_factory()

    async def boom() -> None:
        raise RuntimeError("secret /path")

    app.add_api_route("/boom", boom)
    return app


def test_unhandled_error_returns_generic_500(app_factory: Callable[..., FastAPI]) -> None:
    with TestClient(_app_with_boom(app_factory), raise_server_exceptions=False) as c:
        r = c.get("/boom")
    assert r.status_code == 500
    assert r.json() == {
        "error": {"code": "INTERNAL_ERROR", "message": "An unexpected error occurred.", "details": None}
    }
    assert "secret" not in r.text and "/path" not in r.text
    assert "x-request-id" in r.headers


def test_unhandled_error_logged_with_request_id(app_factory: Callable[..., FastAPI]) -> None:
    with TestClient(_app_with_boom(app_factory), raise_server_exceptions=False) as c:
        with capture_logs() as logs:
            c.get("/boom", headers={"X-Request-ID": "req-500"})
    errors = [e for e in logs if e.get("error_code") == "INTERNAL_ERROR"]
    assert errors and errors[0]["request_id"] == "req-500"


def test_request_log_fields_only(client: TestClient) -> None:
    with capture_logs() as logs:
        client.get("/health?secret=1")
    access = [e for e in logs if e.get("event") == "http_request"]
    assert len(access) == 1
    keys = set(access[0]) - {"event", "log_level", "level", "timestamp"}
    assert keys == {"request_id", "method", "path", "status_code", "duration_ms"}
    assert access[0]["path"] == "/health"


def test_docs_disabled_in_production(app_factory: Callable[..., FastAPI]) -> None:
    with TestClient(
        app_factory(app_env="production", internal_api_token="test-token"), raise_server_exceptions=False
    ) as c:
        headers = {"X-Internal-Token": "test-token"}
        assert c.get("/docs", headers=headers).status_code == 404
        assert c.get("/openapi.json", headers=headers).status_code == 404


def test_docs_enabled_in_development(app_factory: Callable[..., FastAPI]) -> None:
    with TestClient(app_factory(app_env="development"), raise_server_exceptions=False) as c:
        assert c.get("/openapi.json").status_code == 200


def test_cors_allows_configured_origin_only(client: TestClient) -> None:
    preflight = {"Access-Control-Request-Method": "GET"}
    ok = client.options("/health", headers={"Origin": "http://localhost:3000", **preflight})
    assert ok.headers.get("access-control-allow-origin") == "http://localhost:3000"
    assert "access-control-allow-credentials" not in ok.headers
    bad = client.options("/health", headers={"Origin": "http://evil.test", **preflight})
    assert "access-control-allow-origin" not in bad.headers
