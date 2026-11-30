"""PDF text extraction with PyMuPDF (spec 6.1). Page by page, one-based page numbers, no OCR."""

import asyncio
import re
from dataclasses import dataclass

import pymupdf

from app.exception.errors import InvalidFileError, ValidationAppError

pymupdf.TOOLS.mupdf_display_errors(False)
pymupdf.TOOLS.mupdf_display_warnings(False)

SCANNED_PDF_MESSAGE = (
    "This PDF appears to contain scanned images rather than extractable text. OCR is not supported in this version."
)
NO_TEXT_MESSAGE = "The PDF contains no extractable text."
UNREADABLE_MESSAGE = "The file is not a valid or readable PDF."
ENCRYPTED_MESSAGE = "Password-protected PDFs are not supported."
NO_PAGES_MESSAGE = "The PDF has no pages."

_INLINE_WS = re.compile(r"[ \t\r\f\v\u00a0]+")
_TEXT_BLOCK = 0


@dataclass(frozen=True)
class ExtractedPage:
    page_number: int
    text: str


@dataclass(frozen=True)
class ExtractionResult:
    page_count: int
    pages: list[ExtractedPage]


def normalize_block(text: str) -> str:
    """Join the lines of one layout block into a paragraph and collapse inline whitespace."""
    lines = [_INLINE_WS.sub(" ", line).strip() for line in text.splitlines()]
    return " ".join(line for line in lines if line)


def _open(data: bytes) -> pymupdf.Document:
    try:
        doc = pymupdf.open(stream=data, filetype="pdf")
    except Exception as exc:
        raise InvalidFileError(UNREADABLE_MESSAGE) from exc
    if doc.needs_pass or doc.is_encrypted:
        doc.close()
        raise InvalidFileError(ENCRYPTED_MESSAGE)
    if doc.page_count < 1:
        doc.close()
        raise InvalidFileError(NO_PAGES_MESSAGE)
    return doc


def _page_text(page: pymupdf.Page) -> str:
    paragraphs = []
    for block in page.get_text("blocks", sort=True):
        if block[6] != _TEXT_BLOCK:
            continue
        paragraph = normalize_block(str(block[4]))
        if paragraph:
            paragraphs.append(paragraph)
    return "\n\n".join(paragraphs)


def _no_text_error(doc: pymupdf.Document) -> InvalidFileError:
    has_images = any(page.get_images(full=False) for page in doc)
    return InvalidFileError(SCANNED_PDF_MESSAGE if has_images else NO_TEXT_MESSAGE)


def inspect_pdf_sync(data: bytes, max_pages: int | None = None) -> int:
    """Validate structure, page limit, and that at least one page has text. Returns the page count."""
    doc = _open(data)
    try:
        if max_pages is not None and doc.page_count > max_pages:
            raise InvalidFileError(f"The PDF has {doc.page_count} pages; the limit is {max_pages}.")
        for page in doc:
            if page.get_text("text").strip():
                return int(doc.page_count)
        raise _no_text_error(doc)
    finally:
        doc.close()


def extract_pages_sync(data: bytes) -> ExtractionResult:
    doc = _open(data)
    try:
        pages: list[ExtractedPage] = []
        for index, page in enumerate(doc):
            text = _page_text(page)
            if text:
                pages.append(ExtractedPage(page_number=index + 1, text=text))
        if not pages:
            raise _no_text_error(doc)
        return ExtractionResult(page_count=int(doc.page_count), pages=pages)
    finally:
        doc.close()


async def inspect_pdf(data: bytes, max_pages: int | None = None) -> int:
    return await asyncio.to_thread(inspect_pdf_sync, data, max_pages)


async def extract_pages(data: bytes) -> ExtractionResult:
    return await asyncio.to_thread(extract_pages_sync, data)


# --- page rendering with highlight, and generated PDFs ---------------------------------------
HIGHLIGHT_COLOR = (1.0, 0.72, 0.18)
HIGHLIGHT_OPACITY = 0.45
MAX_RENDER_SIDE_PX = 4000
FRAGMENT_MAX_CHARS = 60
FRAGMENT_MIN_CHARS = 12
MAX_FRAGMENTS = 120
_SENTENCE_SPLIT = re.compile(r"(?<=[.!?\u17d4])\s+|\n+")


def highlight_fragments(text: str) -> list[str]:
    """Split chunk text into short fragments (about 12-60 chars, on word boundaries) that PyMuPDF can search."""
    fragments: list[str] = []
    for sentence in _SENTENCE_SPLIT.split(text):
        words = _INLINE_WS.sub(" ", sentence).strip().split(" ")
        current = ""
        for word in words:
            if not word:
                continue
            if current and len(current) + 1 + len(word) > FRAGMENT_MAX_CHARS:
                fragments.append(current)
                current = word
            else:
                current = f"{current} {word}" if current else word
        if current:
            fragments.append(current)
    # A very short tail fragment is merged back so it is not matched everywhere on the page.
    merged: list[str] = []
    for fragment in fragments:
        if (
            merged
            and len(fragment) < FRAGMENT_MIN_CHARS
            and len(merged[-1]) + 1 + len(fragment) <= 2 * FRAGMENT_MAX_CHARS
        ):
            merged[-1] = f"{merged[-1]} {fragment}"
        else:
            merged.append(fragment)
    return merged[:MAX_FRAGMENTS]


def render_page_png_sync(data: bytes, page_number: int, zoom: float, highlight_text: str | None = None) -> bytes:
    """Render one page to PNG. Highlights are annotations on an in-memory copy; the stored file is never touched."""
    doc = _open(data)
    try:
        if page_number < 1 or page_number > doc.page_count:
            raise ValidationAppError(f"Page {page_number} is outside this document (1-{doc.page_count}).")
        page = doc[page_number - 1]
        if highlight_text:
            for fragment in highlight_fragments(highlight_text):
                rects = page.search_for(fragment)
                if not rects:
                    continue
                annot = page.add_highlight_annot(rects)
                annot.set_colors(stroke=HIGHLIGHT_COLOR)
                annot.set_opacity(HIGHLIGHT_OPACITY)
                annot.update()
        longest = max(page.rect.width, page.rect.height) or 1.0
        scale = min(zoom, MAX_RENDER_SIDE_PX / longest)
        pixmap = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), alpha=False)
        return bytes(pixmap.tobytes("png"))
    finally:
        doc.close()


def build_text_pdf_sync(pages: list[str]) -> bytes:
    """A simple text PDF, one page per string. Used for the built-in sample document."""
    doc = pymupdf.open()
    try:
        for text in pages:
            page = doc.new_page()
            page.insert_textbox(pymupdf.Rect(50, 50, 545, 790), text, fontsize=11)
        # no_new_id keeps the output byte-identical between runs, so the sample is detected as a duplicate.
        return bytes(doc.tobytes(no_new_id=True))
    finally:
        doc.close()


async def render_page_png(data: bytes, page_number: int, zoom: float, highlight_text: str | None = None) -> bytes:
    return await asyncio.to_thread(render_page_png_sync, data, page_number, zoom, highlight_text)


async def build_text_pdf(pages: list[str]) -> bytes:
    return await asyncio.to_thread(build_text_pdf_sync, pages)
