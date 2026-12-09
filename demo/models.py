"""Data models for read-only evidence receipts, tool outputs, and benchmark metrics."""

from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any


@dataclass(frozen=True)
class SourceFile:
    """Immutable pinned source file read strictly from inside the declared fixture root."""

    source_id: str
    repo: str
    commit: str
    path: str
    sha256: str
    text: str


@dataclass(frozen=True)
class EvidenceReceipt:
    """Auditable span receipt indexed by Unicode code-point offsets and 1-based lines."""

    source_id: str
    repo: str
    commit: str
    path: str
    submitted_text_sha256: str
    start: int
    end: int
    start_line: int | None
    end_line: int | None
    quoted_text: str
    status: str
    valid_span: bool
    validation_error: str | None = None

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass
class MetricRow:
    """Per-case, per-arm metric record following the shared benchmark schema.

    Provider-billed token and cost fields remain None (null) when no live provider
    call occurred; character and byte counts are kept strictly separate.
    """

    case_id: str
    arm: str
    mode: str
    model: str | None
    version: str | None
    outcome: str
    valid_span: bool | None
    right_evidence: bool
    abstained: bool
    end_to_end_ms: float
    tool_calls: int
    input_uncached_tokens: int | None
    input_cached_tokens: int | None
    output_tokens: int | None
    selector_tokens: int | None
    measured_cost: float | None
    # Tool-harness accounting (explicitly separate from provider tokens/billing)
    provider_latency_ms: float | None = None
    native_search_read_available: bool = True
    evidence_tool_enabled: bool = False
    native_read_calls: int = 0
    evidence_tool_calls: int = 0
    files_read: list[str] = field(default_factory=list)
    returned_output_bytes: int = 0
    bounded_output_limit_bytes: int | None = None
    output_within_bound: bool = True
    tool_input_chars: int | None = None
    receipts: list[EvidenceReceipt] = field(default_factory=list)
    evidence_receipts: list[EvidenceReceipt] = field(default_factory=list)
    api_status: str | None = None
    diagnostics_note: str | None = None
    error_message: str | None = None

    def to_dict(self) -> dict[str, Any]:
        data = asdict(self)
        data["receipts"] = [r.to_dict() for r in self.receipts]
        data["evidence_receipts"] = [r.to_dict() for r in self.evidence_receipts]
        return data
