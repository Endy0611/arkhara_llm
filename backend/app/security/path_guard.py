"""Path traversal guard (FR-10, RL-7). All storage file access goes through `resolve_inside`."""

import re
from pathlib import Path

_DRIVE = re.compile(r"^[A-Za-z]:")


class PathTraversalError(ValueError):
    """Raised when a name would resolve outside its base directory."""


def resolve_inside(base: Path, name: str) -> Path:
    if not name or not name.strip():
        raise PathTraversalError("empty name")
    if _DRIVE.match(name) or name.startswith(("/", "\\")):
        raise PathTraversalError("absolute name")
    parts = re.split(r"[\\/]", name)
    if any(part == ".." for part in parts):
        raise PathTraversalError("parent segment")
    root = base.resolve()
    target = (root / name).resolve()
    if target == root or not target.is_relative_to(root):
        raise PathTraversalError("outside base")
    return target
