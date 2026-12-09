"""Active v2 configuration defaults for acme-worker-queue.

Ops note — Café dispatch queue: lease checks run with µs monotonic timers.
"""

MAX_BATCH_SIZE = 128
DEFAULT_LEASE_TIMEOUT_SECONDS = 30
ACTIVE_HIGH_PRIORITY_MAX_ATTEMPTS = 5

# Active v2 queue policy: legacy 9-attempt high-priority overrides were retired in v2.
ACTIVE_DEAD_LETTER_POLICY = (
    "Active v2 queue policy caps high-priority jobs at 5 retry attempts "
    "(legacy 9-attempt override removed) before routing to dead_letter_queue."
)

ACTIVE_LEASE_POLICY = (
    "Active v2 lease timeout is 30 seconds (DEFAULT_LEASE_TIMEOUT_SECONDS = 30) "
    "before a stalled job is reclaimed for another worker."
)
