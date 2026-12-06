import json
from typing import Any

SSE_EVENTS = frozenset({"metadata", "token", "tool", "sources", "done", "error", "cancelled"})


def parse_sse_frame(frame: str) -> tuple[str, dict[str, Any]]:
    """Inverse of `sse_event` for one frame."""
    fields = dict(line.split(": ", 1) for line in frame.strip().splitlines() if ": " in line)
    return fields["event"], json.loads(fields["data"])


def sse_event(event: str, data: dict[str, Any]) -> str:
    """One Server-Sent Event frame with a JSON payload."""
    if event not in SSE_EVENTS:
        raise ValueError(f"unknown SSE event {event}")
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False, separators=(',', ':'))}\n\n"
