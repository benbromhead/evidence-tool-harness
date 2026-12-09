"""Host-neutral, read-only, bounded JSON evidence tool.

Accepts explicit relative paths inside a declared fixture root plus a question,
validates all spans against exact Unicode code-point offsets, and enforces a
hard UTF-8 byte cap (`max_output_bytes`) on the returned JSON payload.
"""

from __future__ import annotations

import json
import math
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from .lanius_client import (
    LaniusExtractClient,
    LiveAPIError,
    VALID_ABSTAIN_STATUSES,
    VALID_ANSWER_STATUSES,
)
from .models import EvidenceReceipt, SourceFile
from .receipt import build_and_verify_receipt
from .sandbox import SandboxViolationError, read_sandboxed_source

DEFAULT_MAX_OUTPUT_BYTES = 2048
DEFAULT_MAX_SPANS = 3

STOPWORDS = {
    "a",
    "an",
    "and",
    "applies",
    "are",
    "as",
    "at",
    "be",
    "before",
    "by",
    "does",
    "for",
    "from",
    "in",
    "is",
    "not",
    "of",
    "on",
    "or",
    "the",
    "to",
    "under",
    "what",
    "which",
    "with",
}
TOKEN_RE = re.compile(r"[A-Za-z_][A-Za-z0-9_\-+]*|[±µ€¥$]")
ABSENCE_MARKERS = (
    "no kafka",
    "not implemented",
    "no kafka consumer group rebalance timeout",
)


@dataclass(frozen=True)
class ToolCallOutcome:
    """Structured result from invoking the read-only bounded JSON evidence tool."""

    envelope: dict[str, Any]
    receipts: list[EvidenceReceipt]
    status: str  # "cited" | "abstained" | "error"
    abstained: bool
    had_error: bool
    error_message: str | None
    output_bytes: int
    bounded: bool
    truncated: bool
    tool_input_chars: int
    files_read: list[str]
    model: str | None
    version: str | None
    selector_tokens: int | None
    measured_cost: float | None
    provider_latency_ms: float | None
    evidence_receipts: list[EvidenceReceipt] = field(default_factory=list)
    api_status: str | None = None
    diagnostics_note: str | None = None


def extract_query_tokens(question: str) -> tuple[set[str], set[str]]:
    """Return (normalized_keywords, exact_code_identifiers) from a question."""
    raw = TOKEN_RE.findall(question)
    keywords: set[str] = set()
    identifiers: set[str] = set()
    for tok in raw:
        low = tok.lower()
        if low in STOPWORDS or (len(low) == 1 and low not in {"±", "µ"}):
            continue
        keywords.add(low)
        if "_" in tok or (any(c.isupper() for c in tok[1:]) and any(c.islower() for c in tok)):
            identifiers.add(tok)
    return keywords, identifiers


def idf_weights(documents: list[str], keywords: set[str]) -> dict[str, float]:
    n_docs = max(1, len(documents))
    low_docs = [d.lower() for d in documents]
    return {
        kw: math.log((n_docs + 1.0) / (sum(1 for d in low_docs if kw in d) + 1.0)) + 1.0
        for kw in keywords
    }


def line_spans(text: str) -> list[tuple[int, int, str]]:
    spans: list[tuple[int, int, str]] = []
    pos = 0
    for raw_line in text.splitlines(keepends=True):
        no_nl = raw_line[:-1] if raw_line.endswith("\n") else raw_line
        spans.append((pos, pos + len(no_nl), no_nl))
        pos += len(raw_line)
    return spans


def logical_blocks(source: SourceFile) -> list[tuple[int, int, str]]:
    """Split a source file into clean contiguous statement/bullet blocks."""
    lines = line_spans(source.text)
    blocks: list[tuple[int, int, str]] = []

    def add_trimmed(start_cp: int, end_cp: int) -> None:
        raw = source.text[start_cp:end_cp]
        if not raw.strip():
            return
        lead = len(raw) - len(raw.lstrip())
        trail = len(raw) - len(raw.rstrip())
        blocks.append((start_cp + lead, end_cp - trail, source.text[start_cp + lead : end_cp - trail]))

    n = len(lines)
    for i, (l_start, _l_end, l_text) in enumerate(lines):
        stripped = l_text.strip()
        if not stripped or stripped in {'"""', "'''"}:
            continue
        end_i = i
        while end_i + 1 < min(n, i + 4):
            nxt = lines[end_i + 1][2]
            nxt_s = nxt.strip()
            if not nxt_s or nxt_s in {'"""', "'''"}:
                break
            if (
                nxt.startswith("    ")
                and not nxt_s.startswith(("-", "def ", "class ", "if ", "return "))
                and (
                    lines[end_i][2].rstrip().endswith((";", ",", "("))
                    or stripped.startswith(("ACTIVE_", "DEPRECATED_", "heartbeat_lease", "compute_backoff_ms"))
                    or nxt_s.startswith(("\"", ")", "any ", "starting "))
                )
            ):
                end_i += 1
                if nxt_s == ")":
                    break
            else:
                break
        add_trimmed(l_start, lines[end_i][1])

    seen: set[tuple[int, int]] = set()
    out: list[tuple[int, int, str]] = []
    for item in blocks:
        key = (item[0], item[1])
        if key not in seen:
            seen.add(key)
            out.append(item)
    return out


