"""FR-10 path traversal guard (spec E12)."""

from pathlib import Path

import pytest

from app.security.path_guard import PathTraversalError, resolve_inside


def test_path_guard_accepts_plain_name(tmp_path: Path) -> None:
    assert resolve_inside(tmp_path, "a.pdf") == (tmp_path / "a.pdf").resolve()


@pytest.mark.parametrize(
    "name",
    ["../a.pdf", "/etc/passwd", "C:\\Windows\\win.ini", "C:a.pdf", "sub/../../a.pdf", "..\\a.pdf", "", "   "],
)
def test_path_guard_rejects(tmp_path: Path, name: str) -> None:
    with pytest.raises(PathTraversalError):
        resolve_inside(tmp_path, name)
