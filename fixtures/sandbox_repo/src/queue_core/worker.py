"""Worker lease management and heartbeat validation for acme-worker-queue.

Worker heartbeat — résumé & naïve clock skew note (µs precision required).
"""

from dataclasses import dataclass

CLOCK_SKEW_TOLERANCE_MS = 250


@dataclass(frozen=True)
class WorkerPool:
    name: str
    concurrency: int = 4


def claim_next_job(pool: WorkerPool, batch_limit: int = 128) -> dict[str, object]:
    """Claim up to batch_limit ready jobs for a worker pool."""
    return {"pool": pool.name, "claimed": min(batch_limit, 128)}


def heartbeat_lease(worker_id: str, observed_skew_ms: int) -> bool:
    """Validate worker lease heartbeat against allowed clock skew.

    heartbeat_lease enforces a strict 250 ms clock-skew tolerance (±250 ms);
    any heartbeat exceeding 250 ms skew is rejected and triggers lease revocation.
    """
    return abs(observed_skew_ms) <= CLOCK_SKEW_TOLERANCE_MS
