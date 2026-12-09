"""Strict Unicode code-point receipt verification and outcome grading."""

from __future__ import annotations

import hashlib
from typing import Any

from .models import EvidenceReceipt, SourceFile


def sha256_text(text: str) -> str:
    """Return lowercase hex SHA-256 digest of exact UTF-8 encoded text."""
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def derive_line_range(text: str, start: int, end: int) -> tuple[int, int]:
    """Derive 1-based inclusive (start_line, end_line) from half-open code-point offsets."""
    if not isinstance(start, int) or not isinstance(end, int) or isinstance(start, bool) or isinstance(end, bool):
        raise ValueError("start and end must be integers")
    if not (0 <= start < end <= len(text)):
        raise ValueError(f"Code-point slice [{start}, {end}) out of bounds for len(text)={len(text)}")
    start_line = text.count("\n", 0, start) + 1
    end_line = text.count("\n", 0, end - 1) + 1
    return start_line, end_line


def build_and_verify_receipt(
    source: SourceFile,
    start: int,
    end: int,
    quoted_text: str,
    status: str = "cited",
    expected_commit: str | None = None,
    expected_sha256: str | None = None,
) -> EvidenceReceipt:
    """Validate half-open Unicode code-point slice invariants against the exact pinned source."""
    actual_digest = sha256_text(source.text)

    def _invalid(reason: str, s: int = start, e: int = end) -> EvidenceReceipt:
        return EvidenceReceipt(
            source_id=source.source_id,
            repo=source.repo,
            commit=source.commit,
            path=source.path,
            submitted_text_sha256=actual_digest,
            start=s,
            end=e,
            start_line=None,
            end_line=None,
            quoted_text=quoted_text,
            status=status,
            valid_span=False,
            validation_error=reason,
        )

    if expected_sha256 is not None and actual_digest != expected_sha256:
        return _invalid(f"Digest mismatch: expected {expected_sha256}, got {actual_digest}")

    if actual_digest != source.sha256:
        return _invalid(f"Pinned source digest mismatch: manifest={source.sha256}, actual={actual_digest}")

    if expected_commit is not None and source.commit != expected_commit:
        return _invalid(f"Commit mismatch: expected {expected_commit}, got {source.commit}")

    if not isinstance(start, int) or not isinstance(end, int) or isinstance(start, bool) or isinstance(end, bool):
        return _invalid("Offsets must be integers", s=-1, e=-1)

    if not (0 <= start < end <= len(source.text)):
        return _invalid(f"Invalid code-point range [{start}, {end}) for length {len(source.text)}")

    if source.text[start:end] != quoted_text:
        return _invalid("Exact slice mismatch: source.text[start:end] != span.text")

    start_line, end_line = derive_line_range(source.text, start, end)
    return EvidenceReceipt(
        source_id=source.source_id,
        repo=source.repo,
        commit=source.commit,
        path=source.path,
        submitted_text_sha256=actual_digest,
        start=start,
        end=end,
        start_line=start_line,
        end_line=end_line,
        quoted_text=quoted_text,
        status=status,
        valid_span=True,
        validation_error=None,
    )


def _overlaps_accepted(receipt: EvidenceReceipt, accepted: dict[str, Any]) -> bool:
    if receipt.path != accepted["path"]:
        return False
    overlaps_offsets = receipt.start < accepted["end"] and receipt.end > accepted["start"]
    if not overlaps_offsets:
        return False
    if (
        receipt.start_line is not None
        and receipt.end_line is not None
        and "start_line" in accepted
        and "end_line" in accepted
    ):
        return (
            receipt.start_line <= accepted["end_line"]
            and receipt.end_line >= accepted["start_line"]
        )
    return True


def _receipt_matches_gold(receipt: EvidenceReceipt, gold_label: dict[str, Any]) -> bool:
    if not receipt.valid_span:
        return False
    if receipt.path in set(gold_label.get("decoy_paths", [])):
        return False
    quoted_lower = receipt.quoted_text.lower()
    for accepted in gold_label.get("accepted_evidence", []):
        if not _overlaps_accepted(receipt, accepted):
            continue
        terms = [t.lower() for t in accepted.get("must_contain", [])]
        if all(term in quoted_lower for term in terms):
            return True
        core_values = [v.lower() for v in accepted.get("core_values", [])]
        if core_values and any(val in quoted_lower for val in core_values):
            return True
    return False


def grade_case_result(
    receipts: list[EvidenceReceipt],
    abstained: bool,
    gold_label: dict[str, Any],
    error: bool = False,
    evidence_receipts: list[EvidenceReceipt] | None = None,
) -> tuple[str, bool | None, bool]:
    """Grade result, separating valid_span, right_evidence, abstention, and errors."""
    if error:
        return "error", None, False

    expected_status = gold_label["expected_status"]
    extra_evidence = list(evidence_receipts or [])

    if abstained and not receipts:
        if expected_status == "abstain":
            return "correct_abstention", None, False
        return "false_abstention", None, False

    if not receipts:
        return "missed_evidence", False, False

    if not all(r.valid_span for r in [*receipts, *extra_evidence]):
        return "invalid_span", False, False

    if expected_status == "abstain":
        return "wrong_evidence_valid_span", True, False

    decoy_paths = set(gold_label.get("decoy_paths", []))
    if any(r.path in decoy_paths for r in receipts):
        return "wrong_evidence_valid_span", True, False

    if any(_receipt_matches_gold(r, gold_label) for r in receipts):
        return "correct_evidence", True, True

    # Surrounding evidence spans may substantiate a primary span only when the primary
    # span itself lands on the exact target path and overlaps the accepted region.
    accepted_entries = gold_label.get("accepted_evidence", [])
    primary_on_target = [
        r for r in receipts if any(_overlaps_accepted(r, acc) for acc in accepted_entries)
    ]
    if primary_on_target:
        primary_paths = {r.path for r in primary_on_target}
        scoped_evidence = [ev for ev in extra_evidence if ev.path in primary_paths]
        if any(_receipt_matches_gold(ev, gold_label) for ev in scoped_evidence):
            return "correct_evidence", True, True

    return "wrong_evidence_valid_span", True, False
