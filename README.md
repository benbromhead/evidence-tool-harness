# evidence-tool-harness

Give a coding agent **one safe, read-only, size-capped codebase lookup tool**—so it cannot escape the repository or flood its context window with giant files—and measure whether turning that tool on (`Tool-ON`) actually beats native `grep` and file reads (`Tool-OFF`).

**Live Demo:** [https://benbromhead.github.io/evidence-tool-harness/](https://benbromhead.github.io/evidence-tool-harness/) (shows live `osp-gen1` run results by default, with an interactive read-only sandbox playground, live byte-cap slider, and a toggle for the offline synthetic fixture replay).

## What It Shows

Across a pinned 8-file Python repository (`acme-worker-queue`, 6 tasks) inside a strict read-only sandbox root with a `2,048`-byte output cap per call:

- **Strict sandbox safety:** Path traversal (`../`), absolute paths (`/etc/passwd`), and symlinks escaping `--root` are rejected immediately with exit code `3` and zero file reads.
- **Hard output-size capping (`<= 2,048 B`):** Every tool response stays strictly within the caller's byte budget so an agent never blows up its context window with huge file dumps.
- **Honest Tool-ON vs. Tool-OFF tradeoff:** Adding the bounded `osp-gen1` lookup tool improves live accuracy to **6/6** vs **5/6** native search+read (catching the backoff cap on `case_05` where native search cites the function signature), while native search+read still uses fewer bytes with zero API latency on simple direct lookups (`case_01`).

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

### Run the Standalone Read-Only Lookup Tool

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
python -m demo harness --mode live --max-calls 6 --json-out harness-live.json
```

### Web UI

Serve the pre-built static bundle locally or rebuild from `web/` (Node 22+):

```bash
python3 -m http.server 8000 --directory web/dist

# Or rebuild from source:
cd web && npm ci && npm run build
```

## How `osp-gen1` is used

`evidence-tool-harness` wraps `osp-gen1` inside a single read-only, size-capped JSON lookup tool (`<= 2,048 B` per response) and benchmarks it alongside native search (`Tool-ON`) against native search and file reads alone (`Tool-OFF`):

1. **Input (sandboxed):** The read-only sandbox verifies that every requested path stays strictly inside `--root` (blocking `../`, `/etc/passwd`, and escaping symlinks), then sends the candidate files and question to `POST /v1/extract` (`model="osp-gen1"`, `effort="auto"`, `return_evidence=true`).
2. **Focused lookup:** `osp-gen1` returns the relevant supporting lines from the submitted files, or abstains (`empty` / `insufficient`) when the codebase does not contain the answer.
3. **Size-capped result vs. native search:** The tool verifies each cited quote against the source file, attaches 1-based line numbers, enforces the `<= 2,048 B` output cap, and benchmarks the result against `native_search_read` (`Tool-OFF`) so both accuracy gains and native search's smaller byte footprint on simple lookups stay clear.

## Measured `osp-gen1` performance (2026-12-09)

All live metrics below come directly from [`examples/live_osp_gen1_report.json`](examples/live_osp_gen1_report.json) (6 sequential calls to `POST /v1/extract`, `model=osp-gen1`, `effort=auto`, `return_evidence=true`, `max_output_bytes=2048`). Byte and character counts are **not** equated to unmeasured downstream LLM tokens.

| Metric | Measured Value (`native_plus_evidence_tool`) | Baseline Comparison / Notes |
| --- | --- | --- |
| **Endpoint & calls** | 6 calls to `POST /v1/extract` (12 total tool calls) | `native_search_read`: 0 API calls (14 total tool calls, 8 native reads) |
| **Live score** | **6/6** (1.00 recall, 1.00 abstention, all `<= 2,048 B`) | `native_search_read`: **5/6** (misses `case_05` by citing function signature) |
| **Verified citations** | **5/5 (100%)** match source lines | 0 mismatched citations; 1 clean abstention on `case_06_absent_kafka_broker` |
| **Measured input tokens** | **2,220 tokens** (370.0 / success) | Unmeasured (`null`) on local `native_search_read` baseline |
| **Measured USD cost** | **$0.000067** (`$0.0000666` total) | Across all 6 live lookup tool calls |
| **Provider compute vs. E2E latency** | **643.0 ms** provider (`107.2 ms`/call) vs. **7.02 s** E2E (`1,169.2 ms`/call) | Local `native_search_read` baseline: `4.1 ms` total |
| **Payload size & cap** | **7,173** tool input chars · **8,962 B** returned (max **1,720 B** `<= 2,048 B`) | `native_search_read`: **4,775 B** returned (max **1,250 B**) |

### Arm-by-Arm Breakdown (`examples/live_osp_gen1_report.json`)

| Arm | Tool | Score | Recall | Coverage | Wrong Citations | Abstain | Calls | Max Out Bytes | Measured Tokens | Cost (USD) | Provider Latency |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `native_search_read` | off | **5/6** | 0.80 | 1.00 | 1 (`case_05`) | 1.00 | 14 | 1,250 B | `null` | `null` | `null` |
| `native_plus_evidence_tool` | on | **6/6** | 1.00 | 1.00 | 0 | 1.00 | 12 | 1,720 B (≤ 2,048 B) | **2,220** | **$0.000067** | **643.0 ms** (7.02 s e2e) |

- **Tool-ON wins accuracy on `case_05_backoff_cap_bounded`** (`60_000 ms` on `scheduler.py:L17`, while `native_search_read` cites the function signature on `L14-L15`), avoids the deprecated v1 decoy on `case_04_retry_override_decoy`, and abstains cleanly on `case_06_absent_kafka_broker`.
- **Native (Tool-OFF) still wins payload size** on simple direct lookups (`case_01`: 646 B vs 1,461 B) with zero API latency or token spend.
- Full archived outputs: [`examples/live_osp_gen1_output.txt`](examples/live_osp_gen1_output.txt) and [`examples/live_osp_gen1_report.json`](examples/live_osp_gen1_report.json).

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
