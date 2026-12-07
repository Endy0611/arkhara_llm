from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, File, Query, Request, Response, UploadFile, status

from app.config.dependencies import (
    CallerDep,
    ConfigDep,
    get_document_processor,
    get_document_service,
    get_embedding_service,
)
from app.config.limits import (
    CHUNK_ID_MAX,
    PAGE_IMAGE_ZOOM_DEFAULT,
    PAGE_IMAGE_ZOOM_MAX,
    PAGE_IMAGE_ZOOM_MIN,
    PAGE_SIZE_MAX,
    SEARCH_QUERY_MAX,
)
from app.exception.errors import FileTooLargeError
from app.model.dto.response.document_response import (
    ChunkListResponse,
    DocumentListResponse,
    DocumentPreviewResponse,
    DocumentResponse,
    ReprocessAllResponse,
    ReprocessResponse,
    UploadResponse,
)
from app.service.document_processor import DocumentProcessor
from app.service.document_service import DocumentService
from app.service.embedding_service import EmbeddingService

router = APIRouter(prefix="/documents", tags=["documents"])

DocumentsDep = Annotated[DocumentService, Depends(get_document_service)]
ProcessorDep = Annotated[DocumentProcessor, Depends(get_document_processor)]
EmbeddingsDep = Annotated[EmbeddingService, Depends(get_embedding_service)]
MULTIPART_OVERHEAD_BYTES = 1024 * 1024


@router.post("/upload", response_model=UploadResponse, status_code=status.HTTP_200_OK)
async def upload(
    request: Request,
    files: Annotated[list[UploadFile], File(description="1 to MAX_UPLOAD_FILES PDF files")],
    background: BackgroundTasks,
    service: DocumentsDep,
    processor: ProcessorDep,
    embeddings: EmbeddingsDep,
    config: ConfigDep,
    caller: CallerDep,
) -> UploadResponse:
    limit = config.max_upload_bytes * config.max_upload_files + MULTIPART_OVERHEAD_BYTES
    if int(request.headers.get("content-length") or 0) > limit:
        raise FileTooLargeError("The upload is larger than the allowed total size.")
    outcome = await service.upload(caller, files)
    if outcome.accepted_ids:
        background.add_task(processor.process_many, outcome.accepted_ids, embeddings)
    return outcome.response


@router.post("/sample", response_model=UploadResponse, status_code=status.HTTP_200_OK)
async def add_sample(
    background: BackgroundTasks,
    service: DocumentsDep,
    processor: ProcessorDep,
    embeddings: EmbeddingsDep,
    caller: CallerDep,
) -> UploadResponse:
    """Adds the built-in sample PDF through the normal upload path (409 DUPLICATE_DOCUMENT when already added)."""
    outcome = await service.add_sample(caller)
    if outcome.accepted_ids:
        background.add_task(processor.process_many, outcome.accepted_ids, embeddings)
    return outcome.response


@router.post("/reprocess-all", response_model=ReprocessAllResponse, status_code=status.HTTP_202_ACCEPTED)
async def reprocess_all(
    background: BackgroundTasks,
    service: DocumentsDep,
    processor: ProcessorDep,
    embeddings: EmbeddingsDep,
    caller: CallerDep,
) -> ReprocessAllResponse:
    queued, skipped = await service.mark_all_for_reprocess(caller)
    if queued:
        background.add_task(processor.process_many, queued, embeddings)
    return ReprocessAllResponse(queued=len(queued), skipped=skipped)


@router.get("", response_model=DocumentListResponse)
async def list_documents(
    service: DocumentsDep,
    caller: CallerDep,
    page: Annotated[int, Query(ge=1)] = 1,
    size: Annotated[int, Query(ge=1, le=PAGE_SIZE_MAX)] = 20,
    search: Annotated[str | None, Query(max_length=SEARCH_QUERY_MAX)] = None,
    status_filter: Annotated[Literal["PROCESSING", "READY", "FAILED"] | None, Query(alias="status")] = None,
) -> DocumentListResponse:
    return await service.list(caller, page, size, search.strip() if search else None, status_filter)


@router.get("/{document_id}", response_model=DocumentResponse)
async def get_document(document_id: UUID, service: DocumentsDep, caller: CallerDep) -> DocumentResponse:
    return await service.get(caller, str(document_id))


@router.get("/{document_id}/chunks", response_model=ChunkListResponse)
async def get_chunks(
    document_id: UUID,
    service: DocumentsDep,
    caller: CallerDep,
    page: Annotated[int, Query(ge=1)] = 1,
    size: Annotated[int, Query(ge=1, le=PAGE_SIZE_MAX)] = 20,
) -> ChunkListResponse:
    return await service.chunks(caller, str(document_id), page, size)


@router.get("/{document_id}/preview", response_model=DocumentPreviewResponse)
async def preview(document_id: UUID, service: DocumentsDep, caller: CallerDep) -> DocumentPreviewResponse:
    return await service.preview(caller, str(document_id))


@router.get(
    "/{document_id}/pages/{page_number}/image", response_class=Response, responses={200: {"content": {"image/png": {}}}}
)
async def page_image(
    document_id: UUID,
    page_number: int,
    service: DocumentsDep,
    caller: CallerDep,
    chunk_id: Annotated[str | None, Query(max_length=CHUNK_ID_MAX)] = None,
    zoom: Annotated[float, Query(ge=PAGE_IMAGE_ZOOM_MIN, le=PAGE_IMAGE_ZOOM_MAX)] = PAGE_IMAGE_ZOOM_DEFAULT,
) -> Response:
    png = await service.page_image(caller, str(document_id), page_number, zoom, chunk_id)
    return Response(content=png, media_type="image/png", headers={"Cache-Control": "private, max-age=300"})


@router.post("/{document_id}/reprocess", response_model=ReprocessResponse, status_code=status.HTTP_202_ACCEPTED)
async def reprocess(
    document_id: UUID,
    background: BackgroundTasks,
    service: DocumentsDep,
    processor: ProcessorDep,
    embeddings: EmbeddingsDep,
    caller: CallerDep,
) -> ReprocessResponse:
    result = await service.mark_for_reprocess(caller, str(document_id))
    background.add_task(processor.process, str(document_id), embeddings)
    return result


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_document(document_id: UUID, service: DocumentsDep, caller: CallerDep) -> Response:
    await service.delete(caller, str(document_id))
    return Response(status_code=status.HTTP_204_NO_CONTENT)
