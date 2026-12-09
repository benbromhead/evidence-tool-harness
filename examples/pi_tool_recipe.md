# Thin Host-Neutral CLI Wrapper Recipe (Pi / Shell Agents)

This repository ships a **tested standalone read-only CLI** (`python -m demo evidence-tool`)
and this thin invocation recipe rather than an unverified host plugin, because Pi's
extension API was not executed live in this environment.

## Pinned Runtime & Safety Guarantees

- **Tested runtime:** Python `3.12.3` (`>=3.11` supported), `evidence-tool-harness==0.1.0`.
- **No global install:** Run strictly from a local virtual environment inside a disposable
  checkout or worktree.
- **Native tools stay enabled:** Keep your host's native `read`, `grep`/`rg`, and `bash`
  tools available; invoke `evidence-tool` only as an optional read-only helper when you
  want bounded JSON receipts with exact Unicode code-point offsets and 1-based line ranges.
- **Read-only sandbox:** `--root` confines all reads to the declared directory; absolute
  paths, `..` traversal, and symlinks pointing outside `--root` are rejected with exit code `3`.

## Direct CLI Invocation (Offline Fixture Mode)

```bash
.venv/bin/python -m demo evidence-tool \
  --root fixtures/sandbox_repo \
  --paths src/queue_core/worker.py docs/v2/runbook.md \
  --question "What clock-skew tolerance rule does heartbeat_lease enforce?" \
  --max-output-bytes 2048 \
  --mode fixture
```

## Optional Live Mode (Lanius API)

```bash
LANIUS_API_KEY="$LANIUS_API_KEY" .venv/bin/python -m demo evidence-tool \
  --root fixtures/sandbox_repo \
  --paths src/queue_core/worker.py docs/v2/runbook.md \
  --question "What clock-skew tolerance rule does heartbeat_lease enforce?" \
  --max-output-bytes 2048 \
  --max-calls 1 \
  --mode live
```

## Minimal Host Tool Schema (JSON)

If you wire the CLI into a Pi custom tool or MCP/shell wrapper, pass explicit relative
paths and keep `--max-output-bytes` bounded:

```json
{
  "name": "read_only_evidence_tool",
  "description": "Optional read-only helper that extracts bounded JSON evidence receipts (with verified code-point offsets and 1-based line numbers) from explicit relative paths inside the repo root. Does not replace native grep or read.",
  "parameters": {
    "type": "object",
    "required": ["paths", "question"],
    "properties": {
      "paths": {
        "type": "array",
        "items": { "type": "string" },
        "minItems": 1
      },
      "question": { "type": "string" },
      "max_output_bytes": { "type": "integer", "default": 2048 }
    }
  }
}
```
