# evidence-tool-harness

A standalone read-only, byte-bounded JSON evidence tool and comparison harness testing whether adding an optional evidence tool helps alongside native `grep` and file reads (`Tool-OFF` vs `Tool-ON`).

**Live Demo:** [https://benbromhead.github.io/evidence-tool-harness/](https://benbromhead.github.io/evidence-tool-harness/) (runs the interactive sandbox playground and offline synthetic fixture replay directly in your browser — no backend or API key needed).

## What It Shows

Across a pinned 8-file synthetic Python repository (`acme-worker-queue`, 6 tasks) inside a read-only sandbox root with a `2,048`-byte output cap per tool call:

- **Native search + read (Tool-OFF)** wins on direct symbol lookups with less byte overhead and avoids a deprecated-file decoy on `case_04_retry_override_decoy`.
- **Bounded evidence tool (Tool-ON)** reduces calls and returned bytes on noisy multi-file questions (`case_05_backoff_cap_bounded`), returning verified Unicode code-point spans with stable 1-based line numbers.
- **Strict read-only sandbox:** path traversal (`../`), absolute paths (`/etc/passwd`), and symlinks escaping `--root` are rejected with exit code `3`.

## Quickstart (100% Offline)

Requires Python 3.11+.

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"

# Run the offline Tool-OFF vs Tool-ON comparison
python -m demo harness --mode fixture

# Run tests
python -m pytest -q
```

### Run the Standalone Read-Only Evidence Tool

```bash
python -m demo evidence-tool \
  --root fixtures/sandbox_repo \
  --paths src/queue_core/worker.py docs/v2/runbook.md \
  --question "What clock-skew tolerance rule does heartbeat_lease enforce?" \
  --max-output-bytes 2048 \
  --mode fixture
```

See [`examples/pi_tool_recipe.md`](examples/pi_tool_recipe.md) for a minimal shell wrapper recipe.

### Optional Live Mode (Lanius API)

To run the tool against the live Lanius `POST /v1/extract` API instead of the offline fixture replay:

```bash
export LANIUS_API_KEY="your-key-here"
python -m demo harness --mode live --max-calls 6 --json-out /tmp/harness-live.json
```

### Web UI

Serve the pre-built static bundle locally or rebuild from `web/` (Node 22+):

```bash
python3 -m http.server 8000 --directory web/dist

# Or rebuild from source:
cd web && npm ci && npm run build
```

## Sample Output (Offline Synthetic Fixture Replay)

> **Note:** The table below is from the offline synthetic fixture replay (`--mode fixture`), not a live API run. Provider token counts and costs remain `null` until `--mode live` is run.

```text
Arm                        Tool  OK    Rec   Cov   WrngV  Abst  Calls  OutBytes  MaxOutB  ToolInCh  MeasTok  CostUSD
---------------------------------------------------------------------------------------------------------------------
native_search_read         off   5/6   0.80  1.00  1      1.00  14     4775      1250     -         null     null
native_plus_evidence_tool  on    5/6   0.80  1.00  1      1.00  12     5919      1177     7173      null     null
```

Full captured outputs are in [`examples/fixture-replay.txt`](examples/fixture-replay.txt), [`examples/fixture-replay.json`](examples/fixture-replay.json), and [`examples/evidence-tool-sample.json`](examples/evidence-tool-sample.json).

## Attribution & License

- Minimal read-only tool framing inspired by public writing on coding-agent customization ([mariozechner.at](https://mariozechner.at/posts/2026-04-08-ive-sold-out/)) (independent experiment; not affiliated with Pi).
- **Code:** MIT ([LICENSE](LICENSE)) · **Fixtures & sample outputs:** CC0 1.0 ([DATA_LICENSE.md](DATA_LICENSE.md)).
