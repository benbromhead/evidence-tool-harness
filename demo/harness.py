"""Fixture loading and controlled tool-OFF vs tool-ON benchmark arms."""

from __future__ import annotations

import json
import time
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from .lanius_client import LaniusExtractClient
from .models import EvidenceReceipt, MetricRow, SourceFile
from .receipt import build_and_verify_receipt, grade_case_result
from .sandbox import read_sandboxed_source
from .tool import (
    DEFAULT_MAX_OUTPUT_BYTES,
    extract_query_tokens,
    idf_weights,
    invoke_evidence_tool,
    is_absence_only_passage,
    line_spans,
    logical_blocks,
)


@dataclass(frozen=True)
class FixtureBundle:
    """Verified input-only fixture bundle (strictly separate from gold_labels.json)."""

    fixture_id: str
    repo: str
    commit: str
    line_ending_policy: str
    fixture_root: Path
    default_max_output_bytes: int
    pinned_host_runtime: dict[str, Any]
    sources: dict[str, SourceFile]
    expected_digests: dict[str, str]
    cases: list[dict[str, Any]]
    tool_replay: dict[str, Any]


def default_fixtures_dir() -> Path:
    """Locate fixtures/ cleanly under both editable (-e .) and wheel (.) installs."""
    pkg_adjacent = Path(__file__).resolve().parent.parent / "fixtures"
    if pkg_adjacent.is_dir():
        return pkg_adjacent
    cwd_fixtures = Path.cwd() / "fixtures"
    if cwd_fixtures.is_dir():
        return cwd_fixtures
    return pkg_adjacent


def load_fixture_bundle(fixtures_dir: Path | None = None) -> tuple[FixtureBundle, dict[str, Any]]:
    """Load and verify input manifest + sandboxed sources, returning (bundle, gold_labels)."""
    root = fixtures_dir if fixtures_dir is not None else default_fixtures_dir()
    tasks_data = json.loads((root / "tasks.json").read_text(encoding="utf-8"))
    gold_data = json.loads((root / "gold_labels.json").read_text(encoding="utf-8"))
    replay_data = json.loads((root / "tool_replay.json").read_text(encoding="utf-8"))

    sandbox_root = (root / tasks_data["repo_root"]).resolve(strict=True)
    sources: dict[str, SourceFile] = {}
    expected_digests: dict[str, str] = {}
    for item in tasks_data["sources"]:
        src = read_sandboxed_source(
            fixture_root=sandbox_root,
            relative_path=item["path"],
            repo=tasks_data["repo"],
            commit=item["commit"],
            expected_sha256=item["sha256"],
        )
        sources[src.source_id] = src
        expected_digests[src.path] = src.sha256

    bundle = FixtureBundle(
        fixture_id=tasks_data["fixture_id"],
        repo=tasks_data["repo"],
        commit=tasks_data["commit"],
        line_ending_policy=tasks_data["line_ending_policy"],
        fixture_root=sandbox_root,
        default_max_output_bytes=int(tasks_data.get("default_tool_max_output_bytes", DEFAULT_MAX_OUTPUT_BYTES)),
        pinned_host_runtime=dict(tasks_data.get("pinned_host_runtime", {})),
        sources=sources,
        expected_digests=expected_digests,
        cases=tasks_data["cases"],
        tool_replay=replay_data,
    )
    return bundle, gold_data["labels"]


