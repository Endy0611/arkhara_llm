"""Tools the chat model can call (decision D-19).

Local tools are always offered when tools are on. Internet tools (news, web page) are only
offered when the user switches them on, and every call is reported to the UI.
Tool output is untrusted data, like retrieved document text.
"""

import ast
import asyncio
import ipaddress
import math
import operator
import re
import socket
import time
from collections.abc import Awaitable, Callable, Sequence
from dataclasses import dataclass
from datetime import datetime
from html.parser import HTMLParser
from typing import Any, ClassVar, Protocol
from urllib.parse import quote_plus, urljoin, urlsplit
from xml.etree.ElementTree import ParseError

import httpx
from defusedxml import DefusedXmlException
from defusedxml.ElementTree import fromstring as safe_xml_fromstring
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.config.logging import get_logger
from app.config.settings import Settings
from app.model.dto.response.tools_response import McpServerResponse, ToolInfoResponse, ToolsResponse
from app.repository.document_repository import DocumentRepository
from app.service.mcp_client_service import McpManager, safe_name
from app.service.settings_service import EffectiveSettings

logger = get_logger(__name__)

SOURCE_BUILTIN = "builtin"
MAX_DOWNLOAD_BYTES = 1_000_000
MAX_REDIRECTS = 3
USER_AGENT = "LocalDocumentAssistant/1.0 (+local tool)"


@dataclass(frozen=True)
class ToolSpec:
    name: str
    description: str
    parameters: dict[str, Any]
    source: str  # "builtin" or "mcp:<server>"
    internet: bool
    target: str = ""  # original MCP tool name

    def to_ollama(self) -> dict[str, Any]:
        return {
            "type": "function",
            "function": {"name": self.name, "description": self.description, "parameters": self.parameters},
        }


@dataclass(frozen=True)
class ToolOutcome:
    ok: bool
    content: str  # sent back to the model
    summary: str  # short text for the UI
    duration_ms: int


class ToolError(Exception):
    """An expected tool failure with a message that is safe to show."""


def _schema(properties: dict[str, Any], required: Sequence[str]) -> dict[str, Any]:
    return {"type": "object", "properties": properties, "required": list(required)}


BUILTIN_SPECS: tuple[ToolSpec, ...] = (
    ToolSpec(
        name="calculator",
        description="Evaluate an arithmetic expression exactly, e.g. '(12.5 * 4) / 3' or 'sqrt(2) ** 3'.",
        parameters=_schema({"expression": {"type": "string", "description": "Arithmetic expression"}}, ["expression"]),
        source=SOURCE_BUILTIN,
        internet=False,
    ),
    ToolSpec(
        name="current_datetime",
        description="Get the current local date, time, weekday and time zone of this computer.",
        parameters=_schema({}, []),
        source=SOURCE_BUILTIN,
        internet=False,
    ),
    ToolSpec(
        name="list_documents",
        description="List the PDFs in the user's local library with their status and page count.",
        parameters=_schema({}, []),
        source=SOURCE_BUILTIN,
        internet=False,
    ),
    ToolSpec(
        name="get_news",
        description="Search recent internet news headlines for a topic. Returns titles, sources, dates and links.",
        parameters=_schema(
            {
                "topic": {"type": "string", "description": "What to search news for"},
                "limit": {"type": "integer", "description": "Number of headlines, 1 to 8", "minimum": 1, "maximum": 8},
            },
            ["topic"],
        ),
        source=SOURCE_BUILTIN,
        internet=True,
    ),
    ToolSpec(
        name="fetch_web_page",
        description="Download a public web page (http or https) and return its readable text.",
        parameters=_schema({"url": {"type": "string", "description": "Full http(s) URL"}}, ["url"]),
        source=SOURCE_BUILTIN,
        internet=True,
    ),
)


# --- calculator --------------------------------------------------------------------------------
_BIN_OPS: dict[type[ast.operator], Callable[[Any, Any], Any]] = {
    ast.Add: operator.add,
    ast.Sub: operator.sub,
    ast.Mult: operator.mul,
    ast.Div: operator.truediv,
    ast.FloorDiv: operator.floordiv,
    ast.Mod: operator.mod,
    ast.Pow: operator.pow,
}
_UNARY_OPS: dict[type[ast.unaryop], Callable[[Any], Any]] = {ast.UAdd: operator.pos, ast.USub: operator.neg}
_FUNCS: dict[str, Callable[..., float]] = {
    name: getattr(math, name) for name in ("sqrt", "sin", "cos", "tan", "log", "log10", "log2", "exp", "floor", "ceil")
} | {"abs": abs, "round": round}
_CONSTS = {"pi": math.pi, "e": math.e}


