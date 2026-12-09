"""Tests for Unicode code-point receipt invariants and outcome separation."""

from __future__ import annotations

import pytest

from demo.harness import load_fixture_bundle
from demo.models import SourceFile
from demo.receipt import build_and_verify_receipt, derive_line_range, grade_case_result, sha256_text


def test_unicode_code_point_offsets_and_utf8_byte_rejection() -> None:
    bundle, _gold = load_fixture_bundle()
    src = bundle.sources["src/queue_core/worker.py"]

    quote = (
        "heartbeat_lease enforces a strict 250 ms clock-skew tolerance (±250 ms);\n"
        "    any heartbeat exceeding 250 ms skew is rejected and triggers lease revocation."
    )
    cp_start = src.text.index(quote)
    cp_end = cp_start + len(quote)
    utf8_start = len(src.text[:cp_start].encode("utf-8"))
    utf8_end = len(src.text[:cp_end].encode("utf-8"))

    # Multi-byte Unicode characters (—, é, ï, µ) precede the span
    assert utf8_start != cp_start
    assert utf8_end != cp_end

    valid = build_and_verify_receipt(src, cp_start, cp_end, quote, expected_commit=bundle.commit)
    assert valid.valid_span is True
    assert (valid.start_line, valid.end_line) == (25, 26)
    assert src.text[valid.start : valid.end] == valid.quoted_text

    # UTF-8 byte offsets must fail validation rather than silently translating
    invalid = build_and_verify_receipt(src, utf8_start, utf8_end, quote, expected_commit=bundle.commit)
    assert invalid.valid_span is False
    assert invalid.validation_error is not None


def test_receipt_validation_and_outcome_separation() -> None:
    bundle, gold_labels = load_fixture_bundle()

    # Decoy legacy config produces valid_span=True yet right_evidence=False
    legacy = bundle.sources["src/queue_core/legacy_config.py"]
    decoy_q = "Deprecated v1 archive — legacy high-priority retry override: 9 attempts"
    d_start = legacy.text.index(decoy_q)
    decoy_rec = build_and_verify_receipt(legacy, d_start, d_start + len(decoy_q), decoy_q)
    assert decoy_rec.valid_span is True

    outcome, valid_span, right_ev = grade_case_result(
        [decoy_rec], abstained=False, gold_label=gold_labels["case_04_retry_override_decoy"]
    )
    assert outcome == "wrong_evidence_valid_span"
    assert valid_span is True
    assert right_ev is False

    # Error stays distinct from abstention
    err_outcome, err_valid, err_right = grade_case_result(
        [], abstained=False, gold_label=gold_labels["case_06_absent_kafka_broker"], error=True
    )
    assert err_outcome == "error"
    assert err_valid is None
    assert err_right is False

    # Clean abstention vs false abstention
    ok_abst, v_a, r_a = grade_case_result(
        [], abstained=True, gold_label=gold_labels["case_06_absent_kafka_broker"]
    )
    assert (ok_abst, v_a, r_a) == ("correct_abstention", None, False)

    bad_abst, v_b, r_b = grade_case_result(
        [], abstained=True, gold_label=gold_labels["case_01_direct_symbol"]
    )
    assert (bad_abst, v_b, r_b) == ("false_abstention", None, False)

    # Line range & digest/commit mismatch checks
    sample_text = "Café — line 1\nµs line 2\n"
    sample_src = SourceFile(
        source_id="s.txt",
        repo="acme-worker-queue",
        commit="c1",
        path="s.txt",
        sha256=sha256_text(sample_text),
        text=sample_text,
    )
    assert derive_line_range(sample_text, 0, 4) == (1, 1)
    assert derive_line_range(sample_text, 14, 16) == (2, 2)
    assert build_and_verify_receipt(sample_src, 0, 4, "Café", expected_commit="c2").valid_span is False
    assert build_and_verify_receipt(sample_src, 0, 4, "Café", expected_sha256="0" * 64).valid_span is False
    with pytest.raises(ValueError):
        derive_line_range(sample_text, 3, 3)


def test_tight_spans_and_evidence_pass_while_wrong_lines_and_decoys_fail() -> None:
    bundle, gold = load_fixture_bundle()

    # Exact tight atomic spans on the right file and target lines pass
    config = bundle.sources["src/queue_core/config.py"]
    worker = bundle.sources["src/queue_core/worker.py"]
    sched = bundle.sources["src/queue_core/scheduler.py"]
    legacy = bundle.sources["src/queue_core/legacy_config.py"]

    cases_and_quotes = [
        ("case_01_direct_symbol", config, "128"),
        ("case_02_lease_timeout_v2", config, "30 seconds"),
        ("case_03_unicode_heartbeat_skew", worker, "abs(observed_skew_ms) <= CLOCK_SKEW_TOLERANCE_MS"),
        ("case_04_retry_override_decoy", config, "5 retry attempts"),
        ("case_05_backoff_cap_bounded", sched, "60_000 ms"),
    ]
    for cid, src, q in cases_and_quotes:
        start = src.text.index(q)
        rc = build_and_verify_receipt(src, start, start + len(q), q, expected_commit=bundle.commit)
        assert rc.valid_span is True
        outcome, valid_span, right_ev = grade_case_result([rc], abstained=False, gold_label=gold[cid])
        assert (outcome, valid_span, right_ev) == ("correct_evidence", True, True), cid

    # Wrong line in right file (e.g. scheduler.py def line L14-15) MUST still fail
    wrong_sched = 'def compute_backoff_ms(attempt: int) -> int:\n    """Compute bounded exponential retry backoff in milliseconds.'
    ws_s = sched.text.index(wrong_sched)
    ws_rc = build_and_verify_receipt(sched, ws_s, ws_s + len(wrong_sched), wrong_sched, expected_commit=bundle.commit)
    assert grade_case_result([ws_rc], abstained=False, gold_label=gold["case_05_backoff_cap_bounded"]) == (
        "wrong_evidence_valid_span",
        True,
        False,
    )

    # Decoy primary span MUST NOT be rescued even if evidence_receipts contains the active file
    decoy_q = "Deprecated v1 archive — legacy high-priority retry override: 9 attempts"
    d_s = legacy.text.index(decoy_q)
    decoy_rc = build_and_verify_receipt(legacy, d_s, d_s + len(decoy_q), decoy_q, expected_commit=bundle.commit)
    active_q = "5 retry attempts"
    a_s = config.text.index(active_q)
    active_ev = build_and_verify_receipt(config, a_s, a_s + len(active_q), active_q, expected_commit=bundle.commit)
    assert grade_case_result(
        [decoy_rc],
        abstained=False,
        gold_label=gold["case_04_retry_override_decoy"],
        evidence_receipts=[active_ev],
    ) == ("wrong_evidence_valid_span", True, False)
