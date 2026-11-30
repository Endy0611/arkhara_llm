"""Tool calls written as JSON text (qwen2.5-coder style) become real tool calls (decision D-19)."""

from collections.abc import AsyncIterator
from typing import Any

import pytest
from ollama import ChatResponse, Message

from app.service.ollama_service import (
    ChatTurn,
    OllamaService,
    ToolCallRequest,
    find_embedded_tool_calls,
    parse_text_tool_calls,
)
from app.service.prompt_builder import strip_source_labels

NAMES = {"calculator", "get_news"}
TOOLS = [{"type": "function", "function": {"name": n, "description": "", "parameters": {}}} for n in sorted(NAMES)]


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        (
            '{"name": "calculator", "arguments": {"expression": "2400 * 0.15"}}',
            [("calculator", {"expression": "2400 * 0.15"})],
        ),
        (
            '<tool_call>\n{"name": "get_news", "arguments": {"topic": "ai"}}\n</tool_call>',
            [("get_news", {"topic": "ai"})],
        ),
        (
            '```json\n{"name": "calculator", "parameters": {"expression": "1+1"}}\n```',
            [("calculator", {"expression": "1+1"})],
        ),
        (
            '{"name": "calculator", "arguments": "{\\"expression\\": \\"2*3\\"}"}',
            [("calculator", {"expression": "2*3"})],
        ),
        (
            '[{"name": "calculator", "arguments": {}}, {"name": "get_news", "arguments": {"topic": "x"}}]',
            [
                ("calculator", {}),
                ("get_news", {"topic": "x"}),
            ],
        ),
    ],
)
def test_parses_text_tool_calls(text: str, expected: list[tuple[str, dict[str, Any]]]) -> None:
    assert [(c.name, c.arguments) for c in parse_text_tool_calls(text, NAMES)] == expected


@pytest.mark.parametrize(
    "text",
    [
        '{"answer": 42}',
        '{"name": "rm_rf", "arguments": {}}',
        "{not json",
        "Plain answer.",
        '{"name": "calculator", "arguments": 5}',
    ],
)
def test_ignores_ordinary_answers(text: str) -> None:
    assert parse_text_tool_calls(text, NAMES) == []


class StreamClient:
    def __init__(self, pieces: list[str]) -> None:
        self.pieces = pieces

    async def chat(self, **_: Any) -> AsyncIterator[ChatResponse]:
        async def gen() -> AsyncIterator[ChatResponse]:
            for piece in self.pieces:
                yield ChatResponse(model="m", message=Message(role="assistant", content=piece))

        return gen()


async def collect(pieces: list[str], tools: list[dict[str, Any]] | None) -> list[str | ToolCallRequest]:
    service = OllamaService("http://x", 5, 1, client=StreamClient(pieces))
    return [item async for item in service.chat_stream("m", [ChatTurn("user", "q")], 0.2, 2048, tools=tools)]


async def test_stream_turns_json_text_into_tool_call() -> None:
    out = await collect(['{"name": "calcu', 'lator", "arguments": {"expression": "1+1"}}'], TOOLS)
    assert out == [ToolCallRequest(name="calculator", arguments={"expression": "1+1"})]


async def test_stream_passes_normal_text_through_immediately() -> None:
    assert await collect(["Hello ", "world"], TOOLS) == ["Hello ", "world"]


async def test_stream_flushes_json_answer_that_is_not_a_tool_call() -> None:
    assert await collect(['{"answer": ', "42}"], TOOLS) == ['{"answer": 42}']


async def test_no_buffering_without_tools() -> None:
    assert await collect(['{"name": "calculator"', "}"], None) == ['{"name": "calculator"', "}"]


def test_history_labels_are_removed_not_rewritten() -> None:
    assert strip_source_labels("Code is XQ-7731 [SOURCE 1]. Approved [ source 2 ].") == "Code is XQ-7731. Approved."


def test_finds_tool_call_after_prose() -> None:
    call_json = '{"name": "calculator", "arguments": {"expression": "(15 / 100) * 2400"}}'
    text = f"To calculate 15% of 2400, I will use the calculator.\n\n{call_json}\n"
    calls = find_embedded_tool_calls(text, NAMES)
    assert [(c.name, c.arguments, c.text) for c in calls] == [
        ("calculator", {"expression": "(15 / 100) * 2400"}, call_json)
    ]
    assert find_embedded_tool_calls('Example JSON: {"answer": 1} and {"name": "rm"}', NAMES) == []


async def test_stream_reports_embedded_call_after_prose() -> None:
    out = await collect(["I will compute it. ", '{"name": "calculator", "arguments": {"expression": "1+1"}}'], TOOLS)
    assert out[:2] == ["I will compute it. ", '{"name": "calculator", "arguments": {"expression": "1+1"}}']
    assert isinstance(out[2], ToolCallRequest) and out[2].name == "calculator" and out[2].text.startswith("{")
