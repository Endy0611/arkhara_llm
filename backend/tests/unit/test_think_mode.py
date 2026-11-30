"""OLLAMA_THINK: reasoning must never leak into answers (found live with qwen3:4b, which ignores think=false)."""

from collections.abc import AsyncIterator
from types import SimpleNamespace
from typing import Any

import pytest
from ollama import ChatResponse, Message

from app.config.settings import Settings
from app.service.ollama_service import ChatTurn, OllamaService, ToolCallRequest, strip_leaked_reasoning


class RecordingClient:
    def __init__(self, capabilities: list[str] | None, show_error: Exception | None = None) -> None:
        self.capabilities = capabilities
        self.show_error = show_error
        self.chat_kwargs: dict[str, Any] = {}
        self.show_calls = 0

    async def show(self, model: str) -> object:
        self.show_calls += 1
        if self.show_error:
            raise self.show_error
        return SimpleNamespace(capabilities=self.capabilities)

    async def chat(self, **kwargs: Any) -> AsyncIterator[ChatResponse]:
        self.chat_kwargs = kwargs

        async def gen() -> AsyncIterator[ChatResponse]:
            yield ChatResponse(model="m", message=Message(role="assistant", content="ok"))

        return gen()


async def run(mode: str, client: RecordingClient) -> dict[str, Any]:
    service = OllamaService("http://x", 5, 1, client=client, think=mode)
    async for _ in service.chat_stream("m", [ChatTurn("user", "q")], 0.2, 2048):
        pass
    return client.chat_kwargs


async def test_auto_asks_thinking_models_to_think_in_the_hidden_field() -> None:
    kwargs = await run("auto", RecordingClient(["completion", "tools", "thinking"]))
    assert kwargs["think"] is True


async def test_auto_leaves_think_out_for_models_that_cannot_think() -> None:
    assert "think" not in await run("auto", RecordingClient(["completion", "tools"]))


async def test_auto_survives_a_failed_capability_lookup() -> None:
    client = RecordingClient(None, show_error=RuntimeError("boom"))
    assert "think" not in await run("auto", client)


@pytest.mark.parametrize(("mode", "expected"), [("true", True), ("false", False)])
async def test_explicit_modes_are_passed_through(mode: str, expected: bool) -> None:
    client = RecordingClient(["completion"])
    assert (await run(mode, client))["think"] is expected
    # "true" needs no lookup; "false" looks the model up once to decide whether leaked reasoning must be stripped.
    assert client.show_calls == (1 if mode == "false" else 0)


async def test_capabilities_are_cached_per_model() -> None:
    client = RecordingClient(["thinking", "tools"])
    service = OllamaService("http://x", 5, 1, client=client, think="auto")
    assert await service.supports_tools("m") is True
    async for _ in service.chat_stream("m", [ChatTurn("user", "q")], 0.2, 2048):
        pass
    assert client.show_calls == 1


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("auto", "auto"),
        ("TRUE", "true"),
        ("false", "false"),
        ("1", "true"),
        ("0", "false"),
        (True, "true"),
        (False, "false"),
    ],
)
def test_setting_accepts_old_boolean_values(raw: object, expected: str) -> None:
    assert Settings(_env_file=None, ollama_think=raw).ollama_think == expected  # type: ignore[arg-type]


def test_setting_rejects_unknown_values() -> None:
    with pytest.raises(ValueError):
        Settings(_env_file=None, ollama_think="maybe")  # type: ignore[arg-type]


def test_default_is_auto() -> None:
    assert Settings(_env_file=None).ollama_think == "auto"


LEAK = "Okay, let me think. 15% is 0.15.\n</think>\n\nMore planning.\n</think>\n\n15% of 2400 is **360**."


class LeakyClient(RecordingClient):
    """A thinking model that ignores think=false and prints its reasoning into the answer."""

    def __init__(self, pieces: list[str]) -> None:
        super().__init__(["completion", "tools", "thinking"])
        self.pieces = pieces

    async def chat(self, **kwargs: Any) -> AsyncIterator[ChatResponse]:
        self.chat_kwargs = kwargs

        async def gen() -> AsyncIterator[ChatResponse]:
            for piece in self.pieces:
                yield ChatResponse(model="m", message=Message(role="assistant", content=piece))

        return gen()


def test_strip_leaked_reasoning() -> None:
    assert strip_leaked_reasoning(LEAK) == "15% of 2400 is **360**."
    assert strip_leaked_reasoning("Plain answer.") == "Plain answer."
    assert strip_leaked_reasoning("<think>x</think>Answer") == "Answer"


async def test_leaked_reasoning_is_removed_when_think_is_false() -> None:
    client = LeakyClient([LEAK[:20], LEAK[20:60], LEAK[60:]])
    service = OllamaService("http://x", 5, 1, client=client, think="false")
    out = [item async for item in service.chat_stream("m", [ChatTurn("user", "q")], 0.2, 2048)]
    assert out == ["15% of 2400 is **360**."]
    assert client.chat_kwargs["think"] is False


async def test_no_buffering_when_the_model_cannot_think() -> None:
    client = LeakyClient(["a", "b"])
    client.capabilities = ["completion"]
    service = OllamaService("http://x", 5, 1, client=client, think="false")
    assert [i async for i in service.chat_stream("m", [ChatTurn("user", "q")], 0.2, 2048)] == ["a", "b"]


async def test_tool_call_after_leaked_reasoning_is_still_found() -> None:
    call = '{"name": "calculator", "arguments": {"expression": "0.15*2400"}}'
    client = LeakyClient([f"Thinking about it.\n</think>\n\nI will use the tool. {call}"])
    service = OllamaService("http://x", 5, 1, client=client, think="false")
    tools = [{"type": "function", "function": {"name": "calculator", "description": "", "parameters": {}}}]
    out = [i async for i in service.chat_stream("m", [ChatTurn("user", "q")], 0.2, 2048, tools=tools)]
    assert out[0] == f"I will use the tool. {call}"
    assert isinstance(out[1], ToolCallRequest) and out[1].name == "calculator"
