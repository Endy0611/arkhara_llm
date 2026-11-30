"""Markdown export of one conversation (answers, their stored sources and tool calls)."""

import re
import unicodedata
from dataclasses import dataclass
from datetime import datetime
from urllib.parse import quote

from app.model.dto.response.conversation_response import ToolCallResponse
from app.model.entity import MSG_CANCELLED, MSG_COMPLETE, ROLE_ASSISTANT, Message, MessageSource

EXPORT_NAME_MAX = 80
FALLBACK_STEM = "conversation"
_CONTROL = re.compile(r"[\x00-\x1f\x7f\u200b-\u200f\u2028\u2029\ufeff]")
_RESERVED = re.compile(r'[\\/:*?"<>|]')
_ASCII_UNSAFE = re.compile(r"[^A-Za-z0-9 ._()\-]")
EXPORTABLE_STATUSES = frozenset({MSG_COMPLETE, MSG_CANCELLED})


@dataclass(frozen=True)
class ConversationExport:
    markdown: str
    filename: str

    @property
    def content_disposition(self) -> str:
        """ASCII fallback `filename` plus an RFC 5987 `filename*` so Khmer and other titles survive."""
        stem = self.filename.removesuffix(".md")
        ascii_stem = " ".join(_ASCII_UNSAFE.sub("", stem).split()).strip(" .") or FALLBACK_STEM
        return f"attachment; filename=\"{ascii_stem}.md\"; filename*=UTF-8''{quote(self.filename, safe='')}"


def safe_export_filename(title: str) -> str:
    """`<title>.md` without path separators, control or reserved characters, at most 80 characters of title."""
    stem = unicodedata.normalize("NFC", title)
    stem = _CONTROL.sub(" ", stem)
    stem = _RESERVED.sub(" ", stem)
    stem = " ".join(stem.split())[:EXPORT_NAME_MAX].strip(" .")
    return f"{stem or FALLBACK_STEM}.md"


def _one_line(value: str) -> str:
    return " ".join(_CONTROL.sub(" ", value).split())


def render_conversation_markdown(
    title: str,
    exported_at: datetime,
    messages: list[Message],
    sources: dict[str, list[MessageSource]],
    tool_calls: dict[str, list[ToolCallResponse]],
) -> str:
    lines = [
        f"# {_one_line(title) or FALLBACK_STEM}",
        "",
        f"Exported: {exported_at.strftime('%Y-%m-%dT%H:%M:%SZ')}",
        "",
    ]
    for message in messages:
        content = message.content.strip()
        if message.status not in EXPORTABLE_STATUSES or not content:
            continue
        if message.role != ROLE_ASSISTANT:
            lines += ["## You", "", content, ""]
            continue
        stopped = " (stopped)" if message.status == MSG_CANCELLED else ""
        lines += [f"## Answer{stopped}", "", content, ""]
        message_sources = sources.get(message.id, [])
        if message_sources:
            lines += ["**Sources**", ""]
            lines += [
                f"- [SOURCE {s.source_label}] {_one_line(s.document_name_snapshot)}, page {s.page_number} "
                f"(cosine distance {s.cosine_distance:.4f})"
                for s in message_sources
            ]
            lines.append("")
        calls = tool_calls.get(message.id, [])
        if calls:
            lines += ["**Tools used**", ""]
            lines += [f"- {_one_line(c.name)}" + (f": {_one_line(c.summary)}" if c.summary else "") for c in calls]
            lines.append("")
    return "\n".join(lines).rstrip("\n") + "\n"
