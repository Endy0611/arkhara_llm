import re
from collections.abc import Sequence

from sqlalchemy import bindparam, delete, func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.model.entity import DocumentChunk

# FTS5 keyword query (migration 0003, trigram tokenizer). Terms are split on whitespace, zero-width
# spaces and punctuation, then each is quoted so no FTS5 syntax from the user is ever interpreted.
MIN_TERM_CHARS = 3  # a trigram index cannot match shorter terms
LONG_TERM_CHARS = 12  # longer terms (unspaced Khmer) are matched as overlapping windows
TERM_WINDOW = 6
TERM_STEP = 3
MAX_TERMS = 32
_TERM_SPLIT = re.compile(r"[\s\u200b\u17d4\u17d5\u17d6?!.,;:\"'()\[\]{}<>/\\|*^~`+=&%$#@\u00ab\u00bb\u201c\u201d]+")
_STOPWORDS = frozenset(
    "the and are was were what which who whom whose when where why how does did has have had can could "
    "would should will shall about from into with this that these those there their them they you your "
    "for not but its tell explain describe please give show more".split()
)


def _windows(term: str) -> list[str]:
    last = len(term) - TERM_WINDOW
    starts = list(range(0, last + 1, TERM_STEP))
    if starts[-1] != last:
        starts.append(last)
    return [term[i : i + TERM_WINDOW] for i in starts]


def build_fts_query(query: str) -> str | None:
    """A safe FTS5 MATCH expression (quoted terms joined by OR), or None when no term is usable."""
    terms: list[str] = []
    seen: set[str] = set()
    for raw in _TERM_SPLIT.split(query):
        term = raw.strip("-_")
        if len(term) < MIN_TERM_CHARS or term.lower() in _STOPWORDS:
            continue
        for part in _windows(term) if len(term) > LONG_TERM_CHARS else [term]:
            key = part.lower()
            if key not in seen:
                seen.add(key)
                terms.append(part)
    if not terms:
        return None
    return " OR ".join('"' + t.replace('"', '""') + '"' for t in terms[:MAX_TERMS])


class ChunkRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def replace_for_document(self, document_id: str, chunks: Sequence[DocumentChunk]) -> None:
        await self.delete_for_document(document_id)
        self._session.add_all(list(chunks))

    async def delete_for_document(self, document_id: str) -> None:
        await self._session.execute(delete(DocumentChunk).where(DocumentChunk.document_id == document_id))

    async def keyword_search(self, query: str, document_ids: Sequence[str], limit: int) -> list[str]:
        """Chunk ids in the given documents, best bm25 match first. Empty when the query has no usable term."""
        match = build_fts_query(query)
        if match is None or not document_ids or limit < 1:
            return []
        statement = text(
            "SELECT chunk_id FROM document_chunks_fts WHERE document_chunks_fts MATCH :match "
            "AND document_id IN :ids ORDER BY bm25(document_chunks_fts) LIMIT :limit"
        ).bindparams(bindparam("ids", expanding=True))
        rows = await self._session.execute(statement, {"match": match, "ids": list(document_ids), "limit": limit})
        return [str(r[0]) for r in rows]

    async def content_on_page(self, document_id: str, page_number: int, chunk_id: str) -> str | None:
        """Text of the chunk when it belongs to this document and page, otherwise None."""
        row = await self._session.execute(
            select(DocumentChunk.content).where(
                DocumentChunk.id == chunk_id,
                DocumentChunk.document_id == document_id,
                DocumentChunk.page_number == page_number,
            )
        )
        return row.scalar_one_or_none()

    async def list_page(self, document_id: str, offset: int, limit: int) -> tuple[Sequence[DocumentChunk], int]:
        total = (
            await self._session.execute(
                select(func.count()).select_from(DocumentChunk).where(DocumentChunk.document_id == document_id)
            )
        ).scalar_one()
        rows = await self._session.execute(
            select(DocumentChunk)
            .where(DocumentChunk.document_id == document_id)
            .order_by(DocumentChunk.chunk_index)
            .offset(offset)
            .limit(limit)
        )
        return rows.scalars().all(), int(total)
