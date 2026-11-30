"""Alembic environment. Runs migrations with the sync sqlite driver."""

from sqlalchemy import create_engine, pool

from alembic import context
from app.config.database import include_in_autogenerate
from app.config.settings import Settings
from app.model.entity import Base

config = context.config
target_metadata = Base.metadata


def _sync_url() -> str:
    url = config.get_main_option("sqlalchemy.url")
    if not url:
        settings = Settings()
        # First run: SQLite creates the file but not its folder (storage/sqlite/).
        settings.sqlite_path.parent.mkdir(parents=True, exist_ok=True)
        url = settings.resolved_database_url
    return url.replace("sqlite+aiosqlite://", "sqlite://", 1)


def run_migrations_offline() -> None:
    context.configure(
        url=_sync_url(),
        target_metadata=target_metadata,
        literal_binds=True,
        render_as_batch=True,
        include_name=include_in_autogenerate,
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    engine = create_engine(_sync_url(), poolclass=pool.NullPool)
    with engine.connect() as connection:
        connection.exec_driver_sql("PRAGMA foreign_keys=ON")
        connection.commit()  # close the autobegun transaction so Alembic owns the migration transaction
        context.configure(
            connection=connection,
            target_metadata=target_metadata,
            render_as_batch=True,
            include_name=include_in_autogenerate,
        )
        with context.begin_transaction():
            context.run_migrations()
        connection.commit()
    engine.dispose()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
