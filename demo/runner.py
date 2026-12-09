"""Benchmark runner and terminal/JSON reporter for `harness`."""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .harness import (
    load_fixture_bundle,
    run_native_plus_evidence_tool,
    run_native_search_read,
)
from .lanius_client import DEFAULT_MAX_CALLS, DEFAULT_MODEL, LaniusExtractClient
from .metrics import ArmSummary, summarize_arm
from .models import MetricRow
from .sandbox import verify_sandbox_guardrails

ARMS_ORDER = ("native_search_read", "native_plus_evidence_tool")


def run_harness(
    mode: str = "fixture",
    fixtures_dir: Path | None = None,
    case_ids: list[str] | None = None,
    max_calls: int = DEFAULT_MAX_CALLS,
    model: str = DEFAULT_MODEL,
    effort: str = "auto",
) -> dict[str, Any]:
    """Execute tool-OFF (native search+read) vs tool-ON (native + bounded read-only evidence tool)."""
    if mode not in {"fixture", "live"}:
        raise ValueError(f"Unsupported mode {mode!r}; expected 'fixture' or 'live'")

    bundle, gold_labels = load_fixture_bundle(fixtures_dir)
    selected_cases = bundle.cases
    if case_ids:
        wanted = set(case_ids)
        selected_cases = [c for c in bundle.cases if c["case_id"] in wanted]
        if not selected_cases:
            raise ValueError(f"No matching case_ids found for {sorted(wanted)}")

    live_client: LaniusExtractClient | None = None
    if mode == "live":
        live_client = LaniusExtractClient(model=model, effort=effort, max_calls=max_calls)
        live_client.check_budget(len(selected_cases))

    sandbox_checks = verify_sandbox_guardrails(bundle.fixture_root)

    rows: list[MetricRow] = []
    for case in selected_cases:
        gold = gold_labels[case["case_id"]]
        rows.append(run_native_search_read(bundle, case, gold))
        rows.append(run_native_plus_evidence_tool(bundle, case, gold, mode=mode, live_client=live_client))

    summaries: dict[str, ArmSummary] = {
        arm: summarize_arm(arm, rows, gold_labels) for arm in ARMS_ORDER
    }

    return {
        "variant": "harness",
        "mode": mode,
        "replay_label": "synthetic_fixture_replay" if mode == "fixture" else "live_api_run",
        "live_api_run": mode == "live",
        "run_timestamp_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "controlled_condition": (
            "Same pinned synthetic fixture root, task set, read-only sandbox, and hand-labelled ground truth. "
            "Native search/read remains available in both arms; tool-OFF arm reproduces native-only workflow."
        ),
        "fixture": {
            "fixture_id": bundle.fixture_id,
            "repo": bundle.repo,
            "commit": bundle.commit,
            "line_ending_policy": bundle.line_ending_policy,
            "default_tool_max_output_bytes": bundle.default_max_output_bytes,
            "pinned_host_runtime": bundle.pinned_host_runtime,
            "n_cases": len(selected_cases),
        },
        "sandbox_guardrails": sandbox_checks,
        "arm_summaries": {arm: summaries[arm].to_dict() for arm in ARMS_ORDER},
        "rows": [r.to_dict() for r in rows],
    }


