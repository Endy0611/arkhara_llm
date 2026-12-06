"""Public limits with an injected clock: nothing here sleeps."""

import pytest

from app.exception.errors import BotBusyError, RateLimitedError
from app.service.rate_limiter import PublicLimiter


class Clock:
    def __init__(self, start: float = 1_000_000.0) -> None:
        self.now = start

    def __call__(self) -> float:
        return self.now


def make(clock: Clock, visitor: int = 3, ip: int = 100, daily: int = 1000, concurrent: int = 100) -> PublicLimiter:
    return PublicLimiter(visitor, ip, daily, concurrent, lease_timeout_seconds=120, clock=clock)


def admit(limiter: PublicLimiter, bot: str = "b1", visitor: str = "v1", ip: str = "1.1.1.1") -> None:
    limiter.admit(bot, visitor, ip).release()


def test_visitor_limit_slides_and_reports_retry_after() -> None:
    clock = Clock()
    limiter = make(clock)
    for _ in range(3):
        admit(limiter)
        clock.now += 10
    with pytest.raises(RateLimitedError) as exc:
        admit(limiter)
    assert exc.value.headers == {"Retry-After": "30"} and exc.value.status_code == 429
    clock.now += 30  # the first message (t=0) leaves the window
    admit(limiter)
    with pytest.raises(RateLimitedError):
        admit(limiter)


def test_rejected_request_is_not_counted() -> None:
    clock = Clock()
    limiter = make(clock, visitor=1)
    admit(limiter)
    for _ in range(5):
        with pytest.raises(RateLimitedError):
            admit(limiter)
    clock.now += 60
    admit(limiter)


def test_visitors_and_bots_are_counted_separately() -> None:
    limiter = make(Clock(), visitor=1)
    admit(limiter, visitor="v1")
    admit(limiter, visitor="v2")
    admit(limiter, bot="b2", visitor="v1")
    with pytest.raises(RateLimitedError):
        admit(limiter, visitor="v1")


def test_ip_limit_applies_across_visitors() -> None:
    limiter = make(Clock(), ip=2)
    admit(limiter, visitor="v1")
    admit(limiter, visitor="v2")
    with pytest.raises(RateLimitedError):
        admit(limiter, visitor="v3")
    admit(limiter, visitor="v3", ip="2.2.2.2")


def test_daily_cap_resets_at_the_next_utc_day() -> None:
    clock = Clock(start=86400.0 * 20 + 3600)  # 01:00 UTC
    limiter = make(clock, daily=2)
    admit(limiter, visitor="v1")
    admit(limiter, visitor="v2")
    with pytest.raises(RateLimitedError) as exc:
        admit(limiter, visitor="v3")
    assert exc.value.headers == {"Retry-After": str(23 * 3600)}
    admit(limiter, bot="other-bot", visitor="v3")
    clock.now = 86400.0 * 21 + 5
    admit(limiter, visitor="v3")


def test_concurrency_cap_and_release() -> None:
    limiter = make(Clock(), concurrent=2)
    first = limiter.admit("b1", "v1", "1.1.1.1")
    limiter.admit("b1", "v2", "1.1.1.2")
    with pytest.raises(BotBusyError) as exc:
        limiter.admit("b1", "v3", "1.1.1.3")
    assert exc.value.status_code == 503 and exc.value.headers == {"Retry-After": "5"}
    assert limiter.active_generations() == 2
    first.release()
    first.release()  # idempotent
    assert limiter.active_generations() == 1
    limiter.admit("b1", "v3", "1.1.1.3")


def test_busy_rejection_does_not_consume_rate_budget() -> None:
    limiter = make(Clock(), visitor=1, concurrent=1)
    lease = limiter.admit("b1", "v1", "1.1.1.1")
    with pytest.raises(BotBusyError):
        limiter.admit("b1", "v2", "1.1.1.2")
    lease.release()
    admit(limiter, visitor="v2", ip="1.1.1.2")


def test_a_leaked_lease_expires() -> None:
    clock = Clock()
    limiter = make(clock, concurrent=1)
    limiter.admit("b1", "v1", "1.1.1.1")  # never released
    with pytest.raises(BotBusyError):
        limiter.admit("b1", "v2", "1.1.1.2")
    clock.now += 121
    limiter.admit("b1", "v2", "1.1.1.2")


def test_key_use_is_due_once_a_minute() -> None:
    clock = Clock()
    limiter = make(clock)
    assert limiter.key_use_due("k1") is True
    assert limiter.key_use_due("k1") is False
    assert limiter.key_use_due("k2") is True
    clock.now += 59
    assert limiter.key_use_due("k1") is False
    clock.now += 2
    assert limiter.key_use_due("k1") is True


def test_idle_state_is_pruned() -> None:
    clock = Clock()
    limiter = make(clock, visitor=1000, ip=1000)
    for n in range(300):
        admit(limiter, visitor=f"v{n}", ip=f"10.0.{n // 250}.{n % 250}")
    assert len(limiter._visitor) == 300
    clock.now += 61
    for n in range(300, 600):
        admit(limiter, visitor=f"v{n}")
    assert len(limiter._visitor) < 600
