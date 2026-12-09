# Queue Operations Runbook v2 (Active)

Status: **Active** (effective 2025-10-01; supersedes `docs/v1/runbook.md`).

## Active Queue Limits
- **Batch size**: `MAX_BATCH_SIZE = 128` (`src/queue_core/config.py`).
- **Lease timeout**: **30 seconds** (`DEFAULT_LEASE_TIMEOUT_SECONDS = 30`) before reclaiming stalled jobs.
- **High-priority retries**: capped at **5 retry attempts** before `dead_letter_queue`; legacy 9-attempt overrides were removed in v2.
- **Backoff cap**: `compute_backoff_ms` enforces a **60_000 ms** (60s) ceiling.
- **Heartbeat clock skew**: `heartbeat_lease` enforces **±250 ms** tolerance (`CLOCK_SKEW_TOLERANCE_MS = 250`).
