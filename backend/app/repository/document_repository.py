from collections.abc import Sequence
from datetime import datetime

from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.model.entity import STATUS_FAILED, STATUS_PROCESSING, STATUS_READY, Document


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


class DocumentRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def add(self, document: Document) -> None:
        self._session.add(document)

    async def get(self, document_id: str) -> Document | None:
        return await self._session.get(Document, document_id)

    async def get_owned(self, document_id: str, owner_id: str) -> Document | None:
        """The document only when `owner_id` owns it (another user's id looks exactly like a missing one)."""
        result = await self._session.execute(
            select(Document).where(Document.id == document_id, Document.owner_id == owner_id)
        )
        return result.scalar_one_or_none()

    async def get_by_checksum(self, checksum: str, owner_id: str) -> Document | None:
        result = await self._session.execute(
            select(Document).where(Document.checksum == checksum, Document.owner_id == owner_id)
        )
        return result.scalar_one_or_none()

    async def count_for_owner(self, owner_id: str) -> int:
        result = await self._session.execute(
            select(func.count()).select_from(Document).where(Document.owner_id == owner_id)
        )
        return int(result.scalar_one())

    async def list_page(
        self, owner_id: str, offset: int, limit: int, search: str | None, status: str | None
    ) -> tuple[Sequence[Document], int]:
        conditions = [Document.owner_id == owner_id]
        if search:
            conditions.append(Document.filename.ilike(f"%{_escape_like(search)}%", escape="\\"))
        if status:
            conditions.append(Document.status == status)
        total = (
            await self._session.execute(select(func.count()).select_from(Document).where(*conditions))
        ).scalar_one()
        rows = await self._session.execute(
            select(Document)
            .where(*conditions)
            .order_by(Document.created_at.desc(), Document.id)
            .offset(offset)
            .limit(limit)
        )
        return rows.scalars().all(), int(total)

    async def count_by_status(self, owner_id: str) -> dict[str, int]:
        rows = await self._session.execute(
            select(Document.status, func.count()).where(Document.owner_id == owner_id).group_by(Document.status)
        )
        counts = {STATUS_PROCESSING: 0, STATUS_READY: 0, STATUS_FAILED: 0}
        for status, count in rows.all():
            counts[str(status)] = int(count)
        return counts

    async def count_outdated(self, embedding_model: str, owner_id: str) -> int:
        """READY documents indexed with a different embedding model than the configured one."""
        result = await self._session.execute(
            select(func.count())
            .select_from(Document)
            .where(
                Document.owner_id == owner_id,
                Document.status == STATUS_READY,
                Document.embedding_model != embedding_model,
            )
        )
        return int(result.scalar_one())

    async def list_all(self, owner_id: str) -> Sequence[Document]:
        rows = await self._session.execute(
            select(Document).where(Document.owner_id == owner_id).order_by(Document.created_at, Document.id)
        )
        return rows.scalars().all()

    async def get_many(self, document_ids: Sequence[str], owner_id: str) -> Sequence[Document]:
        """Only the documents `owner_id` owns; ids of other users' documents are left out like missing ones."""
        if not document_ids:
            return []
        rows = await self._session.execute(
            select(Document).where(Document.id.in_(list(document_ids)), Document.owner_id == owner_id)
        )
        return rows.scalars().all()

    async def ready_ids(self, owner_id: str) -> list[str]:
        rows = await self._session.execute(
            select(Document.id).where(Document.owner_id == owner_id, Document.status == STATUS_READY)
        )
        return [str(r) for r in rows.scalars().all()]

    async def fail_interrupted(self, message: str, now: datetime) -> int:
        result = await self._session.execute(
            update(Document)
            .where(Document.status == STATUS_PROCESSING)
            .values(status=STATUS_FAILED, error_message=message, updated_at=now)
            .execution_options(synchronize_session=False)
        )
        return int(result.rowcount or 0)

    async def delete(self, document_id: str) -> None:
        await self._session.execute(delete(Document).where(Document.id == document_id))
