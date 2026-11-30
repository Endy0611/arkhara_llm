"""Built-in tools: calculator safety, SSRF guard, RSS and HTML parsing, internet switch (D-19)."""

import json
import sys
from pathlib import Path

import httpx
import pytest

from app.service.mcp_client_service import McpManager
from app.service.tool_service import (
    ToolError,
    ToolService,
    ensure_public_url,
    html_to_text,
    parse_rss,
    safe_calculate,
)

ECHO_SERVER = Path(__file__).resolve().parents[1] / "fixtures" / "echo_mcp_server.py"

RSS = b"""<?xml version="1.0"?><rss><channel>
<item><title>Local AI grows</title><link>https://news.example/a</link><pubDate>Sat, 28 Nov 2026</pubDate>
<source>Example News</source></item>
<item><title>Second</title><link>https://news.example/b</link></item>
</channel></rss>"""


@pytest.mark.parametrize(
    ("expression", "expected"),
    [("2 + 3 * 4", 14), ("(12.5 * 4) / 2", 25), ("sqrt(16) + abs(-2)", 6), ("2 ** 10", 1024), ("7 // 2", 3)],
)
def test_calculator(expression: str, expected: float) -> None:
    assert safe_calculate(expression) == expected


@pytest.mark.parametrize(
    "expression",
    ["__import__('os').system('x')", "open('f')", "(1).__class__", "9 ** 999", "x + 1", "1 +", "[1, 2]"],
)
def test_calculator_rejects_unsafe_or_invalid(expression: str) -> None:
    with pytest.raises(ToolError):
        safe_calculate(expression)


@pytest.mark.parametrize(
    "url",
    [
        "http://localhost:8000/",
        "http://127.0.0.1/",
        "http://10.0.0.5/admin",
        "http://169.254.169.254/latest/meta-data",
        "http://[::1]/",
        "file:///etc/passwd",
        "ftp://example.com/",
        "https://user:pw@example.com/",
    ],
)
async def test_ssrf_guard_blocks_local_and_non_http(url: str) -> None:
    with pytest.raises(ToolError):
        await ensure_public_url(url)


def test_rss_and_html_parsing() -> None:
    items = parse_rss(RSS, limit=5)
    assert items[0] == {
        "title": "Local AI grows",
        "link": "https://news.example/a",
        "date": "Sat, 28 Nov 2026",
        "source": "Example News",
    }
    assert len(parse_rss(RSS, limit=1)) == 1
    with pytest.raises(ToolError):
        parse_rss(b'<!DOCTYPE x [<!ENTITY a "b">]><rss>&a;</rss>', limit=3)
    title, text = html_to_text("<html><head><title>T</title><script>evil()</script></head><body><p>Hello</p></body>")
    assert title == "T" and text == "Hello" and "evil" not in text


async def test_internet_tools_hidden_and_blocked_when_off(make_settings) -> None:  # type: ignore[no-untyped-def]
    service = ToolService(make_settings(), sessions=None, mcp=None)  # type: ignore[arg-type]
    offline = {s.name for s in service.available(internet_enabled=False)}
    assert offline == {"calculator", "current_datetime", "list_documents"}
    assert {"get_news", "fetch_web_page"} <= {s.name for s in service.available(internet_enabled=True)}
    outcome = await service.call("get_news", {"topic": "ai"}, internet_enabled=False)
    assert not outcome.ok and "off" in outcome.summary.lower()
    assert not (await service.call("nope", {}, internet_enabled=True)).ok


async def test_news_tool_uses_feed_and_limits(make_settings, monkeypatch) -> None:  # type: ignore[no-untyped-def]
    async def public(url: str) -> str:
        return url

    monkeypatch.setattr("app.service.tool_service.ensure_public_url", public)
    seen: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append(str(request.url))
        return httpx.Response(200, content=RSS, headers={"content-type": "application/rss+xml"})

    service = ToolService(
        make_settings(news_rss_url="https://feed.example/rss?q={query}"),
        sessions=None,  # type: ignore[arg-type]
        mcp=None,
        http_client_factory=lambda: httpx.AsyncClient(transport=httpx.MockTransport(handler)),
    )
    outcome = await service.call("get_news", {"topic": "local ai", "limit": 1}, internet_enabled=True)
    assert outcome.ok and "Local AI grows" in outcome.content and "Second" not in outcome.content
    assert seen == ["https://feed.example/rss?q=local+ai"]


async def test_tool_output_is_truncated(make_settings) -> None:  # type: ignore[no-untyped-def]
    service = ToolService(make_settings(tool_result_max_characters=500), sessions=None, mcp=None)  # type: ignore[arg-type]
    outcome = await service.call("calculator", {"expression": "1+1"}, internet_enabled=False)
    assert outcome.ok and outcome.content == "1+1 = 2" and outcome.summary == "= 2"


async def test_mcp_stdio_round_trip(tmp_path: Path, make_settings) -> None:  # type: ignore[no-untyped-def]
    config = tmp_path / "mcp.json"
    servers = {
        "echo": {"command": sys.executable, "args": [str(ECHO_SERVER)], "internet": False},
        "off": {"command": "nope", "enabled": False},
        "broken": {"command": "definitely-not-a-command-xyz"},
    }
    config.write_text(json.dumps({"mcpServers": servers}))
    manager = McpManager(config)
    await manager.start()
    try:
        assert manager.servers["echo"].status == "connected"
        assert manager.servers["off"].status == "disabled"
        assert manager.servers["broken"].status == "error"
        service = ToolService(make_settings(), sessions=None, mcp=manager)  # type: ignore[arg-type]
        spec = next(s for s in service.available(internet_enabled=False) if s.source == "mcp:echo")
        assert spec.name == "mcp_echo__shout" and spec.internet is False
        outcome = await service.call(spec.name, {"text": "hi"}, internet_enabled=False)
        assert outcome.ok and outcome.content == "HI"
    finally:
        await manager.close()


def test_missing_mcp_config_means_no_servers(tmp_path: Path) -> None:
    assert McpManager(tmp_path / "absent.json").servers == {}
