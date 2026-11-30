"""Hybrid search: FTS5 trigram index over chunk text, and the match type of each stored source.

`document_chunks_fts` is a standalone FTS5 table kept in sync with `document_chunks` by triggers.
The trigram tokenizer needs no word breaks, so it works for Khmer as well as English.

Revision ID: 0003
Revises: 0002
Create Date: 2026-11-29 23:30:00
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0003"
down_revision: str | None = "0002"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

FTS_STATEMENTS = (
    "CREATE VIRTUAL TABLE document_chunks_fts USING fts5("
    "content, chunk_id UNINDEXED, document_id UNINDEXED, tokenize='trigram')",
    "CREATE TRIGGER document_chunks_fts_insert AFTER INSERT ON document_chunks BEGIN "
    "INSERT INTO document_chunks_fts (content, chunk_id, document_id) VALUES (new.content, new.id, new.document_id); "
    "END",
    "CREATE TRIGGER document_chunks_fts_delete AFTER DELETE ON document_chunks BEGIN "
    "DELETE FROM document_chunks_fts WHERE chunk_id = old.id; "
    "END",
    "CREATE TRIGGER document_chunks_fts_update AFTER UPDATE ON document_chunks BEGIN "
    "DELETE FROM document_chunks_fts WHERE chunk_id = old.id; "
    "INSERT INTO document_chunks_fts (content, chunk_id, document_id) VALUES (new.content, new.id, new.document_id); "
    "END",
    "INSERT INTO document_chunks_fts (content, chunk_id, document_id) SELECT content, id, document_id FROM document_chunks",
)


def upgrade() -> None:
    for statement in FTS_STATEMENTS:
        op.execute(statement)
    with op.batch_alter_table("message_sources") as batch:
        batch.add_column(sa.Column("match_type", sa.String(length=16), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("message_sources") as batch:
        batch.drop_column("match_type")
    for trigger in ("document_chunks_fts_update", "document_chunks_fts_delete", "document_chunks_fts_insert"):
        op.execute(f"DROP TRIGGER IF EXISTS {trigger}")
    op.execute("DROP TABLE IF EXISTS document_chunks_fts")
