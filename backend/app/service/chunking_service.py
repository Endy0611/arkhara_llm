"""Paragraph-aware chunking (spec 6.2).

Token counts are ESTIMATED as ceil(characters / 4). No tokenizer for Qwen or EmbeddingGemma is
bundled, so chunk_size and chunk_overlap are character budgets derived from that estimate.
Chunks never cross page boundaries.
"""

import math
import re
from collections.abc import Sequence
from dataclasses import dataclass

from app.service.pdf_extraction_service import ExtractedPage

CHARS_PER_TOKEN = 4
# Khmer writes no spaces between words. Sentences end with KHAN (U+17D4) or BARIYOOSAN (U+17D5),
# often with no following space, and U+200B (zero-width space) marks word breaks.
KHMER_SENTENCE_ENDS = ("\u17d4", "\u17d5")
ZERO_WIDTH_SPACE = "\u200b"
_SENTENCE_END = re.compile(r"(?<=[.!?])\s+|(?<=[\u17d4\u17d5])\s*(?=\S)")
_WORD = re.compile(r"[^\s\u200b]+")
_BOUNDARY = re.compile(r"[\s\u200b\u17d4\u17d5]")


@dataclass(frozen=True)
class ChunkDraft:
    chunk_id: str
    document_id: str
    page_number: int
    chunk_index: int
    content: str
    token_count: int


def estimate_tokens(text: str) -> int:
    return max(1, math.ceil(len(text) / CHARS_PER_TOKEN))


def make_chunk_id(document_id: str, page_number: int, chunk_index: int) -> str:
    return f"{document_id}_page{page_number:04d}_chunk{chunk_index:04d}"


def _hard_split(text: str, budget: int) -> list[str]:
    return [text[i : i + budget] for i in range(0, len(text), budget)]


def _join(left: str, right: str, separator: str = " ") -> str:
    """Join two pieces. A Khmer sentence end needs no space after it, so none is added."""
    if not left:
        return right
    if separator == " " and left.endswith(KHMER_SENTENCE_ENDS):
        separator = ""
    return f"{left}{separator}{right}"


def _split_words(text: str, budget: int) -> list[str]:
    """Split on spaces and zero-width spaces, keeping a zero-width space where the text had one."""
    pieces: list[str] = []
    current = ""
    previous_end = 0
    for match in _WORD.finditer(text):
        word = match.group()
        gap = text[previous_end : match.start()]
        separator = ZERO_WIDTH_SPACE if gap and not gap.strip(ZERO_WIDTH_SPACE) else " "
        previous_end = match.end()
        if len(word) > budget:
            if current:
                pieces.append(current)
                current = ""
            pieces.extend(_hard_split(word, budget))
            continue
        candidate = _join(current, word, separator)
        if len(candidate) > budget:
            pieces.append(current)
            current = word
        else:
            current = candidate
    if current:
        pieces.append(current)
    return pieces


def split_paragraph(paragraph: str, budget: int) -> list[str]:
    """Split one paragraph into pieces of at most `budget` characters, on sentences, then words."""
    if len(paragraph) <= budget:
        return [paragraph]
    pieces: list[str] = []
    current = ""
    for sentence in _SENTENCE_END.split(paragraph):
        if not sentence:
            continue
        if len(sentence) > budget:
            if current:
                pieces.append(current)
                current = ""
            pieces.extend(_split_words(sentence, budget))
            continue
        candidate = _join(current, sentence)
        if len(candidate) > budget:
            pieces.append(current)
            current = sentence
        else:
            current = candidate
    if current:
        pieces.append(current)
    return pieces


def overlap_tail(text: str, overlap_chars: int) -> str:
    """The last `overlap_chars` of text, starting at a word boundary (space, zero-width space or Khmer
    sentence end)."""
    if overlap_chars <= 0 or not text:
        return ""
    if len(text) <= overlap_chars:
        return text
    tail = text[-overlap_chars:]
    boundary = _BOUNDARY.search(tail)
    if boundary is not None and boundary.end() < len(tail):
        tail = tail[boundary.end() :]
    return tail.strip().strip(ZERO_WIDTH_SPACE)


def chunk_page(text: str, budget: int, overlap_chars: int) -> list[str]:
    paragraphs = [p.strip() for p in text.split("\n\n") if p.strip()]
    pieces = [piece for p in paragraphs for piece in split_paragraph(p, budget)]
    chunks: list[str] = []
    current = ""
    for piece in pieces:
        if not current:
            current = piece
            continue
        if len(current) + 2 + len(piece) <= budget:
            current = f"{current}\n\n{piece}"
            continue
        chunks.append(current)
        tail = overlap_tail(current, min(overlap_chars, max(0, budget - len(piece) - 1)))
        current = f"{tail} {piece}" if tail else piece
    if current.strip():
        chunks.append(current)
    return [c.strip() for c in chunks if c.strip()]


def chunk_pages(
    document_id: str, pages: Sequence[ExtractedPage], chunk_size_tokens: int, chunk_overlap_tokens: int
) -> list[ChunkDraft]:
    budget = chunk_size_tokens * CHARS_PER_TOKEN
    overlap_chars = chunk_overlap_tokens * CHARS_PER_TOKEN
    drafts: list[ChunkDraft] = []
    index = 0
    for page in pages:
        for content in chunk_page(page.text, budget, overlap_chars):
            index += 1
            drafts.append(
                ChunkDraft(
                    chunk_id=make_chunk_id(document_id, page.page_number, index),
                    document_id=document_id,
                    page_number=page.page_number,
                    chunk_index=index,
                    content=content,
                    token_count=estimate_tokens(content),
                )
            )
    return drafts
