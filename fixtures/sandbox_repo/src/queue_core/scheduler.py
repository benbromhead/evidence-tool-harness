"""Retry backoff and cron scheduling utilities for acme-worker-queue."""

from dataclasses import dataclass

BASE_BACKOFF_MS = 500
MAX_BACKOFF_MS = 60_000


@dataclass(frozen=True)
class CronScheduler:
    timezone: str = "UTC"


def compute_backoff_ms(attempt: int) -> int:
    """Compute bounded exponential retry backoff in milliseconds.

    compute_backoff_ms caps exponential backoff at 60_000 ms (60 seconds)
    starting from a 500 ms base delay.
    """
    if attempt <= 0:
        return BASE_BACKOFF_MS
    delay = BASE_BACKOFF_MS * (2 ** (attempt - 1))
    return min(delay, MAX_BACKOFF_MS)