def safe_calculate(expression: str) -> float | int:
    """Arithmetic only: no names besides math functions, no attribute access, bounded powers."""
    if len(expression) > 200:
        raise ToolError("The expression is too long (200 characters max).")

    def ev(node: ast.AST) -> Any:
        if isinstance(node, ast.Expression):
            return ev(node.body)
        if isinstance(node, ast.Constant) and isinstance(node.value, int | float) and not isinstance(node.value, bool):
            return node.value
        if isinstance(node, ast.Name) and node.id in _CONSTS:
            return _CONSTS[node.id]
        if isinstance(node, ast.UnaryOp) and type(node.op) in _UNARY_OPS:
            return _UNARY_OPS[type(node.op)](ev(node.operand))
        if isinstance(node, ast.BinOp) and type(node.op) in _BIN_OPS:
            left, right = ev(node.left), ev(node.right)
            if isinstance(node.op, ast.Pow) and (abs(right) > 100 or abs(left) > 1e6):
                raise ToolError("That power is too large to compute.")
            return _BIN_OPS[type(node.op)](left, right)
        if (
            isinstance(node, ast.Call)
            and isinstance(node.func, ast.Name)
            and node.func.id in _FUNCS
            and not node.keywords
            and len(node.args) <= 2
        ):
            return _FUNCS[node.func.id](*[ev(a) for a in node.args])
        raise ToolError("Only numbers, + - * / // % **, parentheses and basic math functions are allowed.")

    try:
        result = ev(ast.parse(expression.strip(), mode="eval"))
    except ToolError:
        raise
    except (SyntaxError, ValueError, ZeroDivisionError, OverflowError, TypeError) as exc:
        raise ToolError(f"Cannot evaluate the expression ({type(exc).__name__}).") from exc
    if isinstance(result, float) and result.is_integer() and abs(result) < 1e15:
        return int(result)
    return result


# --- web helpers -------------------------------------------------------------------------------
class _TextExtractor(HTMLParser):
    _SKIP: ClassVar[frozenset[str]] = frozenset({"script", "style", "noscript", "svg", "head", "template"})
    _BLOCK: ClassVar[frozenset[str]] = frozenset(
        {"p", "div", "br", "li", "h1", "h2", "h3", "h4", "h5", "h6", "tr", "section", "article"}
    )

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self._skip = 0
        self.title = ""
        self._in_title = False

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag == "title":
            self._in_title = True
        if tag in self._SKIP:
            self._skip += 1
        elif tag in self._BLOCK:
            self.parts.append("\n")

    def handle_endtag(self, tag: str) -> None:
        if tag == "title":
            self._in_title = False
        if tag in self._SKIP and self._skip:
            self._skip -= 1

    def handle_data(self, data: str) -> None:
        if self._in_title:
            self.title += data
        elif not self._skip:
            self.parts.append(data)


def html_to_text(html: str) -> tuple[str, str]:
    parser = _TextExtractor()
    parser.feed(html)
    text = re.sub(r"[ \t\r\f\v]+", " ", "".join(parser.parts))
    text = re.sub(r"\n\s*\n+", "\n\n", text).strip()
    return parser.title.strip(), text


async def ensure_public_url(url: str) -> str:
    """Block SSRF: only http(s) to hosts whose every address is public (no localhost, LAN or metadata IPs)."""
    parts = urlsplit(url.strip())
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise ToolError("Only full http:// or https:// URLs are allowed.")
    if parts.username or parts.password:
        raise ToolError("URLs with credentials are not allowed.")
    try:
        infos = await asyncio.get_running_loop().getaddrinfo(
            parts.hostname, parts.port or None, type=socket.SOCK_STREAM
        )
    except OSError as exc:
        raise ToolError("The host name could not be resolved.") from exc
    addresses = {ipaddress.ip_address(info[4][0]) for info in infos}
    if not addresses or any(not a.is_global for a in addresses):
        raise ToolError("Only public internet addresses are allowed (no local or private network).")
    return parts.geturl()


async def _download(client: httpx.AsyncClient, url: str) -> tuple[str, bytes, str]:
    """GET with manual redirects (each hop re-checked) and a hard size cap."""
    current = url
    for _ in range(MAX_REDIRECTS + 1):
        current = await ensure_public_url(current)
        async with client.stream("GET", current) as response:
            if response.is_redirect and response.headers.get("location"):
                current = urljoin(current, response.headers["location"])
                continue
            if response.status_code >= 400:
                raise ToolError(f"The server answered with HTTP {response.status_code}.")
            chunks: list[bytes] = []
            size = 0
            async for chunk in response.aiter_bytes():
                size += len(chunk)
                if size > MAX_DOWNLOAD_BYTES:
                    break
                chunks.append(chunk)
            return current, b"".join(chunks), response.headers.get("content-type", "")
    raise ToolError("Too many redirects.")