def run_native_search_read(
    bundle: FixtureBundle,
    case: dict[str, Any],
    gold_label: dict[str, Any],
) -> MetricRow:
    """Arm 1 (Tool-OFF): Host's native lexical grep + selective read over the sandboxed root."""
    t0 = time.perf_counter()
    question = case["question"]
    keywords, identifiers = extract_query_tokens(question)
    all_texts = [s.text for p, s in sorted(bundle.sources.items()) if not p.endswith("__init__.py")]
    weights = idf_weights(all_texts, keywords)

    # Call 1: native grep scan across sandboxed repository files
    tool_calls = 1
    file_hits: list[tuple[float, str]] = []
    for path in sorted(bundle.sources):
        if path.endswith("__init__.py"):
            continue
        src = bundle.sources[path]
        best_line = 0.0
        for _s, _e, line in line_spans(src.text):
            low = line.lower()
            score = sum(weights.get(kw, 1.0) for kw in keywords if kw in low) + sum(
                2.5 for ident in identifiers if ident in line
            )
            if score > best_line:
                best_line = score
        if best_line > 0:
            file_hits.append((best_line, path))

    file_hits.sort(key=lambda x: (-x[0], x[1]))

    files_to_read: list[str] = []
    if file_hits:
        files_to_read.append(file_hits[0][1])
        if len(file_hits) > 1 and (file_hits[0][0] - file_hits[1][0]) <= 2.2:
            files_to_read.append(file_hits[1][1])

    returned_bytes = 0
    best_overall: tuple[float, SourceFile, int, int, str, float] | None = None
    for rel_path in files_to_read:
        tool_calls += 1
        src = read_sandboxed_source(
            fixture_root=bundle.fixture_root,
            relative_path=rel_path,
            repo=bundle.repo,
            commit=bundle.commit,
            expected_sha256=bundle.expected_digests[rel_path],
        )
        returned_bytes += len(src.text.encode("utf-8"))
        for start, end, b_text in logical_blocks(src):
            low = b_text.lower()
            matched = [kw for kw in keywords if kw in low]
            if not matched:
                continue
            score = sum(weights.get(kw, 1.0) for kw in matched) + sum(
                2.0 for ident in identifiers if ident in b_text
            )
            score -= len(b_text) / 1500.0
            cov = len(matched) / max(1, len(keywords))
            cand = (score, src, start, end, b_text, cov)
            if best_overall is None or cand[0] > best_overall[0]:
                best_overall = cand

    receipts: list[EvidenceReceipt] = []
    abstained = False
    if best_overall is None or best_overall[5] < 0.25 or is_absence_only_passage(best_overall[4], question):
        abstained = True
    else:
        _, src, start, end, text, _cov = best_overall
        receipts.append(
            build_and_verify_receipt(
                source=src,
                start=start,
                end=end,
                quoted_text=text,
                status="cited",
                expected_commit=bundle.commit,
            )
        )

    outcome, valid_span, right_evidence = grade_case_result(receipts, abstained, gold_label)
    elapsed_ms = (time.perf_counter() - t0) * 1000.0

    return MetricRow(
        case_id=case["case_id"],
        arm="native_search_read",
        mode="local_baseline",
        model="local-native-search-read",
        version="v1",
        outcome=outcome,
        valid_span=valid_span,
        right_evidence=right_evidence,
        abstained=abstained,
        end_to_end_ms=round(elapsed_ms, 3),
        tool_calls=tool_calls,
        input_uncached_tokens=None,
        input_cached_tokens=None,
        output_tokens=None,
        selector_tokens=None,
        measured_cost=None,
        provider_latency_ms=None,
        native_search_read_available=True,
        evidence_tool_enabled=False,
        native_read_calls=len(files_to_read),
        evidence_tool_calls=0,
        files_read=files_to_read,
        returned_output_bytes=returned_bytes,
        bounded_output_limit_bytes=None,
        output_within_bound=True,
        tool_input_chars=None,
        receipts=receipts,
    )


def run_native_plus_evidence_tool(
    bundle: FixtureBundle,
    case: dict[str, Any],
    gold_label: dict[str, Any],
    mode: str,
    live_client: LaniusExtractClient | None = None,
) -> MetricRow:
    """Arm 2 (Tool-ON): Native search/read remains available + bounded read-only evidence tool."""
    t0 = time.perf_counter()
    question = case["question"]
    declared_paths = list(case["explicit_tool_paths"])

    replay_entry = bundle.tool_replay["cases"][case["case_id"]] if mode == "fixture" else None

    # Native search/path selection remains available (1 discovery step) + 1 bounded evidence tool call
    tool_result = invoke_evidence_tool(
        fixture_root=bundle.fixture_root,
        paths=declared_paths,
        question=question,
        repo=bundle.repo,
        commit=bundle.commit,
        mode=mode,
        max_output_bytes=bundle.default_max_output_bytes,
        expected_digests=bundle.expected_digests,
        replay_entry=replay_entry,
        replay_model=bundle.tool_replay.get("model", "synthetic-fixture-replay"),
        replay_version=bundle.tool_replay.get("version", "fixture-v1"),
        live_client=live_client,
        idempotency_key=f"harness-{bundle.fixture_id}-{case['case_id']}-{uuid.uuid4().hex[:12]}",
    )

    outcome, valid_span, right_evidence = grade_case_result(
        receipts=tool_result.receipts,
        abstained=tool_result.abstained,
        gold_label=gold_label,
        error=tool_result.had_error,
        evidence_receipts=tool_result.evidence_receipts,
    )
    elapsed_ms = (time.perf_counter() - t0) * 1000.0

    # Total tool calls = 1 native path discovery/grep + 1 evidence_tool invocation
    tool_calls = 2

    return MetricRow(
        case_id=case["case_id"],
        arm="native_plus_evidence_tool",
        mode="fixture_replay" if mode == "fixture" else "live",
        model=tool_result.model,
        version=tool_result.version,
        outcome=outcome,
        valid_span=valid_span,
        right_evidence=right_evidence,
        abstained=tool_result.abstained,
        end_to_end_ms=round(elapsed_ms, 3),
        tool_calls=tool_calls,
        input_uncached_tokens=None,
        input_cached_tokens=None,
        output_tokens=None,
        selector_tokens=tool_result.selector_tokens,
        measured_cost=tool_result.measured_cost,
        provider_latency_ms=tool_result.provider_latency_ms,
        native_search_read_available=True,
        evidence_tool_enabled=True,
        native_read_calls=0,
        evidence_tool_calls=1,
        files_read=tool_result.files_read,
        returned_output_bytes=tool_result.output_bytes,
        bounded_output_limit_bytes=bundle.default_max_output_bytes,
        output_within_bound=tool_result.bounded,
        tool_input_chars=tool_result.tool_input_chars,
        receipts=tool_result.receipts,
        evidence_receipts=tool_result.evidence_receipts,
        api_status=tool_result.api_status,
        diagnostics_note=tool_result.diagnostics_note,
        error_message=tool_result.error_message,
    )
