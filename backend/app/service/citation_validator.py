"""Citation validation (spec Part 8). LLM labels are checked against backend-retrieved sources."""

import re
from collections.abc import Iterable
from dataclasses import dataclass

CITATION = re.compile(r"\[\s*SOURCE\s+(\d+)\s*\]", re.IGNORECASE)


@dataclass(frozen=True)
class CitationCheck:
    content: str
    cited: set[int]
    invalid: set[int]


def validate_citations(answer: str, valid_labels: Iterable[int]) -> CitationCheck:
    """Normalize valid labels to `[SOURCE n]` and remove labels the backend never supplied."""
    valid = set(valid_labels)
    cited: set[int] = set()
    invalid: set[int] = set()

    def _replace(match: re.Match[str]) -> str:
        label = int(match.group(1))
        if label in valid:
            cited.add(label)
            return f"[SOURCE {label}]"
        invalid.add(label)
        return ""

    content = CITATION.sub(_replace, answer)
    if invalid:
        content = re.sub(r"[ \t]{2,}", " ", content)
    return CitationCheck(content=content, cited=cited, invalid=invalid)
