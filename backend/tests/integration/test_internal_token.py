"""Shared secret between the Next.js server and the API (decision D-31)."""

from collections.abc import Callable

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.config.settings import Settings

TOKEN = "unit-test-internal-token-0123456789"
HEADER = "X-Internal-Token"


def test_missing_token_is_refused_with_the_error_envelope(app_factory: Callable[..., FastAPI]) -> None:
    with TestClient(app_factory(internal_api_token=TOKEN)) as c:
        r = c.get("/api/v1/documents")
    assert r.status_code == 401
    assert r.json()["error"]["code"] == "UNAUTHORIZED"
    assert TOKEN not in r.text


def test_wrong_token_is_refused(app_factory: Callable[..., FastAPI]) -> None:
    with TestClient(app_factory(internal_api_token=TOKEN)) as c:
        assert c.get("/api/v1/documents", headers={HEADER: TOKEN + "x"}).status_code == 401
        assert c.get("/api/v1/documents", headers={HEADER: TOKEN[:-1]}).status_code == 401
        assert c.get("/api/v1/documents", headers={HEADER: ""}).status_code == 401


def test_correct_token_is_accepted_on_reads_and_writes(app_factory: Callable[..., FastAPI]) -> None:
    with TestClient(app_factory(internal_api_token=TOKEN)) as c:
        headers = {HEADER: TOKEN}
        assert c.get("/api/v1/documents", headers=headers).status_code == 200
        assert c.post("/api/v1/conversations", json={}, headers=headers).status_code == 201


def test_health_is_exempt(app_factory: Callable[..., FastAPI]) -> None:
    with TestClient(app_factory(internal_api_token=TOKEN)) as c:
        assert c.get("/health").status_code == 200


def test_public_paths_are_exempt_from_the_token(app_factory: Callable[..., FastAPI]) -> None:
    with TestClient(app_factory(internal_api_token=TOKEN)) as c:
        # The route answers (a missing bot is 4xx from the public router, never the token middleware's 401 envelope).
        widget = c.get("/public/v1/widget.js")
        assert widget.status_code == 200
        unknown = c.get("/public/v1/bots/00000000-0000-0000-0000-000000000000/config")
        assert unknown.json().get("error", {}).get("message") != "A valid internal token is required."


def test_other_paths_stay_protected(app_factory: Callable[..., FastAPI]) -> None:
    with TestClient(app_factory(internal_api_token=TOKEN)) as c:
        assert c.get("/health/extra").status_code == 401
        assert c.get("/publicity").status_code == 401  # "/public" prefix needs the trailing slash
        assert c.get("/api/v1/system/status").status_code == 401


def test_no_token_configured_means_no_check_in_development(client: TestClient) -> None:
    assert client.get("/api/v1/documents").status_code == 200


def test_production_refuses_to_start_without_a_token() -> None:
    with pytest.raises(ValidationError, match="INTERNAL_API_TOKEN"):
        Settings(_env_file=None, app_env="production")  # type: ignore[call-arg]
    with pytest.raises(ValidationError, match="INTERNAL_API_TOKEN"):
        Settings(_env_file=None, app_env="production", internal_api_token="   ")  # type: ignore[call-arg]
    assert Settings(_env_file=None, app_env="production", internal_api_token=TOKEN).is_production  # type: ignore[call-arg]


def test_token_is_not_in_the_settings_repr() -> None:
    settings = Settings(_env_file=None, internal_api_token=TOKEN)  # type: ignore[call-arg]
    assert TOKEN not in repr(settings)
