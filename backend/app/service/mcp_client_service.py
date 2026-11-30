"""MCP client (decision D-19). The only module that imports the MCP SDK.

Servers come from a JSON file in Claude Desktop format, so only someone with access to the
machine can add one. The web UI can list servers and tools but never edit commands.

    {"mcpServers": {"files": {"command": "npx", "args": ["-y", "some-mcp-server"], "internet": false},
                    "remote": {"url": "http://127.0.0.1:9000/mcp", "internet": true}}}

`internet` defaults to true: a server is treated as going online unless marked local.
"""

import asyncio
import json
import re
from contextlib import AsyncExitStack
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Literal

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
from mcp.client.streamable_http import streamable_http_client

from app.config.logging import get_logger

logger = get_logger(__name__)

_NAME = re.compile(r"[^A-Za-z0-9_-]")
CONNECT_TIMEOUT_SECONDS = 20

ServerStatus = Literal["connected", "error", "disabled"]


@dataclass(frozen=True)
class McpToolInfo:
    server: str
    name: str
    description: str
    input_schema: dict[str, Any]


@dataclass
class McpServerState:
    name: str
    transport: Literal["stdio", "http"]
    internet: bool
    status: ServerStatus = "disabled"
    error: str | None = None
    tools: list[McpToolInfo] = field(default_factory=list)
    session: ClientSession | None = None


def safe_name(value: str) -> str:
    return _NAME.sub("_", value)[:40] or "server"


def load_server_config(path: Path) -> dict[str, dict[str, Any]]:
    """Read the config file. A missing file means no servers; a broken file is logged, not fatal."""
    if not path.is_file():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        logger.warning("mcp_config_invalid", error_type=type(exc).__name__)
        return {}
    servers = data.get("mcpServers") if isinstance(data, dict) else None
    if not isinstance(servers, dict):
        return {}
    return {str(k): v for k, v in servers.items() if isinstance(v, dict)}


class McpManager:
    """Owns MCP sessions for the app's lifetime. start() and close() run in the lifespan task."""

    def __init__(self, config_path: Path) -> None:
        self._config_path = config_path
        self._stack = AsyncExitStack()
        self.servers: dict[str, McpServerState] = {}

    async def start(self) -> None:
        for raw_name, spec in load_server_config(self._config_path).items():
            name = safe_name(raw_name)
            transport: Literal["stdio", "http"] = "http" if "url" in spec else "stdio"
            state = McpServerState(name=name, transport=transport, internet=bool(spec.get("internet", True)))
            self.servers[name] = state
            if spec.get("enabled", True) is False:
                continue
            try:
                await asyncio.wait_for(self._connect(state, spec), timeout=CONNECT_TIMEOUT_SECONDS)
                state.status = "connected"
                logger.info("mcp_server_connected", server=name, tool_count=len(state.tools))
            except Exception as exc:  # one broken server must not stop the app
                state.status = "error"
                state.error = f"Could not connect ({type(exc).__name__})."
                logger.warning("mcp_server_failed", server=name, error_type=type(exc).__name__)

    async def _connect(self, state: McpServerState, spec: dict[str, Any]) -> None:
        if state.transport == "http":
            streams = await self._stack.enter_async_context(streamable_http_client(str(spec["url"])))
        else:
            params = StdioServerParameters(
                command=str(spec["command"]),
                args=[str(a) for a in spec.get("args", [])],
                env={str(k): str(v) for k, v in spec.get("env", {}).items()} or None,
                cwd=spec.get("cwd"),
            )
            streams = await self._stack.enter_async_context(stdio_client(params))
        read, write = streams[0], streams[1]
        session = await self._stack.enter_async_context(ClientSession(read, write))
        await session.initialize()
        listed = await session.list_tools()
        state.session = session
        state.tools = [
            McpToolInfo(
                server=state.name,
                name=tool.name,
                description=(tool.description or tool.title or tool.name)[:500],
                input_schema=tool.input_schema or {"type": "object", "properties": {}},
            )
            for tool in listed.tools
        ]

    async def call(self, server: str, tool: str, arguments: dict[str, Any], timeout: float) -> tuple[bool, str]:
        state = self.servers.get(server)
        if state is None or state.session is None:
            return False, "This MCP server is not connected."
        result = await asyncio.wait_for(state.session.call_tool(tool, arguments), timeout=timeout)
        texts: list[str] = []
        for item in getattr(result, "content", None) or []:
            text = getattr(item, "text", None)
            texts.append(text if isinstance(text, str) else f"[{getattr(item, 'type', 'content')} omitted]")
        structured = getattr(result, "structured_content", None)
        if not texts and structured is not None:
            texts.append(json.dumps(structured, ensure_ascii=False)[:20000])
        return not bool(getattr(result, "is_error", False)), "\n".join(texts) or "(no output)"

    async def close(self) -> None:
        try:
            await self._stack.aclose()
        except Exception as exc:
            logger.warning("mcp_close_failed", error_type=type(exc).__name__)