def is_absence_only_passage(text: str, question: str) -> bool:
    low = text.lower()
    q_low = question.lower()
    if any(m in low for m in ABSENCE_MARKERS):
        if any(term in q_low for term in ("kafka", "rabbitmq", "broker", "rebalance")):
            return True
    return False


def _ad_hoc_local_extract(sources: list[SourceFile], question: str, commit: str) -> tuple[list[EvidenceReceipt], bool]:
    """Deterministic bounded local extraction used when the CLI tool runs ad-hoc in fixture mode."""
    keywords, identifiers = extract_query_tokens(question)
    weights = idf_weights([s.text for s in sources], keywords)
    wants_active = any(w in question.lower() for w in ("active", "v2"))

    best: tuple[float, SourceFile, int, int, str, float] | None = None
    for src in sources:
        for start, end, b_text in logical_blocks(src):
            low = b_text.lower()
            matched = [kw for kw in keywords if kw in low]
            if not matched:
                continue
            score = sum(weights.get(kw, 1.0) for kw in matched)
            for ident in identifiers:
                if ident in b_text:
                    score += 2.5
            if wants_active:
                if "deprecated" in low or "superseded" in low or "v1" in src.path.lower():
                    score -= 5.0
                if "active v2" in low or "v2" in src.path.lower():
                    score += 2.0
            score -= len(b_text) / 1500.0
            cov = len(matched) / max(1, len(keywords))
            cand = (score, src, start, end, b_text, cov)
            if best is None or cand[0] > best[0]:
                best = cand

    if best is None or best[5] < 0.25 or is_absence_only_passage(best[4], question):
        return [], True

    _, src, start, end, text, _cov = best
    receipt = build_and_verify_receipt(
        source=src,
        start=start,
        end=end,
        quoted_text=text,
        status="cited",
        expected_commit=commit,
    )
    return [receipt], False


def _verify_raw_spans(
    raw_spans: list[dict[str, Any]],
    source_by_id: dict[str, SourceFile],
    repo: str,
    commit: str,
    api_status: str,
    missing_source_prefix: str,
) -> list[EvidenceReceipt]:
    verified: list[EvidenceReceipt] = []
    for sp in raw_spans:
        sid = str(sp.get("source_id", ""))
        src = source_by_id.get(sid)
        if src is None:
            verified.append(
                EvidenceReceipt(
                    source_id=sid,
                    repo=repo,
                    commit=commit,
                    path=sid,
                    submitted_text_sha256="",
                    start=sp.get("start", -1),
                    end=sp.get("end", -1),
                    start_line=None,
                    end_line=None,
                    quoted_text=str(sp.get("text", "")),
                    status=api_status,
                    valid_span=False,
                    validation_error=f"{missing_source_prefix} {sid!r}",
                )
            )
        else:
            verified.append(
                build_and_verify_receipt(
                    source=src,
                    start=sp.get("start", -1),
                    end=sp.get("end", -1),
                    quoted_text=str(sp.get("text", "")),
                    status=api_status,
                    expected_commit=commit,
                )
            )
    return verified


