from typing import Literal

from pydantic import BaseModel


class ToolInfoResponse(BaseModel):
    name: str
    description: str
    source: str
    internet: bool
    available: bool


class McpServerResponse(BaseModel):
    name: str
    transport: Literal["stdio", "http"]
    internet: bool
    status: Literal["connected", "error", "disabled"]
    error: str | None
    tool_count: int


class ToolsResponse(BaseModel):
    """Tool settings plus what the current chat model can use. `available` respects the internet switch."""

    tools_enabled: bool
    internet_tools_enabled: bool
    chat_model: str
    model_supports_tools: bool | None
    notice: str | None
    tools: list[ToolInfoResponse]
    mcp_servers: list[McpServerResponse]
    mcp_config_file: str
