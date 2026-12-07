"""Multi-user data separation (decision D-32, docs/multi-user.md).

`owner_id` on documents, conversations and bots. Existing rows keep NULL and are adopted by the first admin
request. Duplicate detection becomes per user: unique (owner_id, checksum) replaces the global unique checksum.

`documents` has to be recreated to drop its unnamed unique constraint (SQLite). Its children (chunks, message
sources, bot documents) would be cascade-deleted if foreign keys were on, so they are switched off for the copy,
as in 0004. The PRAGMA is a no-op inside a transaction, hence the explicit commits around it.

Revision ID: 0005
Revises: 0004
Create Date: 2026-12-07 10:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0005"
down_revision: str | None = "0004"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# Gives the unnamed unique constraint from 0001 a name when the table is reflected, so it can be dropped.
_NAMING = {"uq": "uq_%(table_name)s_%(column_0_name)s"}


def _foreign_keys(on: bool) -> None:
    bind = op.get_bind()
    bind.commit()
    bind.exec_driver_sql(f"PRAGMA foreign_keys={'ON' if on else 'OFF'}")


def _recreate_documents(multi_user: bool) -> None:
    with op.batch_alter_table("documents", recreate="always", naming_convention=_NAMING) as batch:
        if multi_user:
            batch.add_column(sa.Column("owner_id", sa.String(length=64), nullable=True))
            batch.drop_constraint("uq_documents_checksum", type_="unique")
            batch.create_unique_constraint("uq_documents_owner_checksum", ["owner_id", "checksum"])
            batch.create_index("ix_documents_owner_id", ["owner_id"])
        else:
            batch.drop_index("ix_documents_owner_id")
            batch.drop_constraint("uq_documents_owner_checksum", type_="unique")
            batch.drop_column("owner_id")
            batch.create_unique_constraint("uq_documents_checksum", ["checksum"])


def upgrade() -> None:
    _foreign_keys(on=False)
    _recreate_documents(multi_user=True)
    for table in ("conversations", "bots"):
        op.add_column(table, sa.Column("owner_id", sa.String(length=64), nullable=True))
        op.create_index(f"ix_{table}_owner_id", table, ["owner_id"])
    _foreign_keys(on=True)


def downgrade() -> None:
    # Recreating a parent table with foreign keys on would cascade-delete its children.
    _foreign_keys(on=False)
    for table in ("bots", "conversations"):
        op.drop_index(f"ix_{table}_owner_id", table_name=table)
        with op.batch_alter_table(table, recreate="always") as batch:
            batch.drop_column("owner_id")
    # Fails when two users uploaded the same file: the global unique checksum cannot hold then.
    _recreate_documents(multi_user=False)
    _foreign_keys(on=True)
