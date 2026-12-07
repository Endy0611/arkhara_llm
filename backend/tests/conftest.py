"""Shared fixtures. Every test uses temp storage (RL-40) and a fake Ollama (RL-41)."""

import hashlib
import json
import math
import re
from collections.abc import AsyncIterator, Callable, Iterator, Sequence
from pathlib import Path
from typing import Any

import pymupdf
import pytest
from alembic.config import Config
from fastapi import FastAPI
from fastapi.testclient import TestClient

from alembic import command
from app.config.dependencies import get_ollama_service
from app.config.settings import BACKEND_DIR, Settings
from app.exception.errors import OllamaUnavailableError
from app.main import create_app
from app.service.ollama_service import ChatTurn, InstalledModel, ToolCallRequest

EMBED_DIM = 64

# Every request is made by a signed-in user (decision D-32). One default user, the admin, unless a test says otherwise.
USER_A = "user-a"
USER_B = "user-b"
DEFAULT_IDENTITY = {"X-User-Id": USER_A, "X-User-Role": "admin"}
USER_B_HEADERS = {"X-User-Id": USER_B, "X-User-Role": "user"}


def fake_embedding(text: str) -> list[float]:
    """Deterministic bag-of-words vector so semantically overlapping texts are close."""
    vector = [0.0] * EMBED_DIM
    for word in re.findall(r"[a-z]+", text.lower()):
        vector[int(hashlib.md5(word.encode(), usedforsecurity=False).hexdigest(), 16) % EMBED_DIM] += 1.0
    if not any(vector):
        vector[0] = 1.0
    norm = math.sqrt(sum(v * v for v in vector))
    return [v / norm for v in vector]


class FakeOllama:
    """Stands in for OllamaService. Never touches the network."""

    def __init__(self) -> None:
        self.installed: list[str] = ["qwen3:8b", "embeddinggemma:latest"]
        self.down = False
        self.embed_down = False
        self.chat_error: Exception | None = None
        self.calls = 0
        self.embed_calls: list[list[str]] = []
        self.chat_calls: list[Sequence[ChatTurn]] = []
        self.tokens: list[str] = ["Dependency injection ", "supplies objects ", "from outside [SOURCE 1]."]
        self.on_first_token: Callable[[], None] | None = None
        # Tool calling: off unless a test opts in. Each script entry is one model round:
        # a list of tokens (str) and/or ToolCallRequest objects.
        self.tool_capable = False
        self.tool_script: list[list[str | ToolCallRequest]] = []
        self.tools_offered: list[list[str]] = []

    async def supports_tools(self, model: str) -> bool:
        return self.tool_capable

    async def list_models(self, timeout: float | None = None) -> list[InstalledModel]:
        self.calls += 1
        if self.down:
            raise OllamaUnavailableError()
        return [
            InstalledModel(name=n, size_bytes=1024, modified_at=None, family=None, parameter_size=None)
            for n in self.installed
        ]

    async def embed(self, model: str, inputs: Sequence[str]) -> list[list[float]]:
        if self.down or self.embed_down:
            raise OllamaUnavailableError()
        self.embed_calls.append(list(inputs))
        return [fake_embedding(t) for t in inputs]

    async def chat_stream(
        self,
        model: str,
        messages: Sequence[ChatTurn],
        temperature: float,
        context_window: int,
        tools: Sequence[dict[str, Any]] | None = None,
    ) -> AsyncIterator[str | ToolCallRequest]:
        self.chat_calls.append(list(messages))
        self.tools_offered.append([t["function"]["name"] for t in tools or []])
        if self.down:
            raise OllamaUnavailableError()
        if self.tool_script:
            for item in self.tool_script.pop(0):
                yield item
            return
        for index, token in enumerate(self.tokens):
            if self.chat_error is not None and index == 1:
                raise self.chat_error
            yield token
            if index == 0 and self.on_first_token is not None:
                self.on_first_token()


def make_pdf(pages: Sequence[str]) -> bytes:
    """A real text PDF. Paragraphs are separated by blank lines."""
    doc = pymupdf.open()
    for text in pages:
        page = doc.new_page()
        page.insert_textbox(pymupdf.Rect(50, 50, 550, 800), text, fontsize=10)
    data = doc.tobytes()
    doc.close()
    return data


def make_scanned_pdf() -> bytes:
    doc = pymupdf.open()
    page = doc.new_page()
    pix = pymupdf.Pixmap(pymupdf.csRGB, pymupdf.IRect(0, 0, 40, 40), False)
    pix.clear_with(200)
    page.insert_image(pymupdf.Rect(50, 50, 250, 250), pixmap=pix)
    data = doc.tobytes()
    doc.close()
    return data


def parse_sse(body: str) -> list[tuple[str, dict[str, Any]]]:
    events: list[tuple[str, dict[str, Any]]] = []
    for frame in body.strip().split("\n\n"):
        lines = dict(line.split(": ", 1) for line in frame.splitlines() if ": " in line)
        events.append((lines["event"], json.loads(lines["data"])))
    return events


@pytest.fixture
def make_settings(tmp_path: Path) -> Callable[..., Settings]:
    def _make(**overrides: object) -> Settings:
        values: dict[str, object] = {
            "app_env": "test",
            "database_url": f"sqlite+aiosqlite:///{(tmp_path / 'sqlite' / 'test.db').as_posix()}",
            "chroma_persist_dir": str(tmp_path / "chroma"),
            "upload_dir": str(tmp_path / "uploads"),
            "ollama_base_url": "http://ollama.test:11434",
            "ollama_chat_model": "qwen3:8b",
            "ollama_embedding_model": "embeddinggemma",
            "cors_origins": "http://localhost:3000",
            "allowed_hosts": "localhost,127.0.0.1,testserver",
        }
        values.update(overrides)
        return Settings(_env_file=None, **values)  # type: ignore[arg-type]

    return _make


def run_migrations(settings: Settings) -> None:
    settings.sqlite_path.parent.mkdir(parents=True, exist_ok=True)
    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    cfg.set_main_option("sqlalchemy.url", settings.resolved_database_url)
    command.upgrade(cfg, "head")


@pytest.fixture(autouse=True)
def default_identity(monkeypatch: pytest.MonkeyPatch) -> None:
    """Every TestClient sends DEFAULT_IDENTITY unless the test passes its own headers (per client or per request).

    A test that needs a request without identity removes the headers from `client.headers`.
    """
    original = TestClient.__init__

    def init(self: TestClient, *args: Any, headers: dict[str, str] | None = None, **kwargs: Any) -> None:
        original(self, *args, headers={**DEFAULT_IDENTITY, **(headers or {})}, **kwargs)

    monkeypatch.setattr(TestClient, "__init__", init)


@pytest.fixture
def fake_ollama() -> FakeOllama:
    return FakeOllama()


@pytest.fixture
def app_factory(make_settings: Callable[..., Settings], fake_ollama: FakeOllama) -> Callable[..., FastAPI]:
    def _factory(migrate_db: bool = True, **overrides: object) -> FastAPI:
        settings = make_settings(**overrides)
        if migrate_db:
            run_migrations(settings)
        app = create_app(settings)
        app.dependency_overrides[get_ollama_service] = lambda: fake_ollama
        return app

    return _factory


@pytest.fixture
def client(app_factory: Callable[..., FastAPI]) -> Iterator[TestClient]:
    with TestClient(app_factory(), raise_server_exceptions=False) as c:
        yield c
