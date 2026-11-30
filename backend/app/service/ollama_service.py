"""The only module that imports the Ollama SDK (RL-23). Never pulls models (RL-11)."""

import asyncio
import json
import re
from collections.abc import AsyncIterator, Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Protocol

import httpx
import ollama
from tenacity import AsyncRetrying, retry_if_exception_type, stop_after_attempt, wait_exponential

from app.config.logging import get_logger
from app.exception.errors import EmbeddingFailedError, GenerationFailedError, ModelNotFoundError, OllamaUnavailableError

logger = get_logger(__name__)

_CONNECTION_ERRORS: tuple[type[BaseException], ...] = (
    ConnectionError,
    OSError,
    httpx.TransportError,
    asyncio.TimeoutError,
)


@dataclass(frozen=True)
class InstalledModel:
    name: str
    size_bytes: int | None
    modified_at: datetime | None
    family: str | None
    parameter_size: str | None


@dataclass(frozen=True)
class ToolCallRequest:
    """A tool call the model asked for while streaming."""

    name: str
    arguments: dict[str, Any]
    # For calls found inside streamed prose: the exact text to remove from the answer.
    text: str = ""


@dataclass(frozen=True)
class ChatTurn:
    role: str
    content: str
    # Assistant turns that requested tools, and the tool results sent back (role "tool").
    tool_calls: tuple[ToolCallRequest, ...] = ()
    tool_name: str | None = None


def _turn_to_dict(turn: ChatTurn) -> dict[str, Any]:
    item: dict[str, Any] = {"role": turn.role, "content": turn.content}
    if turn.tool_calls:
        item["tool_calls"] = [{"function": {"name": c.name, "arguments": c.arguments}} for c in turn.tool_calls]
    if turn.tool_name:
        item["tool_name"] = turn.tool_name
    return item


class EmbeddingProvider(Protocol):
    async def embed(self, model: str, inputs: Sequence[str]) -> list[list[float]]: ...


class ChatProvider(Protocol):
    def chat_stream(
        self,
        model: str,
        messages: Sequence[ChatTurn],
        temperature: float,
        context_window: int,
        tools: Sequence[dict[str, Any]] | None = None,
    ) -> AsyncIterator[str | ToolCallRequest]: ...

    async def supports_tools(self, model: str) -> bool: ...


_TEXT_CALL_PREFIXES = ("{", "[", "<tool_call>", "```json")
_FENCES = re.compile(r"</?tool_call>|```(?:json)?", re.IGNORECASE)


def _maybe_text_tool_call(text: str) -> bool:
    """True while the start of the answer could still be a tool call written as JSON text."""
    head = text.lstrip()
    return any(head.startswith(p) or p.startswith(head) for p in _TEXT_CALL_PREFIXES)


def parse_text_tool_calls(text: str, tool_names: set[str]) -> list[ToolCallRequest]:
    """Some models (e.g. qwen2.5-coder) write tool calls as JSON in the content instead of `tool_calls`.

    Accepts one object, a list, or one object per line, optionally inside <tool_call> tags or ```json fences.
    Returns [] unless every object names an offered tool, so ordinary JSON answers are left alone.
    """
    body = _FENCES.sub(chr(10), text).strip()
    if not body:
        return []
    candidates: list[object] = []
    try:
        parsed = json.loads(body)
        candidates = parsed if isinstance(parsed, list) else [parsed]
    except json.JSONDecodeError:
        for line in body.splitlines():
            line = line.strip()
            if not line:
                continue
            try:
                candidates.append(json.loads(line))
            except json.JSONDecodeError:
                return []
    calls: list[ToolCallRequest] = []
    for item in candidates:
        if not isinstance(item, dict) or item.get("name") not in tool_names:
            return []
        arguments = item.get("arguments", item.get("parameters", {}))
        if isinstance(arguments, str):
            try:
                arguments = json.loads(arguments) if arguments.strip() else {}
            except json.JSONDecodeError:
                return []
        if not isinstance(arguments, dict):
            return []
        calls.append(ToolCallRequest(name=str(item["name"]), arguments=arguments))
    return calls


def find_embedded_tool_calls(text: str, tool_names: set[str]) -> list[ToolCallRequest]:
    """Tool calls written as JSON objects after some prose ("I'll use the calculator: {...}")."""
    decoder = json.JSONDecoder()
    calls: list[ToolCallRequest] = []
    index = text.find("{")
    while index != -1:
        try:
            item, end = decoder.raw_decode(text, index)
        except json.JSONDecodeError:
            index = text.find("{", index + 1)
            continue
        if isinstance(item, dict) and item.get("name") in tool_names:
            parsed = parse_text_tool_calls(json.dumps(item), tool_names)
            if parsed:
                calls.append(ToolCallRequest(parsed[0].name, parsed[0].arguments, text=text[index:end]))
        index = text.find("{", end)
    return calls


def model_matches(configured: str, installed: Sequence[str]) -> bool:
    """Untagged names also match `<name>:latest`; tagged names must match exactly (FR-12)."""
    names = set(installed)
    if configured in names:
        return True
    return ":" not in configured and f"{configured}:latest" in names


def _is_missing_model(error: ollama.ResponseError) -> bool:
    return error.status_code == 404 or "not found" in str(error.error).lower()