def format_terminal_report(report: dict[str, Any]) -> str:
    """Format a concise, transparent terminal report with sample success & failure receipts."""
    fixture = report["fixture"]
    sandbox = report["sandbox_guardrails"]
    is_fixture = not report["live_api_run"]
    lines: list[str] = []

    if is_fixture:
        lines.append("=== evidence-tool-harness :: harness [SYNTHETIC FIXTURE REPLAY] ===")
        lines.append("Live API: not run (offline fixture replay; provider tokens and costs are null)")
    else:
        lines.append("=== evidence-tool-harness :: harness [LIVE API RUN] ===")
        lines.append("Live API: executed via Lanius POST /v1/extract")

    lines.append(
        f"Pinned repo : {fixture['repo']} @ {fixture['commit'][:12]} "
        f"(cases={fixture['n_cases']}, tool_max_output_bytes={fixture['default_tool_max_output_bytes']})"
    )
    lines.append(
        f"Sandbox     : read_only={sandbox['read_only_interface_only']} "
        f"blocks_traversal={sandbox['blocks_parent_traversal']} "
        f"blocks_abs_path={sandbox['blocks_absolute_path']}"
    )
    lines.append("")
    lines.append("Arm Summary (bytes/chars are NOT billed tokens; null = unmeasured offline):")
    header = (
        f"{'Arm':<26} {'Tool':<5} {'OK':<5} {'Rec':<5} {'Cov':<5} "
        f"{'WrngV':<6} {'Abst':<5} {'Calls':<6} {'OutBytes':<9} {'MaxOutB':<8} {'ToolInCh':<9} {'MeasTok':<8} {'CostUSD':<8}"
    )
    lines.append(header)
    lines.append("-" * len(header))

    for arm in ARMS_ORDER:
        s = report["arm_summaries"][arm]
        ok_str = f"{s['correct_evidence_count'] + s['correct_abstention_count']}/{s['n_cases']}"
        rec_str = f"{s['evidence_recall']:.2f}" if s["evidence_recall"] is not None else "n/a"
        cov_str = f"{s['coverage']:.2f}" if s["coverage"] is not None else "n/a"
        abst_str = f"{s['abstention_accuracy']:.2f}" if s["abstention_accuracy"] is not None else "n/a"
        tin_str = str(s["total_tool_input_chars"]) if s["total_tool_input_chars"] is not None else "-"
        tok_str = str(s["total_measured_tokens"]) if s["total_measured_tokens"] is not None else "null"
        cost_str = f"{s['total_measured_cost_usd']:.6f}" if s["total_measured_cost_usd"] is not None else "null"
        lines.append(
            f"{arm:<26} {('on' if s['evidence_tool_enabled'] else 'off'):<5} {ok_str:<5} {rec_str:<5} {cov_str:<5} "
            f"{s['wrong_evidence_valid_span_count']:<6} {abst_str:<5} {s['total_tool_calls']:<6} "
            f"{s['total_returned_output_bytes']:<9} {s['max_single_output_bytes']:<8} {tin_str:<9} "
            f"{tok_str:<8} {cost_str:<8}"
        )

    lines.append("")
    lines.append("Per-Case Outcomes (calls / returned_bytes / outcome):")
    by_case: dict[str, dict[str, dict[str, Any]]] = {}
    for row in report["rows"]:
        by_case.setdefault(row["case_id"], {})[row["arm"]] = row

    for case_id, arms_map in by_case.items():
        n = arms_map["native_search_read"]
        t = arms_map["native_plus_evidence_tool"]
        lines.append(f"  {case_id}:")
        lines.append(
            f"    native_search_read        : {n['outcome']:<26} calls={n['tool_calls']} "
            f"out_bytes={n['returned_output_bytes']}"
        )
        lines.append(
            f"    native_plus_evidence_tool : {t['outcome']:<26} calls={t['tool_calls']} "
            f"out_bytes={t['returned_output_bytes']} bounded={t['output_within_bound']} "
            f"tool_in_chars={t['tool_input_chars']}"
        )

    lines.append("")
    lines.append("Sample Verified Receipt (Success — Unicode code-point offsets & stable lines):")
    sample_ok = next(
        (
            r
            for r in report["rows"]
            if r["case_id"] == "case_03_unicode_heartbeat_skew"
            and r["arm"] == "native_plus_evidence_tool"
            and r["receipts"]
        ),
        None,
    )
    if sample_ok is not None:
        rc = sample_ok["receipts"][0]
        lines.append(
            f"  case={sample_ok['case_id']} arm={sample_ok['arm']} "
            f"valid_span={sample_ok['valid_span']} right_evidence={sample_ok['right_evidence']} "
            f"outcome={sample_ok['outcome']}"
        )
        lines.append(
            f"  path={rc['path']} commit={rc['commit'][:12]} sha256={rc['submitted_text_sha256'][:16]}..."
        )
        lines.append(
            f"  code_points=[{rc['start']}, {rc['end']}) lines=L{rc['start_line']}-L{rc['end_line']}"
        )
        lines.append(f"  quote={rc['quoted_text']!r}")

    lines.append("")
    lines.append("Sample Failure Receipt (Valid slice != Right evidence):")
    sample_fail = next(
        (
            r
            for r in report["rows"]
            if r["outcome"] == "wrong_evidence_valid_span"
            and r["arm"] == "native_plus_evidence_tool"
            and r["receipts"]
        ),
        None,
    ) or next(
        (r for r in report["rows"] if r["outcome"] == "wrong_evidence_valid_span" and r["receipts"]),
        None,
    )
    if sample_fail is not None:
        rc = sample_fail["receipts"][0]
        lines.append(
            f"  case={sample_fail['case_id']} arm={sample_fail['arm']} "
            f"valid_span={sample_fail['valid_span']} right_evidence={sample_fail['right_evidence']} "
            f"outcome={sample_fail['outcome']}"
        )
        lines.append(
            f"  path={rc['path']} commit={rc['commit'][:12]} sha256={rc['submitted_text_sha256'][:16]}..."
        )
        lines.append(
            f"  code_points=[{rc['start']}, {rc['end']}) lines=L{rc['start_line']}-L{rc['end_line']}"
        )
        lines.append(f"  quote={rc['quoted_text']!r}")

    return "\n".join(lines)
