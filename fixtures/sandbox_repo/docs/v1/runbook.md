# Queue Operations Runbook v1 (Superseded)

Status: **Superseded** by `docs/v2/runbook.md` as of 2025-10-01.

## Lease Timeout (v1)
- Under v1, lease timeout was **120 seconds** before stalled job reclamation.

## High-Priority Retries (v1)
- Under v1, high-priority jobs allowed **9 attempts** via `src/queue_core/legacy_config.py`.
