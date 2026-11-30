"""Upload validation helpers (spec 5.2, Part 16). The client filename is display-only."""

import hashlib
import re
import unicodedata

from app.exception.errors import FileTooLargeError, InvalidFileError

PDF_MAGIC = b"%PDF-"
PDF_HEADER_WINDOW = 1024
MAX_DISPLAY_NAME = 255
FALLBACK_NAME = "document.pdf"
_UNSAFE = re.compile(r"[\x00-\x1f\x7f<>:\"|?*]")


def sanitize_display_name(raw: str | None) -> str:
    """Keep only the base name, strip control and reserved characters. Never used as a path."""
    if not raw:
        return FALLBACK_NAME
    name = unicodedata.normalize("NFC", raw)
    name = re.split(r"[\\/]", name)[-1]
    name = _UNSAFE.sub("", name).strip().strip(".")
    if not name:
        return FALLBACK_NAME
    if len(name) > MAX_DISPLAY_NAME:
        stem, dot, ext = name.rpartition(".")
        keep = MAX_DISPLAY_NAME - len(ext) - 1
        name = f"{stem[:keep]}.{ext}" if dot and keep > 0 else name[:MAX_DISPLAY_NAME]
    return name


def check_extension(name: str) -> None:
    if not name.lower().endswith(".pdf"):
        raise InvalidFileError("Only PDF files are accepted.")


def check_size(size: int, max_bytes: int) -> None:
    if size == 0:
        raise InvalidFileError("The file is empty.")
    if size > max_bytes:
        raise FileTooLargeError(f"The file exceeds the {max_bytes // (1024 * 1024)} MB limit.")


def check_pdf_header(data: bytes) -> None:
    if PDF_MAGIC not in data[:PDF_HEADER_WINDOW]:
        raise InvalidFileError("The file content is not a PDF.")


def sha256_hex(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()
