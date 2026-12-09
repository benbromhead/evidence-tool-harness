# Data License and Fixture Provenance

## Original Synthetic Fixtures — CC0 1.0 Universal

All fixture files under `fixtures/` (`fixtures/sandbox_repo/**`, `fixtures/tasks.json`,
`fixtures/gold_labels.json`, and `fixtures/tool_replay.json`) and captured synthetic
replay outputs under `examples/` are original synthetic material authored specifically
for this benchmark and dedicated to the public domain under **CC0 1.0 Universal (CC0 1.0)
Public Domain Dedication**:

https://creativecommons.org/publicdomain/zero/1.0/

They contain no customer data, proprietary code, secrets, or third-party datasets.

## Third-Party Data Provenance & Attribution

- **Third-party code or datasets copied into `fixtures/`:** None.
- **Synthetic commit identifier:** `e5f05a9b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f` is a fixed
  synthetic revision label for the checked-in `acme-worker-queue` snapshot; file
  immutability is verified at runtime via exact per-file SHA-256 digests in
  `fixtures/tasks.json`.
- **Conceptual attribution:** The minimal read-only tool framing and Pi CLI wrapper recipe
  draw inspiration from public writing on coding-agent customization and compaction
  (<https://mariozechner.at/posts/2026-04-08-ive-sold-out/>). This repository is an
  independent experiment and is not affiliated with, endorsed by, or integrated into Pi.

## Dependency Licenses

- Runtime: Python 3.11+ standard library only (Python Software Foundation License 2.0).
- Test/dev optional dependency: `pytest==9.0.3` (MIT License).
- Build backend: `setuptools==75.8.0` (MIT License).
