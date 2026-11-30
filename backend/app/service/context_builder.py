"""Context construction (spec 7.3): dedupe, keep rank, label SOURCE n, respect the character budget."""

import re
from collections.abc import Sequence
from dataclasses import dataclass

from app.service.prompt_builder import neutralize_fences, neutralize_source_labels
from app.service.vector_store_service import VectorHit

DUPLICATE_JACCARD = 0.9
MIN_TRUNCATED_CHARS = 200
_WORD = re.compile(r"\w+")


@dataclass(frozen=True)
class ContextSource:
    label: int
    rank: int
    hit: VectorHit


@dataclass(frozen=True)
class BuiltContext:
    text: str
    sources: list[ContextSource]


def _words(text: str) -> set[str]:
    return set(_WORD.findall(text.lower()))


def is_near_duplicate(a: str, b: str) -> bool:
    norm_a, norm_b = " ".join(a.split()).lower(), " ".join(b.split()).lower()
    if norm_a in norm_b or norm_b in norm_a:
        return True
    wa, wb = _words(a), _words(b)
    if not wa or not wb:
        return False
    return len(wa & wb) / len(wa | wb) >= DUPLICATE_JACCARD


def format_source(label: int, hit: VectorHit, content: str) -> str:
    safe = neutralize_fences(neutralize_source_labels(content))
    return f"[SOURCE {label}] File: {hit.document_name} | Page: {hit.page_number}\n{safe}"


def build_context(hits: Sequence[VectorHit], max_characters: int) -> BuiltContext:
    """`hits` must be ordered by rank (closest first). Rank is the 1-based position in `hits`."""
    kept: list[ContextSource] = []
    blocks: list[str] = []
    used = 0
    for rank, hit in enumerate(hits, start=1):
        if any(is_near_duplicate(hit.content, s.hit.content) for s in kept):
            continue
        label = len(kept) + 1
        block = format_source(label, hit, hit.content)
        separator = 2 if blocks else 0
        if used + separator + len(block) > max_characters:
            remaining = max_characters - used - separator - len(format_source(label, hit, ""))
            if kept or remaining < MIN_TRUNCATED_CHARS:
                break
            block = format_source(label, hit, hit.content[:remaining])
        kept.append(ContextSource(label=label, rank=rank, hit=hit))
        blocks.append(block)
        used += separator + len(block)
    return BuiltContext(text="\n\n".join(blocks), sources=kept)
