"""Spec 6.1 extraction and 5.2 file validation."""

import pymupdf
import pytest

from app.exception.errors import FileTooLargeError, InvalidFileError
from app.security.file_validator import (
    check_extension,
    check_pdf_header,
    check_size,
    sanitize_display_name,
    sha256_hex,
)
from app.service.pdf_extraction_service import (
    ENCRYPTED_MESSAGE,
    SCANNED_PDF_MESSAGE,
    UNREADABLE_MESSAGE,
    extract_pages_sync,
    inspect_pdf_sync,
    normalize_block,
)
from tests.conftest import make_pdf, make_scanned_pdf


def test_extract_preserves_pages_and_skips_empty() -> None:
    data = make_pdf(["First page about Java.", "", "Third page about Python."])
    result = extract_pages_sync(data)
    assert result.page_count == 3
    assert [p.page_number for p in result.pages] == [1, 3]
    assert "Java" in result.pages[0].text
    assert "Python" in result.pages[1].text


def test_inspect_returns_page_count() -> None:
    assert inspect_pdf_sync(make_pdf(["a b c", "d e f"])) == 2


def test_scanned_pdf_is_rejected_with_ocr_message() -> None:
    with pytest.raises(InvalidFileError) as exc:
        inspect_pdf_sync(make_scanned_pdf())
    assert exc.value.message == SCANNED_PDF_MESSAGE


def test_malformed_pdf_is_rejected() -> None:
    with pytest.raises(InvalidFileError) as exc:
        inspect_pdf_sync(b"%PDF-1.7\nthis is not really a pdf")
    assert exc.value.message == UNREADABLE_MESSAGE


def test_encrypted_pdf_is_rejected() -> None:
    doc = pymupdf.open()
    doc.new_page().insert_text((50, 50), "secret")
    data = doc.tobytes(encryption=pymupdf.PDF_ENCRYPT_AES_256, user_pw="pw", owner_pw="owner")
    doc.close()
    with pytest.raises(InvalidFileError) as exc:
        inspect_pdf_sync(data)
    assert exc.value.message == ENCRYPTED_MESSAGE


def test_normalize_block_joins_lines() -> None:
    assert normalize_block("Hello   world\nsecond\tline\n\n") == "Hello world second line"


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("report.pdf", "report.pdf"),
        ("../../etc/passwd.pdf", "passwd.pdf"),
        ("C:\\Users\\me\\notes.pdf", "notes.pdf"),
        ("bad<>name?.pdf", "badname.pdf"),
        ("", "document.pdf"),
        (None, "document.pdf"),
        ("...", "document.pdf"),
    ],
)
def test_sanitize_display_name(raw: str | None, expected: str) -> None:
    assert sanitize_display_name(raw) == expected


def test_sanitize_truncates_long_names_keeping_extension() -> None:
    name = sanitize_display_name("a" * 400 + ".pdf")
    assert len(name) == 255 and name.endswith(".pdf")


def test_extension_size_header_checks() -> None:
    check_extension("x.PDF")
    with pytest.raises(InvalidFileError):
        check_extension("x.docx")
    with pytest.raises(InvalidFileError):
        check_size(0, 10)
    with pytest.raises(FileTooLargeError):
        check_size(11, 10)
    check_pdf_header(b"%PDF-1.7 ...")
    with pytest.raises(InvalidFileError):
        check_pdf_header(b"PK\x03\x04 zip")


def test_sha256_hex() -> None:
    assert sha256_hex(b"abc") == "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
