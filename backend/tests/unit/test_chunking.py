"""Spec 6.2 chunker: paragraph-aware, overlap, never crosses pages, stable ids, estimated tokens."""

from app.service.chunking_service import (
    CHARS_PER_TOKEN,
    chunk_page,
    chunk_pages,
    estimate_tokens,
    make_chunk_id,
    overlap_tail,
    split_paragraph,
)
from app.service.pdf_extraction_service import ExtractedPage


def test_estimate_tokens_is_ceil_chars_over_four() -> None:
    assert estimate_tokens("a") == 1
    assert estimate_tokens("abcd") == 1
    assert estimate_tokens("abcde") == 2


def test_small_paragraphs_are_combined() -> None:
    chunks = chunk_page("Alpha one.\n\nBeta two.\n\nGamma three.", budget=200, overlap_chars=0)
    assert chunks == ["Alpha one.\n\nBeta two.\n\nGamma three."]


def test_large_paragraph_is_split_within_budget() -> None:
    paragraph = " ".join(f"Sentence number {i} is here." for i in range(60))
    pieces = split_paragraph(paragraph, 100)
    assert len(pieces) > 1
    assert all(len(p) <= 100 for p in pieces)
    assert " ".join(pieces).split() == paragraph.split()


def test_giant_word_is_hard_split() -> None:
    assert all(len(p) <= 10 for p in split_paragraph("x" * 35, 10))


def test_overlap_carries_previous_tail() -> None:
    p1 = " ".join(f"first{i}" for i in range(30))
    p2 = " ".join(f"second{i}" for i in range(10))
    chunks = chunk_page(f"{p1}\n\n{p2}", budget=len(p1) + 5, overlap_chars=40)
    assert len(chunks) == 2
    tail = overlap_tail(p1, 40)
    assert tail and chunks[1].startswith(tail)
    assert len(tail) <= 40
    assert all(len(c) <= len(p1) + 5 for c in chunks)


def test_overlap_tail_starts_on_word_boundary() -> None:
    assert overlap_tail("hello wonderful world", 9) == "world"
    assert overlap_tail("short", 40) == "short"
    assert overlap_tail("anything", 0) == ""


def test_chunks_never_cross_pages_and_ids_are_stable() -> None:
    pages = [ExtractedPage(1, "Page one text."), ExtractedPage(3, "Page three text.")]
    drafts = chunk_pages("doc-1", pages, chunk_size_tokens=800, chunk_overlap_tokens=120)
    assert [(d.page_number, d.chunk_index) for d in drafts] == [(1, 1), (3, 2)]
    assert drafts[0].chunk_id == "doc-1_page0001_chunk0001" == make_chunk_id("doc-1", 1, 1)
    assert drafts[1].content == "Page three text."
    assert all(d.document_id == "doc-1" for d in drafts)
    assert drafts == chunk_pages("doc-1", pages, 800, 120)


def test_budget_follows_chunk_size_tokens() -> None:
    text = "\n\n".join("word " * 50 for _ in range(20))
    drafts = chunk_pages("d", [ExtractedPage(1, text)], chunk_size_tokens=100, chunk_overlap_tokens=10)
    assert len(drafts) > 1
    assert all(len(d.content) <= 100 * CHARS_PER_TOKEN for d in drafts)
    assert all(d.token_count == estimate_tokens(d.content) for d in drafts)


def test_empty_pages_produce_no_chunks() -> None:
    assert chunk_pages("d", [ExtractedPage(1, "   \n\n  ")], 800, 120) == []


# --- Khmer ---------------------------------------------------------------------------------
KHAN = "\u17d4"
ZWSP = "\u200b"
# "Cambodia is a country in Southeast Asia" style Khmer words, built from escapes.
KM_WORDS = ["\u1780\u1798\u17d2\u1796\u17bb\u1787\u17b6", "\u1787\u17b6", "\u1794\u17d2\u179a\u1791\u17c1\u179f"]
KM_SENTENCE = ZWSP.join(KM_WORDS * 3) + KHAN


def _squash(text: str) -> str:
    return "".join(ch for ch in text if not ch.isspace() and ch != ZWSP)


def test_khmer_sentences_split_at_khan_without_spaces() -> None:
    paragraph = KM_SENTENCE * 6
    pieces = split_paragraph(paragraph, len(KM_SENTENCE) * 2)
    assert len(pieces) == 3
    assert all(p.endswith(KHAN) for p in pieces)
    assert all(len(p) <= len(KM_SENTENCE) * 2 for p in pieces)
    assert "".join(pieces) == paragraph


def test_khmer_sentence_end_with_space_and_bariyoosan() -> None:
    paragraph = f"{KM_SENTENCE} {KM_SENTENCE[:-1]}\u17d5{KM_SENTENCE}"
    pieces = split_paragraph(paragraph, len(KM_SENTENCE) + 1)
    assert pieces == [KM_SENTENCE, KM_SENTENCE[:-1] + "\u17d5", KM_SENTENCE]


def test_khmer_long_sentence_splits_on_zero_width_space() -> None:
    sentence = ZWSP.join(KM_WORDS * 20) + KHAN
    budget = 40
    pieces = split_paragraph(sentence, budget)
    assert len(pieces) > 1
    assert all(len(p) <= budget for p in pieces)
    # Breaks fall between words, and the zero-width spaces inside a piece are kept.
    assert all(not p.startswith(ZWSP) and not p.endswith(ZWSP) for p in pieces)
    assert ZWSP in pieces[0]
    assert _squash("".join(pieces)) == _squash(sentence)


def test_khmer_text_without_any_breaks_is_hard_split() -> None:
    text = "".join(KM_WORDS) * 30
    pieces = split_paragraph(text, 25)
    assert all(len(p) <= 25 for p in pieces)
    assert "".join(pieces) == text


def test_khmer_page_chunks_stay_in_budget_and_lose_nothing() -> None:
    page = "\n\n".join([KM_SENTENCE * 5, ZWSP.join(KM_WORDS * 40) + KHAN, "Mixed English. " + KM_SENTENCE * 3])
    budget = 60
    chunks = chunk_page(page, budget, overlap_chars=0)
    assert len(chunks) > 3
    assert all(len(c) <= budget for c in chunks)
    assert _squash("".join(chunks)) == _squash(page)


def test_khmer_overlap_tail_starts_at_word_boundary() -> None:
    text = ZWSP.join(KM_WORDS * 4)
    tail = overlap_tail(text, 12)
    assert tail and len(tail) <= 12
    assert text.endswith(tail)
    assert any(tail.startswith(w) for w in KM_WORDS)
    chunks = chunk_page(KM_SENTENCE * 8, len(KM_SENTENCE) * 3, overlap_chars=8)
    assert all(len(c) <= len(KM_SENTENCE) * 3 for c in chunks)
