from sqlalchemy import select
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.model.entity import DEFAULT_SETTINGS_ID, AppSettings


class AppSettingsRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def get(self) -> AppSettings | None:
        return await self._session.get(AppSettings, DEFAULT_SETTINGS_ID)

    async def insert_if_missing(self, values: dict[str, object]) -> None:
        stmt = (
            insert(AppSettings)
            .values(id=DEFAULT_SETTINGS_ID, **values)
            .on_conflict_do_nothing(index_elements=[AppSettings.id])
        )
        await self._session.execute(stmt)

    async def get_for_update(self) -> AppSettings | None:
        result = await self._session.execute(select(AppSettings).where(AppSettings.id == DEFAULT_SETTINGS_ID))
        return result.scalar_one_or_none()