class OllamaService:
    def __init__(
        self,
        base_url: str,
        timeout_seconds: float,
        status_timeout_seconds: float,
        client: Any | None = None,
        think: bool | None = False,
    ) -> None:
        self.base_url = base_url
        self.timeout_seconds = timeout_seconds
        self.status_timeout_seconds = status_timeout_seconds
        self._think = think
        self._client = client or ollama.AsyncClient(host=base_url, timeout=timeout_seconds)
        self._tool_support: dict[str, bool] = {}

    async def list_models(self, timeout: float | None = None) -> list[InstalledModel]:
        try:
            response = await asyncio.wait_for(self._client.list(), timeout=timeout or self.timeout_seconds)
        except (*_CONNECTION_ERRORS, ollama.ResponseError) as exc:
            logger.warning("ollama_list_failed", error_code="OLLAMA_UNAVAILABLE", error_type=type(exc).__name__)
            raise OllamaUnavailableError() from exc
        models: list[InstalledModel] = []
        for item in response.models:
            details = item.details
            models.append(
                InstalledModel(
                    name=str(item.model),
                    size_bytes=item.size,
                    modified_at=item.modified_at,
                    family=details.family if details else None,
                    parameter_size=details.parameter_size if details else None,
                )
            )
        return models

    async def embed(self, model: str, inputs: Sequence[str]) -> list[list[float]]:
        if not inputs:
            return []
        try:
            async for attempt in AsyncRetrying(
                retry=retry_if_exception_type(_CONNECTION_ERRORS),
                stop=stop_after_attempt(2),
                wait=wait_exponential(multiplier=0.5, max=2),
                reraise=True,
            ):
                with attempt:
                    response = await self._client.embed(model=model, input=list(inputs))
        except _CONNECTION_ERRORS as exc:
            raise OllamaUnavailableError() from exc
        except ollama.ResponseError as exc:
            if _is_missing_model(exc):
                raise ModelNotFoundError(f"Embedding model '{model}' is not installed.", {"model": model}) from exc
            logger.warning("ollama_embed_failed", error_code="EMBEDDING_FAILED", model_name=model)
            raise EmbeddingFailedError() from exc
        vectors = [list(map(float, v)) for v in (response.embeddings or [])]
        if len(vectors) != len(inputs) or not vectors or any(not v for v in vectors):
            raise EmbeddingFailedError("The embedding model returned an invalid response.")
        dims = {len(v) for v in vectors}
        if len(dims) != 1:
            raise EmbeddingFailedError("The embedding model returned vectors of different sizes.")
        return vectors

    async def supports_tools(self, model: str) -> bool:
        """True when Ollama reports the "tools" capability for this model. Cached per model name."""
        if model in self._tool_support:
            return self._tool_support[model]
        try:
            info = await asyncio.wait_for(self._client.show(model), timeout=self.status_timeout_seconds)
        except (*_CONNECTION_ERRORS, ollama.ResponseError) as exc:
            logger.warning("ollama_show_failed", model_name=model, error_type=type(exc).__name__)
            return False
        supported = "tools" in (getattr(info, "capabilities", None) or [])
        self._tool_support[model] = supported
        return supported

    async def chat_stream(
        self,
        model: str,
        messages: Sequence[ChatTurn],
        temperature: float,
        context_window: int,
        tools: Sequence[dict[str, Any]] | None = None,
    ) -> AsyncIterator[str | ToolCallRequest]:
        kwargs: dict[str, Any] = {
            "model": model,
            "messages": [_turn_to_dict(m) for m in messages],
            "stream": True,
            "options": {"temperature": temperature, "num_ctx": context_window},
        }
        if tools:
            kwargs["tools"] = list(tools)
        if self._think is not None:
            kwargs["think"] = self._think
        tool_names = {t["function"]["name"] for t in tools or []}
        # With tools offered, hold back text that could be a JSON tool call until it is decided.
        held: list[str] = []
        streamed: list[str] = []
        passthrough = not tool_names
        try:
            stream = await self._client.chat(**kwargs)
            async for part in stream:
                message = part.message
                if message is None:
                    continue
                if message.content:
                    if passthrough:
                        streamed.append(message.content)
                        yield message.content
                    else:
                        held.append(message.content)
                        text = "".join(held)
                        if text.strip() and not _maybe_text_tool_call(text):
                            passthrough = True
                            held = []
                            streamed.append(text)
                            yield text
                for call in message.tool_calls or []:
                    yield ToolCallRequest(name=call.function.name, arguments=dict(call.function.arguments or {}))
            if held:
                text = "".join(held)
                calls = parse_text_tool_calls(text, tool_names)
                if calls:
                    for call in calls:
                        yield call
                else:
                    yield text
            elif tool_names and streamed:
                for call in find_embedded_tool_calls("".join(streamed), tool_names):
                    yield call
        except _CONNECTION_ERRORS as exc:
            raise OllamaUnavailableError() from exc
        except ollama.ResponseError as exc:
            if _is_missing_model(exc):
                raise ModelNotFoundError(f"Chat model '{model}' is not installed.", {"model": model}) from exc
            logger.warning("ollama_chat_failed", error_code="GENERATION_FAILED", model_name=model)
            raise GenerationFailedError() from exc
