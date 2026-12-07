from typing import Annotated

from fastapi import APIRouter, Depends
from fastapi.responses import FileResponse
from starlette.background import BackgroundTask

from app.config.dependencies import AdminDep, SettingsServiceDep, get_backup_service, get_system_service
from app.config.settings import APP_VERSION
from app.model.dto.request.settings_request import UpdateSettingsRequest
from app.model.dto.response.settings_response import SettingsResponse
from app.model.dto.response.system_response import HealthResponse, ModelsResponse, SystemStatusResponse
from app.service.backup_service import BackupService
from app.service.system_service import SystemService

health_router = APIRouter(tags=["system"])
router = APIRouter(prefix="/system", tags=["system"])

SystemDep = Annotated[SystemService, Depends(get_system_service)]
BackupDep = Annotated[BackupService, Depends(get_backup_service)]


@health_router.get("/health", response_model=HealthResponse)
async def health() -> HealthResponse:
    return HealthResponse(status="ok", app_name="អក្ខរា", version=APP_VERSION)


@router.get("/status", response_model=SystemStatusResponse)
async def status(service: SystemDep) -> SystemStatusResponse:
    return await service.status()


@router.get("/models", response_model=ModelsResponse)
async def models(service: SystemDep) -> ModelsResponse:
    return await service.models()


@router.get("/settings", response_model=SettingsResponse)
async def get_settings(service: SettingsServiceDep) -> SettingsResponse:
    return await service.get()


@router.put("/settings", response_model=SettingsResponse)
async def update_settings(body: UpdateSettingsRequest, service: SettingsServiceDep, _: AdminDep) -> SettingsResponse:
    return await service.update(body)


@router.get("/backup", response_class=FileResponse, responses={200: {"content": {"application/zip": {}}}})
async def backup(service: BackupDep, _: AdminDep) -> FileResponse:
    archive = await service.create()
    return FileResponse(
        archive.path,
        media_type="application/zip",
        filename=archive.filename,
        background=BackgroundTask(archive.cleanup),
    )
