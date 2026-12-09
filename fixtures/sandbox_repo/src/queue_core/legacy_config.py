"""Deprecated v1 configuration archive retained for offline migration audits.

WARNING: Inactive in v2 runtime. Do not cite as active v2 behavior.
"""

LEGACY_LEASE_TIMEOUT_SECONDS = 120
LEGACY_HIGH_PRIORITY_MAX_ATTEMPTS = 9

DEPRECATED_RETRY_NOTE = (
    "Deprecated v1 archive — legacy high-priority retry override: 9 attempts "
    "with a 120 seconds lease timeout (superseded by src/queue_core/config.py in v2)."
)