def parse_rss(xml_bytes: bytes, limit: int) -> list[dict[str, str]]:
    try:
        root = safe_xml_fromstring(xml_bytes)
    except (ParseError, DefusedXmlException) as exc:
        raise ToolError("The news feed was not valid RSS.") from exc
    items: list[dict[str, str]] = []
    for item in root.iter("item"):
        items.append(
            {
                "title": (item.findtext("title") or "").strip(),
                "link": (item.findtext("link") or "").strip(),
                "date": (item.findtext("pubDate") or "").strip(),
                "source": (item.findtext("source") or "").strip(),
            }
        )
        if len(items) >= limit:
            break
    return items


# --- service -----------------------------------------------------------------------------------
class ToolService:
    def __init__(
        self,
        config: Settings,
        sessions: async_sessionmaker[AsyncSession],
        mcp: McpManager | None,
        http_client_factory: Callable[[], httpx.AsyncClient] | None = None,
    ) -> None:
        self._config = config
        self._sessions = sessions
        self._mcp = mcp
        self._http_factory = http_client_factory or self._default_client

    @property
    def mcp(self) -> McpManager | None:
        return self._mcp

    @property
    def mcp_config_name(self) -> str:
        """File name only: the UI never sees absolute filesystem paths."""
        return self._config.mcp_config_file.name

    def _default_client(self) -> httpx.AsyncClient:
        return httpx.AsyncClient(
            timeout=self._config.tool_timeout_seconds,
            follow_redirects=False,
            headers={
                "User-Agent": USER_AGENT,
                "Accept": "text/html,application/xhtml+xml,application/rss+xml,*/*;q=0.5",
            },
            trust_env=False,
        )

    def all_specs(self) -> list[ToolSpec]:
        specs = list(BUILTIN_SPECS)
        if self._mcp is not None:
            for server in self._mcp.servers.values():
                for tool in server.tools:
                    specs.append(
                        ToolSpec(
                            name=f"mcp_{server.name}__{safe_name(tool.name)}"[:64],
                            description=f"[MCP server '{server.name}'] {tool.description}",
                            parameters=tool.input_schema,
                            source=f"mcp:{server.name}",
                            internet=server.internet,
                            target=tool.name,
                        )
                    )
        return specs

    def available(self, internet_enabled: bool) -> list[ToolSpec]:
        return [s for s in self.all_specs() if internet_enabled or not s.internet]

    async def call(
        self, name: str, arguments: dict[str, Any], internet_enabled: bool, owner_id: str | None = None
    ) -> ToolOutcome:
        """`owner_id` is the signed-in user the chat runs for; it never comes from the model's arguments."""
        started = time.perf_counter()
        spec = next((s for s in self.all_specs() if s.name == name), None)

        def done(ok: bool, content: str, summary: str) -> ToolOutcome:
            limit = self._config.tool_result_max_characters
            if len(content) > limit:
                content = content[:limit] + "\n[truncated]"
            return ToolOutcome(ok, content, summary[:300], int((time.perf_counter() - started) * 1000))

        if spec is None:
            return done(False, f"Unknown tool '{name}'.", "Unknown tool")
        if spec.internet and not internet_enabled:
            return done(False, "Internet tools are turned off by the user.", "Internet tools are off")
        try:
            content, summary = await asyncio.wait_for(
                self._dispatch(spec, arguments or {}, owner_id), timeout=self._config.tool_timeout_seconds
            )
            return done(True, content, summary)
        except ToolError as exc:
            return done(False, str(exc), str(exc))
        except TimeoutError:
            return done(False, "The tool took too long and was stopped.", "Timed out")
        except httpx.HTTPError as exc:
            return done(False, "The network request failed.", f"Network error ({type(exc).__name__})")
        except Exception as exc:
            logger.warning("tool_failed", tool=name, error_type=type(exc).__name__)
            return done(False, "The tool failed.", f"Failed ({type(exc).__name__})")

    async def _dispatch(self, spec: ToolSpec, args: dict[str, Any], owner_id: str | None) -> tuple[str, str]:
        if spec.source.startswith("mcp:"):
            assert self._mcp is not None
            server = spec.source.removeprefix("mcp:")
            ok, text = await self._mcp.call(server, spec.target, args, self._config.tool_timeout_seconds)
            if not ok:
                raise ToolError(text[:300] or "The MCP tool reported an error.")
            return text, f"{len(text):,} characters from {server}"
        if spec.name == "list_documents":
            return await self._list_documents(owner_id)
        handlers: dict[str, Callable[[dict[str, Any]], Awaitable[tuple[str, str]]]] = {
            "calculator": self._calculator,
            "current_datetime": self._datetime,
            "get_news": self._news,
            "fetch_web_page": self._web_page,
        }
        return await handlers[spec.name](args)

    async def _calculator(self, args: dict[str, Any]) -> tuple[str, str]:
        expression = str(args.get("expression", ""))
        result = safe_calculate(expression)
        return f"{expression} = {result}", f"= {result}"

    async def _datetime(self, _: dict[str, Any]) -> tuple[str, str]:
        now = datetime.now().astimezone()
        text = f"{now:%A, %d %B %Y, %H:%M:%S} (UTC{now:%z}, {now.tzname()})"
        return text, text

    async def _list_documents(self, owner_id: str | None) -> tuple[str, str]:
        """Only the signed-in user's own library; without a user there is nothing to list."""
        if owner_id is None:
            return "The library is empty.", "No documents"
        async with self._sessions() as session:
            docs, total = await DocumentRepository(session).list_page(owner_id, 0, 50, None, None)
        if not docs:
            return "The library is empty.", "No documents"
        lines = [f"- {d.filename} | status {d.status} | {d.page_count or '?'} pages" for d in docs]
        return f"{total} document(s):\n" + "\n".join(lines), f"{total} document(s)"

    async def _news(self, args: dict[str, Any]) -> tuple[str, str]:
        topic = str(args.get("topic", "")).strip()[:200]
        if not topic:
            raise ToolError("A news topic is required.")
        try:
            limit = max(1, min(8, int(args.get("limit", 5))))
        except (TypeError, ValueError):
            limit = 5
        url = self._config.news_rss_url.replace("{query}", quote_plus(topic))
        async with self._http_factory() as client:
            _, body, _ = await _download(client, url)
        items = parse_rss(body, limit)
        if not items:
            return f"No news found for '{topic}'.", "No headlines"
        lines = [
            f"{i}. {it['title']}"
            + (f" — {it['source']}" if it["source"] else "")
            + (f" ({it['date']})" if it["date"] else "")
            + (f"\n   {it['link']}" if it["link"] else "")
            for i, it in enumerate(items, 1)
        ]
        return f"News headlines for '{topic}':\n" + "\n".join(lines), f"{len(items)} headlines"

    async def _web_page(self, args: dict[str, Any]) -> tuple[str, str]:
        url = str(args.get("url", ""))
        async with self._http_factory() as client:
            final_url, body, content_type = await _download(client, url)
        if "html" not in content_type and "text" not in content_type:
            raise ToolError("Only HTML or plain-text pages can be read.")
        decoded = body.decode("utf-8", errors="replace")
        title, text = html_to_text(decoded) if "html" in content_type else ("", decoded)
        host = urlsplit(final_url).hostname or final_url
        header = f"Page: {title or host}\nURL: {final_url}\n\n"
        return header + text, f"{title or host}"


