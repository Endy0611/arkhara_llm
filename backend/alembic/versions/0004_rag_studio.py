"""RAG Studio: bots, their documents and keys, and visitor ownership of conversations (decision D-30).

`conversations` has to be recreated (SQLite cannot add a reflectable foreign key in place). Dropping the old
table while foreign keys are on would cascade-delete every message, so foreign keys are switched off for the
copy. The PRAGMA is a no-op inside a transaction, hence the explicit commits around it.

Revision ID: 0004
Revises: 0003
Create Date: 2026-12-06 10:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0004"
down_revision: str | None = "0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _recreate_conversations(add_bot_columns: bool) -> None:
    bind = op.get_bind()
    bind.commit()
    bind.exec_driver_sql("PRAGMA foreign_keys=OFF")
    with op.batch_alter_table("conversations", recreate="always") as batch:
        if add_bot_columns:
            batch.add_column(sa.Column("bot_id", sa.String(length=36), nullable=True))
            batch.add_column(sa.Column("visitor_id", sa.String(length=64), nullable=True))
            batch.create_foreign_key("fk_conversations_bot_id_bots", "bots", ["bot_id"], ["id"], ondelete="CASCADE")
        else:
            batch.drop_column("visitor_id")
            batch.drop_column("bot_id")
    bind.commit()
    bind.exec_driver_sql("PRAGMA foreign_keys=ON")


def upgrade() -> None:
    op.create_table(
        "bots",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("name", sa.String(length=80), nullable=False),
        sa.Column("slug", sa.String(length=60), nullable=False),
        sa.Column("description", sa.String(length=500), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("system_prompt", sa.Text(), nullable=True),
        sa.Column("chat_model", sa.String(length=200), nullable=True),
        sa.Column("temperature", sa.Float(), nullable=False),
        sa.Column("top_k", sa.Integer(), nullable=False),
        sa.Column("welcome_message", sa.String(length=300), nullable=False),
        sa.Column("suggested_questions", sa.JSON(), nullable=False),
        sa.Column("language", sa.String(length=8), nullable=False),
        sa.Column("show_sources", sa.Boolean(), nullable=False),
        sa.Column("theme", sa.JSON(), nullable=False),
        sa.Column("allowed_origins", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.CheckConstraint("status IN ('DRAFT', 'PUBLISHED', 'DISABLED')", name="ck_bots_status"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("slug"),
    )
    op.create_index("ix_bots_status", "bots", ["status"])
    op.create_table(
        "bot_documents",
        sa.Column("bot_id", sa.String(length=36), nullable=False),
        sa.Column("document_id", sa.String(length=36), nullable=False),
        sa.ForeignKeyConstraint(["bot_id"], ["bots.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["document_id"], ["documents.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("bot_id", "document_id"),
    )
    op.create_index("ix_bot_documents_document_id", "bot_documents", ["document_id"])
    op.create_table(
        "bot_keys",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("bot_id", sa.String(length=36), nullable=False),
        sa.Column("prefix", sa.String(length=12), nullable=False),
        sa.Column("key_hash", sa.String(length=64), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("last_used_at", sa.DateTime(), nullable=True),
        sa.Column("revoked_at", sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(["bot_id"], ["bots.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("key_hash"),
    )
    op.create_index("ix_bot_keys_bot_id", "bot_keys", ["bot_id"])
    _recreate_conversations(add_bot_columns=True)
    op.create_index("ix_conversations_bot_id", "conversations", ["bot_id"])
    op.create_index("ix_conversations_bot_visitor", "conversations", ["bot_id", "visitor_id"])


def downgrade() -> None:
    op.drop_index("ix_conversations_bot_visitor", table_name="conversations")
    op.drop_index("ix_conversations_bot_id", table_name="conversations")
    # Visitor conversations cannot exist without their bot; remove them (messages cascade).
    op.execute("DELETE FROM conversations WHERE bot_id IS NOT NULL")
    _recreate_conversations(add_bot_columns=False)
    op.drop_index("ix_bot_keys_bot_id", table_name="bot_keys")
    op.drop_table("bot_keys")
    op.drop_index("ix_bot_documents_document_id", table_name="bot_documents")
    op.drop_table("bot_documents")
    op.drop_index("ix_bots_status", table_name="bots")
    op.drop_table("bots")
