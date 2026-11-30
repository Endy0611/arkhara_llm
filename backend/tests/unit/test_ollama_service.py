"""FR-12 Ollama adapter (spec E2). The SDK client is replaced by a fake; no network."""

import asyncio
from datetime import UTC, datetime

import httpx
import pytest
from ollama import ListResponse, ResponseError
from ollama._types import ModelDetails

from app.exception.errors import OllamaUnavailableError
from app.service.ollama_service import OllamaService, model_matches


class FakeClient:
    def __init__(self, result: object = None, error: BaseException | None = None, delay: float = 0.0) -> None:
        self.result = result
        self.error = error
        self.delay = delay

    async def list(self) -> object:
        if self.delay:
            await asyncio.sleep(self.delay)
        if self.error:
            raise self.error
        return self.result


def make_service(client: FakeClient, status_timeout: float = 3.0) -> OllamaService:
    return OllamaService(
        base_url="http://ollama.test:11434",
        timeout_seconds=5.0,
        status_timeout_seconds=status_timeout,
        client=client,
    )


@pytest.mark.parametrize(
    ("configured", "installed", "expected"),
    [
        ("embeddinggemma", ["embeddinggemma:latest"], True),
        ("embeddinggemma", ["embeddinggemma"], True),
        ("embeddinggemma:latest", ["embeddinggemma:latest"], True),
        ("qwen3:8b", ["qwen3:8b"], True),
        ("qwen3:8b", ["qwen3:4b", "qwen3:latest"], False),
        ("qwen3", ["qwen3:8b"], False),
        ("Qwen3:8b", ["qwen3:8b"], False),
    ],
)
def test_model_match(configured: str, installed: list[str], expected: bool) -> None:
    assert model_matches(configured, installed) is expected


async def test_list_models_maps_response() -> None:
    when = datetime(2026, 11, 1, tzinfo=UTC)
    response = ListResponse(
        models=[
            ListResponse.Model(
                model="qwen3:8b",
                size=5_200_000_000,
                modified_at=when,
                details=ModelDetails(family="qwen3", parameter_size="8.2B"),
            )
        ]
    )
    models = await make_service(FakeClient(result=response)).list_models()
    assert len(models) == 1
    m = models[0]
    assert (m.name, m.size_bytes, m.modified_at, m.family, m.parameter_size) == (
        "qwen3:8b",
        5_200_000_000,
        when,
        "qwen3",
        "8.2B",
    )


@pytest.mark.parametrize(
    "error",
    [ConnectionError("refused"), httpx.ConnectError("refused"), httpx.ReadTimeout("slow"), ResponseError("boom", 500)],
)
async def test_connection_error_maps_to_unavailable(error: BaseException) -> None:
    with pytest.raises(OllamaUnavailableError):
        await make_service(FakeClient(error=error)).list_models()


async def test_status_ollama_timeout_marks_down() -> None:
    service = make_service(FakeClient(result=ListResponse(models=[]), delay=1.0), status_timeout=0.05)
    with pytest.raises(OllamaUnavailableError):
        await service.list_models(timeout=service.status_timeout_seconds)


def test_adapter_has_no_pull() -> None:
    assert not [name for name in dir(OllamaService) if "pull" in name.lower()]
