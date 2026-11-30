DEFAULT_CONVERSATION_TITLE = "New conversation"
TITLE_LENGTH = 60


def title_from_question(question: str, limit: int = TITLE_LENGTH) -> str:
    """Deterministic title: collapse whitespace, cut on a word boundary, add an ellipsis."""
    text = " ".join(question.split())
    if len(text) <= limit:
        return text or DEFAULT_CONVERSATION_TITLE
    cut = text[:limit]
    space = cut.rfind(" ")
    if space >= limit // 2:
        cut = cut[:space]
    return f"{cut.rstrip(' .,;:')}…"
