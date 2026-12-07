from fastapi import APIRouter

from app.config.dependencies import AdminDep, OllamaDep, SettingsServiceDep, ToolServiceDep
from app.model.dto.request.tools_request import UpdateToolSettingsRequest
from app.model.dto.response.tools_response import ToolsResponse
from app.service.tool_service import describe_tools

router = APIRouter(prefix="/tools", tags=["tools"])


@router.get("", response_model=ToolsResponse)
async def get_tools(settings: SettingsServiceDep, tools: ToolServiceDep, ollama: OllamaDep) -> ToolsResponse:
    return await describe_tools(await settings.get_effective(), tools, ollama)


@router.put("/settings", response_model=ToolsResponse)
async def update_tool_settings(
    body: UpdateToolSettingsRequest,
    settings: SettingsServiceDep,
    tools: ToolServiceDep,
    ollama: OllamaDep,
    _: AdminDep,
) -> ToolsResponse:
    effective = await settings.update_tools(body.tools_enabled, body.internet_tools_enabled)
    return await describe_tools(effective, tools, ollama)