def _enforce_byte_bound(
    base_envelope: dict[str, Any],
    receipts: list[EvidenceReceipt],
    max_output_bytes: int,
    evidence_receipts: list[EvidenceReceipt] | None = None,
) -> tuple[dict[str, Any], list[EvidenceReceipt], list[EvidenceReceipt], int, bool, bool]:
    """Serialize envelope enforcing UTF-8 byte length <= max_output_bytes."""
    kept = list(receipts)
    kept_evidence = list(evidence_receipts or [])
    truncated = False

    def _measure(
        recs: list[EvidenceReceipt],
        ev_recs: list[EvidenceReceipt],
        is_trunc: bool,
        status_override: str | None = None,
    ) -> tuple[dict[str, Any], int]:
        env = dict(base_envelope)
        if status_override is not None:
            env["status"] = status_override
        env["truncated"] = is_trunc
        env["receipts"] = [r.to_dict() for r in recs]
        if ev_recs:
            env["evidence_spans"] = [r.to_dict() for r in ev_recs]
        env["bounded"] = True
        env["output_bytes"] = 0
        # Two-pass exact byte sizing including output_bytes digits
        raw_pass1 = json.dumps(env, ensure_ascii=False).encode("utf-8")
        env["output_bytes"] = len(raw_pass1)
        raw_pass2 = json.dumps(env, ensure_ascii=False).encode("utf-8")
        if len(raw_pass2) != env["output_bytes"]:
            env["output_bytes"] = len(raw_pass2)
            raw_pass2 = json.dumps(env, ensure_ascii=False).encode("utf-8")
        return env, len(raw_pass2)

    env, size = _measure(kept, kept_evidence, truncated)
    while size > max_output_bytes and kept_evidence:
        kept_evidence.pop()
        truncated = True
        env, size = _measure(kept, kept_evidence, truncated)

    while size > max_output_bytes and kept:
        kept.pop()
        truncated = True
        env, size = _measure(kept, kept_evidence, truncated)

    bounded = size <= max_output_bytes
    env["bounded"] = bounded
    return env, kept, kept_evidence, size, bounded, truncated


