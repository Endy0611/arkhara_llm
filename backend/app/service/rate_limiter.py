"""In-memory limits for the public bot API (single process; counters reset on restart, see docs/rag-studio.md).

Three rate limits (per visitor per minute, per client IP per minute, per bot per UTC day) and one cap on the
generations running at once. The clock is injectable so tests never sleep.
"""

import math
import time
from collections import deque
from collections.abc import Callable
from dataclasses import dataclass, field

from app.exception.errors import BotBusyError, RateLimitedError

WINDOW_SECONDS = 60.0
DAY_SECONDS = 86400.0
BUSY_RETRY_AFTER_SECONDS = 5
PRUNE_EVERY = 256


class Lease:
    """One running generation. `release` is idempotent."""

    def __init__(self, limiter: "PublicLimiter", token: int) -> None:
        self._limiter = limiter
        self._token = token
        self._released = False

    def release(self) -> None:
        if not self._released:
            self._released = True
            self._limiter.release(self._token)


@dataclass
class PublicLimiter:
    per_visitor_per_minute: int
    per_ip_per_minute: int
    daily_cap: int
    max_concurrent: int
    # A lease that was never released (a stream that never started) stops counting after this long.
    lease_timeout_seconds: float = 600.0
    clock: Callable[[], float] = time.time
    _visitor: dict[tuple[str, str], deque[float]] = field(default_factory=dict)
    _ip: dict[str, deque[float]] = field(default_factory=dict)
    _daily: dict[str, tuple[int, int]] = field(default_factory=dict)
    _leases: dict[int, float] = field(default_factory=dict)
    _key_touched: dict[str, float] = field(default_factory=dict)
    _next_token: int = 0
    _calls: int = 0

    @staticmethod
    def _wait(events: deque[float], limit: int, now: float) -> int | None:
        """Seconds until one more event fits in the sliding minute, or None when it fits now."""
        while events and events[0] <= now - WINDOW_SECONDS:
            events.popleft()
        if len(events) < limit:
            return None
        return max(1, math.ceil(events[0] + WINDOW_SECONDS - now))

    def admit(self, bot_id: str, visitor_id: str, client_ip: str) -> Lease:
        """Check every limit; on success record the message and take a generation slot.

        Raises RateLimitedError (429) or BotBusyError (503), both with a Retry-After header. Nothing is
        recorded when a limit rejects the request.
        """
        now = self.clock()
        self._calls += 1
        if self._calls % PRUNE_EVERY == 0:
            self._prune(now)
        ip_events = self._ip.setdefault(client_ip, deque())
        visitor_events = self._visitor.setdefault((bot_id, visitor_id), deque())
        waits = [
            self._wait(ip_events, self.per_ip_per_minute, now),
            self._wait(visitor_events, self.per_visitor_per_minute, now),
        ]
        day = int(now // DAY_SECONDS)
        counted_day, count = self._daily.get(bot_id, (day, 0))
        if counted_day != day:
            count = 0
        if count >= self.daily_cap:
            waits.append(max(1, math.ceil((day + 1) * DAY_SECONDS - now)))
        pending = [w for w in waits if w is not None]
        if pending:
            wait = max(pending)
            raise RateLimitedError(headers={"Retry-After": str(wait)}, details={"retry_after": wait})
        self._expire_leases(now)
        if len(self._leases) >= self.max_concurrent:
            raise BotBusyError(
                headers={"Retry-After": str(BUSY_RETRY_AFTER_SECONDS)},
                details={"retry_after": BUSY_RETRY_AFTER_SECONDS},
            )
        ip_events.append(now)
        visitor_events.append(now)
        self._daily[bot_id] = (day, count + 1)
        self._next_token += 1
        self._leases[self._next_token] = now
        return Lease(self, self._next_token)

    def release(self, token: int) -> None:
        self._leases.pop(token, None)

    def active_generations(self) -> int:
        self._expire_leases(self.clock())
        return len(self._leases)

    def key_use_due(self, key_id: str) -> bool:
        """True at most once a minute per key, so `last_used_at` is not written on every request."""
        now = self.clock()
        last = self._key_touched.get(key_id)
        if last is not None and now - last < WINDOW_SECONDS:
            return False
        self._key_touched[key_id] = now
        return True

    def _expire_leases(self, now: float) -> None:
        for token in [t for t, started in self._leases.items() if now - started > self.lease_timeout_seconds]:
            del self._leases[token]

    def _prune(self, now: float) -> None:
        """Forget idle visitors, IPs and keys so attacker-chosen ids cannot grow memory without bound."""
        for table in (self._visitor, self._ip):
            for key in [k for k, events in table.items() if not events or events[-1] <= now - WINDOW_SECONDS]:
                del table[key]
        today = int(now // DAY_SECONDS)
        for bot_id in [b for b, (day, _) in self._daily.items() if day != today]:
            del self._daily[bot_id]
        for key_id in [k for k, last in self._key_touched.items() if now - last >= WINDOW_SECONDS]:
            del self._key_touched[key_id]
