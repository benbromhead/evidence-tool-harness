"""Per-arm metric aggregation for evidence-tool-harness."""

from __future__ import annotations

from dataclasses import asdict, dataclass
from typing import Any

from .models import MetricRow


@dataclass(frozen=True)
class ArmSummary:
    """Aggregated evaluation summary for one benchmark arm."""

    arm: str
    native_search_read_available: bool
    evidence_tool_enabled: bool
    n_cases: int
    cited_gold_cases: int
    abstain_gold_cases: int
    correct_evidence_count: int
    correct_abstention_count: int
    wrong_evidence_valid_span_count: int
    invalid_span_count: int
    false_abstention_count: int
    error_count: int
    overall_accuracy: float
    evidence_recall: float | None
    coverage: float | None
    abstention_accuracy: float | None
    total_tool_calls: int
    total_native_read_calls: int
    total_evidence_tool_calls: int
    total_returned_output_bytes: int
    max_single_output_bytes: int
    all_outputs_within_bound: bool
    total_tool_input_chars: int | None
    total_measured_tokens: int | None
    tokens_per_success: float | None
    total_measured_cost_usd: float | None
    local_end_to_end_ms_total: float
    provider_latency_ms_total: float | None

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def summarize_arm(
    arm: str,
    rows: list[MetricRow],
    gold_labels: dict[str, Any],
) -> ArmSummary:
    """Aggregate per-case metrics without equating chars/bytes with billed tokens."""
    arm_rows = [r for r in rows if r.arm == arm]
    n_cases = len(arm_rows)
    if n_cases == 0:
        raise ValueError(f"No metric rows found for arm {arm!r}")

    cited_gold = [r for r in arm_rows if gold_labels[r.case_id]["expected_status"] == "cited"]
    abstain_gold = [r for r in arm_rows if gold_labels[r.case_id]["expected_status"] == "abstain"]

    correct_evidence = sum(1 for r in arm_rows if r.outcome == "correct_evidence")
    correct_abstention = sum(1 for r in arm_rows if r.outcome == "correct_abstention")
    wrong_valid = sum(1 for r in arm_rows if r.outcome == "wrong_evidence_valid_span")
    invalid_span = sum(1 for r in arm_rows if r.outcome == "invalid_span")
    false_abstention = sum(1 for r in arm_rows if r.outcome == "false_abstention")
    errors = sum(1 for r in arm_rows if r.outcome == "error")

    successes = correct_evidence + correct_abstention
    overall_accuracy = successes / n_cases

    evidence_recall = (
        sum(1 for r in cited_gold if r.right_evidence) / len(cited_gold)
        if cited_gold
        else None
    )
    coverage = (
        sum(1 for r in cited_gold if r.valid_span is True and not r.abstained) / len(cited_gold)
        if cited_gold
        else None
    )
    abstention_accuracy = (
        sum(1 for r in abstain_gold if r.outcome == "correct_abstention") / len(abstain_gold)
        if abstain_gold
        else None
    )

    tool_input_values = [r.tool_input_chars for r in arm_rows if r.tool_input_chars is not None]
    total_tool_input_chars = sum(tool_input_values) if tool_input_values else None

    measured_token_parts: list[int] = []
    for r in arm_rows:
        row_tokens = [
            v
            for v in (
                r.input_uncached_tokens,
                r.input_cached_tokens,
                r.output_tokens,
                r.selector_tokens,
            )
            if v is not None
        ]
        if row_tokens:
            measured_token_parts.append(sum(row_tokens))

    total_measured_tokens = sum(measured_token_parts) if measured_token_parts else None
    tokens_per_success = (
        round(total_measured_tokens / successes, 2)
        if (total_measured_tokens is not None and successes > 0)
        else None
    )

    cost_values = [r.measured_cost for r in arm_rows if r.measured_cost is not None]
    total_cost = round(sum(cost_values), 9) if cost_values else None

    provider_latencies = [r.provider_latency_ms for r in arm_rows if r.provider_latency_ms is not None]
    provider_latency_total = round(sum(provider_latencies), 3) if provider_latencies else None

    return ArmSummary(
        arm=arm,
        native_search_read_available=all(r.native_search_read_available for r in arm_rows),
        evidence_tool_enabled=any(r.evidence_tool_enabled for r in arm_rows),
        n_cases=n_cases,
        cited_gold_cases=len(cited_gold),
        abstain_gold_cases=len(abstain_gold),
        correct_evidence_count=correct_evidence,
        correct_abstention_count=correct_abstention,
        wrong_evidence_valid_span_count=wrong_valid,
        invalid_span_count=invalid_span,
        false_abstention_count=false_abstention,
        error_count=errors,
        overall_accuracy=round(overall_accuracy, 4),
        evidence_recall=round(evidence_recall, 4) if evidence_recall is not None else None,
        coverage=round(coverage, 4) if coverage is not None else None,
        abstention_accuracy=round(abstention_accuracy, 4) if abstention_accuracy is not None else None,
        total_tool_calls=sum(r.tool_calls for r in arm_rows),
        total_native_read_calls=sum(r.native_read_calls for r in arm_rows),
        total_evidence_tool_calls=sum(r.evidence_tool_calls for r in arm_rows),
        total_returned_output_bytes=sum(r.returned_output_bytes for r in arm_rows),
        max_single_output_bytes=max(r.returned_output_bytes for r in arm_rows),
        all_outputs_within_bound=all(r.output_within_bound for r in arm_rows),
        total_tool_input_chars=total_tool_input_chars,
        total_measured_tokens=total_measured_tokens,
        tokens_per_success=tokens_per_success,
        total_measured_cost_usd=total_cost,
        local_end_to_end_ms_total=round(sum(r.end_to_end_ms for r in arm_rows), 3),
        provider_latency_ms_total=provider_latency_total,
    )