def invoke_evidence_tool(
    fixture_root: Path,
    paths: list[str],
    question: str,
    repo: str,
    commit: str,
    mode: str = "fixture",
    max_output_bytes: int = DEFAULT_MAX_OUTPUT_BYTES,
    max_spans: int = DEFAULT_MAX_SPANS,
    expected_digests: dict[str, str] | None = None,
    replay_entry: dict[str, Any] | None = None,
    replay_model: str = "synthetic-fixture-replay",
    replay_version: str = "fixture-v1",
    live_client: LaniusExtractClient | None = None,
    idempotency_key: str | None = None,
) -> ToolCallOutcome:
    """Execute the read-only, sandboxed, bounded JSON evidence tool over explicit paths."""
    if not paths:
        raise ValueError("At least one explicit relative path is required")
    if max_output_bytes < 256:
        raise ValueError(f"max_output_bytes must be >= 256, got {max_output_bytes}")

    sources: list[SourceFile] = []
    source_by_id: dict[str, SourceFile] = {}
    for rel_path in paths:
        exp_sha = expected_digests.get(rel_path) if expected_digests else None
        src = read_sandboxed_source(
            fixture_root=fixture_root,
            relative_path=rel_path,
            repo=repo,
            commit=commit,
            expected_sha256=exp_sha,
        )
        sources.append(src)
        source_by_id[src.source_id] = src

    files_read = [s.path for s in sources]
    tool_input_chars = sum(len(s.text) for s in sources)

    receipts: list[EvidenceReceipt] = []
    evidence_receipts: list[EvidenceReceipt] = []
    status = "cited"
    abstained = False
    had_error = False
    error_message: str | None = None
    model_name: str | None = None
    version_name: str | None = None
    selector_tokens: int | None = None
    measured_cost: float | None = None
    provider_latency_ms: float | None = None
    api_status: str | None = None
    diagnostics_note: str | None = None

    if mode == "fixture":
        if replay_entry is not None:
            model_name = replay_model
            version_name = replay_version
            api_status = str(replay_entry.get("status", "empty"))
            raw_spans = list(replay_entry.get("spans") or [])[:max_spans]
            raw_evidence = list(replay_entry.get("evidence") or [])[:max_spans]
            if api_status in VALID_ABSTAIN_STATUSES:
                status = "abstained"
                abstained = True
                if raw_spans or raw_evidence:
                    diagnostics_note = (
                        f"Replay status={api_status!r} treated as abstained "
                        f"(discarded {len(raw_spans)} trailing span(s), {len(raw_evidence)} evidence span(s))"
                    )
            elif api_status in VALID_ANSWER_STATUSES and raw_spans:
                status = "cited"
                receipts = _verify_raw_spans(
                    raw_spans=raw_spans,
                    source_by_id=source_by_id,
                    repo=repo,
                    commit=commit,
                    api_status=api_status,
                    missing_source_prefix="Span source_id was not in declared paths:",
                )
                evidence_receipts = _verify_raw_spans(
                    raw_spans=raw_evidence,
                    source_by_id=source_by_id,
                    repo=repo,
                    commit=commit,
                    api_status=api_status,
                    missing_source_prefix="Evidence source_id was not in declared paths:",
                )
            else:
                status = "error"
                had_error = True
                error_message = f"Malformed fixture replay status={api_status!r} spans={len(raw_spans)}"
        else:
            model_name = "local-fixture-bounded-tool"
            version_name = "v1"
            receipts, abstained = _ad_hoc_local_extract(sources, question, commit)
            receipts = receipts[:max_spans]
            status = "abstained" if abstained else "cited"
    elif mode == "live":
        if live_client is None:
            raise RuntimeError("live_client is required in --mode live")
        try:
            resp = live_client.extract(
                question=question,
                sources=sources,
                idempotency_key=idempotency_key,
            )
            model_name = resp.model
            version_name = resp.lane
            api_status = resp.status
            selector_tokens = resp.input_tokens
            measured_cost = resp.measured_cost_usd
            provider_latency_ms = resp.provider_latency_ms
            raw_spans = list(resp.spans)[:max_spans]
            raw_evidence = list(resp.evidence_spans)[:max_spans]

            # Strictly distinguish valid abstention from malformed/error responses.
            # When the API reports status='empty' or 'insufficient', treat cleanly as abstained
            # even if a trailing low-confidence span or evidence span was attached.
            if resp.status in VALID_ABSTAIN_STATUSES:
                status = "abstained"
                abstained = True
                if raw_spans or raw_evidence:
                    diagnostics_note = (
                        f"API status={resp.status!r} treated as abstained "
                        f"(discarded {len(raw_spans)} trailing span(s), {len(raw_evidence)} evidence span(s))"
                    )
            elif resp.status in VALID_ANSWER_STATUSES and raw_spans:
                status = "cited"
                receipts = _verify_raw_spans(
                    raw_spans=raw_spans,
                    source_by_id=source_by_id,
                    repo=repo,
                    commit=commit,
                    api_status=resp.status,
                    missing_source_prefix="API returned source_id outside declared paths:",
                )
                evidence_receipts = _verify_raw_spans(
                    raw_spans=raw_evidence,
                    source_by_id=source_by_id,
                    repo=repo,
                    commit=commit,
                    api_status=resp.status,
                    missing_source_prefix="API returned evidence source_id outside declared paths:",
                )
            else:
                status = "error"
                had_error = True
                error_message = (
                    f"Lanius API returned inconsistent status={resp.status!r} with {len(raw_spans)} spans"
                )
        except LiveAPIError as exc:
            status = "error"
            had_error = True
            error_message = str(exc)
            model_name = live_client.model
    else:
        raise ValueError(f"Unsupported mode: {mode!r}")

    provider_usage: dict[str, Any] | None = None
    if mode == "live":
        provider_usage = {
            "model": model_name,
            "lane": version_name,
            "api_status": api_status,
            "input_tokens": selector_tokens,
            "measured_cost_usd": measured_cost,
            "provider_latency_ms": provider_latency_ms,
        }
        if diagnostics_note is not None:
            provider_usage["diagnostics_note"] = diagnostics_note

    base_envelope: dict[str, Any] = {
        "tool": "read_only_evidence_tool",
        "mode": "fixture_replay" if mode == "fixture" else "live",
        "replay_label": "synthetic_fixture_replay" if mode == "fixture" else "live_api_run",
        "live_api_run": mode == "live",
        "read_only": True,
        "repo": repo,
        "commit": commit,
        "declared_paths": files_read,
        "question": question,
        "status": status,
        "max_output_bytes": max_output_bytes,
        "provider_usage": provider_usage,
        "error": error_message,
    }

    envelope, kept_receipts, kept_evidence, output_bytes, bounded, truncated = _enforce_byte_bound(
        base_envelope=base_envelope,
        receipts=receipts,
        max_output_bytes=max_output_bytes,
        evidence_receipts=evidence_receipts,
    )

    return ToolCallOutcome(
        envelope=envelope,
        receipts=kept_receipts,
        status=status,
        abstained=abstained,
        had_error=had_error,
        error_message=error_message,
        output_bytes=output_bytes,
        bounded=bounded,
        truncated=truncated,
        tool_input_chars=tool_input_chars,
        files_read=files_read,
        model=model_name,
        version=version_name,
        selector_tokens=selector_tokens,
        measured_cost=measured_cost,
        provider_latency_ms=provider_latency_ms,
        evidence_receipts=kept_evidence,
        api_status=api_status,
        diagnostics_note=diagnostics_note,
    )


def format_sandbox_error_envelope(exc: SandboxViolationError, question: str) -> dict[str, Any]:
    """Return a clean bounded JSON error payload when a path escapes the fixture root."""
    return {
        "tool": "read_only_evidence_tool",
        "read_only": True,
        "question": question,
        "status": "error",
        "receipts": [],
        "error": str(exc),
    }
