"""Tools: settings toggles and per-message tool calls (decision D-19).

Revision ID: 0002
Revises: 0001
Create Date: 2026-11-29 22:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0002"
down_revision: str | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("app_settings") as batch:
        batch.add_column(sa.Column("tools_enabled", sa.Boolean(), server_default=sa.true(), nullable=False))
        batch.add_column(sa.Column("internet_tools_enabled", sa.Boolean(), server_default="0", nullable=False))
    with op.batch_alter_table("messages") as batch:
        batch.add_column(sa.Column("tool_calls", sa.Text(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("messages") as batch:
        batch.drop_column("tool_calls")
    with op.batch_alter_table("app_settings") as batch:
        batch.drop_column("internet_tools_enabled")
        batch.drop_column("tools_enabled")