class _ToolCapability(Protocol):
    async def supports_tools(self, model: str) -> bool: ...


async def describe_tools(effective: EffectiveSettings, tools: ToolService, ollama: _ToolCapability) -> ToolsResponse:
    """Settings page view: switches, what the chat model supports, every tool and every MCP server."""
    supports: bool | None = await ollama.supports_tools(effective.chat_model) if effective.tools_enabled else None
    notice = None
    if effective.tools_enabled and supports is False:
        notice = (
            f"{effective.chat_model} cannot call tools, so chat answers from your documents only. "
            "Choose qwen3:8b or qwen2.5-coder:7b to use tools."
        )
    usable = effective.tools_enabled and supports is not False
    mcp = tools.mcp
    return ToolsResponse(
        tools_enabled=effective.tools_enabled,
        internet_tools_enabled=effective.internet_tools_enabled,
        chat_model=effective.chat_model,
        model_supports_tools=supports,
        notice=notice,
        tools=[
            ToolInfoResponse(
                name=s.name,
                description=s.description,
                source=s.source,
                internet=s.internet,
                available=usable and (effective.internet_tools_enabled or not s.internet),
            )
            for s in tools.all_specs()
        ],
        mcp_servers=[
            McpServerResponse(
                name=st.name,
                transport=st.transport,
                internet=st.internet,
                status=st.status,
                error=st.error,
                tool_count=len(st.tools),
            )
            for st in (mcp.servers.values() if mcp else [])
        ],
        mcp_config_file=tools.mcp_config_name,
    )
