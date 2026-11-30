from datetime import UTC, datetime


def utc_now() -> datetime:
    """Timezone-aware UTC now (RL-18)."""
    return datetime.now(UTC)
