"""Tests for tool-OFF vs tool-ON benchmark harness, CLI, and live mode guardrails."""

from __future__ import annotations

import io
import json
import os
import subprocess
import sys
import urllib.error
from pathlib import Path
from unittest.mock import patch

import pytest

from demo.harness import load_fixture_bundle
from demo.lanius_client import (
    LaniusExtractClient,
    LiveAPIError,
    LiveCapExceededError,
    LiveConfigError,
)
from demo.metrics import summarize_arm
from demo.models import MetricRow
from demo.runner import run_harness
from demo.tool import invoke_evidence_tool

REQUIRED_METRIC_FIELDS = {
    "case_id",
    "arm",
    "mode",
    "model",
    "version",
    "outcome",
    "valid_span",
    "right_evidence",
    "abstained",
    "end_to_end_ms",
    "tool_calls",
    "input_uncached_tokens",
    "input_cached_tokens",
    "output_tokens",
    "selector_tokens",
    "measured_cost",
}


def _run_cli(args: list[str], env_overrides: dict[str, str | None] | None = None) -> subprocess.CompletedProcess[str]:
    env = dict(os.environ)
    if env_overrides:
        for k, v in env_overrides.items():
            if v is None:
                env.pop(k, None)
            else:
                env[k] = v
    return subprocess.run(
        [sys.executable, "-m", "demo", *args],
        capture_output=True,
        text=True,
        env=env,
        check=False,
    )


def test_harness_fixture_invariants_and_native_baseline_wins() -> None:
    report = run_harness(mode="fixture")
    bundle, _gold = load_fixture_bundle()

    assert report["replay_label"] == "synthetic_fixture_replay"
    assert report["live_api_run"] is False
    assert report["sandbox_guardrails"]["blocks_parent_traversal"] is True
    assert report["sandbox_guardrails"]["blocks_absolute_path"] is True

    summaries = report["arm_summaries"]
    assert summaries["native_search_read"]["evidence_tool_enabled"] is False
    assert summaries["native_search_read"]["native_search_read_available"] is True
    assert summaries["native_plus_evidence_tool"]["evidence_tool_enabled"] is True
    assert summaries["native_plus_evidence_tool"]["native_search_read_available"] is True
    assert summaries["native_plus_evidence_tool"]["all_outputs_within_bound"] is True

    # Every row conforms to full metric schema and offline null token/cost rules
    for row in report["rows"]:
        assert REQUIRED_METRIC_FIELDS.issubset(row.keys())
        assert row["input_uncached_tokens"] is None
        assert row["input_cached_tokens"] is None
        assert row["output_tokens"] is None
        assert row["selector_tokens"] is None
        assert row["measured_cost"] is None
        for rc in row["receipts"]:
            src = bundle.sources[rc["source_id"]]
            assert rc["valid_span"] is True
            assert rc["commit"] == bundle.commit
            assert rc["submitted_text_sha256"] == src.sha256
            assert 0 <= rc["start"] < rc["end"] <= len(src.text)
            assert src.text[rc["start"] : rc["end"]] == rc["quoted_text"]

    by_case_arm = {(r["case_id"], r["arm"]): r for r in report["rows"]}

    # Native tool-OFF wins on direct single-file lookup (smaller byte footprint, zero tool overhead)
    n1 = by_case_arm[("case_01_direct_symbol", "native_search_read")]
    t1 = by_case_arm[("case_01_direct_symbol", "native_plus_evidence_tool")]
    assert n1["outcome"] == "correct_evidence"
    assert n1["returned_output_bytes"] < t1["returned_output_bytes"]

    # Native tool-OFF also wins accuracy on case_04 while tool-ON synthetic replay hits legacy decoy
    n4 = by_case_arm[("case_04_retry_override_decoy", "native_search_read")]
    t4 = by_case_arm[("case_04_retry_override_decoy", "native_plus_evidence_tool")]
    assert n4["outcome"] == "correct_evidence"
    assert t4["outcome"] == "wrong_evidence_valid_span"
    assert t4["valid_span"] is True
    assert t4["right_evidence"] is False

    # Tool-ON wins on case_05 (bounded JSON receipt + correct_evidence)
    t5 = by_case_arm[("case_05_backoff_cap_bounded", "native_plus_evidence_tool")]
    assert t5["outcome"] == "correct_evidence"
    assert t5["output_within_bound"] is True


def test_cli_fixture_and_live_guardrails(tmp_path: Path) -> None:
    out_json = tmp_path / "harness.json"
    proc = _run_cli(
        ["harness", "--mode", "fixture", "--json-out", str(out_json)],
        env_overrides={"LANIUS_API_KEY": None},
    )
    assert proc.returncode == 0, proc.stderr
    assert "SYNTHETIC FIXTURE REPLAY" in proc.stdout
    assert "Live API: not run" in proc.stdout
    data = json.loads(out_json.read_text(encoding="utf-8"))
    assert data["replay_label"] == "synthetic_fixture_replay"
    assert len(data["rows"]) == 12  # 6 cases x 2 arms

    # Missing key fails cleanly without falling back to fixture mode
    live_no_key = _run_cli(["harness", "--mode", "live"], env_overrides={"LANIUS_API_KEY": None})
    assert live_no_key.returncode == 2
    assert live_no_key.stdout == ""
    assert "LANIUS_API_KEY" in live_no_key.stderr

    # Cap exceeded fails pre-HTTP without leaking API key
    secret = "sk-lanius-DO-NOT-LEAK-TEST-SECRET"
    live_cap = _run_cli(
        ["harness", "--mode", "live", "--max-calls", "2"],
        env_overrides={"LANIUS_API_KEY": secret},
    )
    assert live_cap.returncode == 2
    assert "--max-calls" in live_cap.stderr
    assert secret not in live_cap.stdout
    assert secret not in live_cap.stderr


def test_live_client_contract_error_vs_abstain_and_key_redaction() -> None:
    bundle, _gold = load_fixture_bundle()
    src = bundle.sources["src/queue_core/worker.py"]
    secret = "sk-lanius-ECHO-SECRET-TEST-42"

    # 1. Echoing HTTP 401 error must redact the secret token
    err_body = json.dumps(
        {
            "request_id": "req_echo",
            "error": {"code": "unauthorized", "message": f"Rejected token {secret}", "details": {}},
        }
    ).encode("utf-8")
    http_err = urllib.error.HTTPError(
        url="https://api.lanius.ai/v1/extract",
        code=401,
        msg="Unauthorized",
        hdrs=None,  # type: ignore[arg-type]
        fp=io.BytesIO(err_body),
    )
    client = LaniusExtractClient(api_key=secret, max_calls=4)
    with patch("urllib.request.urlopen", side_effect=http_err):
        with pytest.raises(LiveAPIError) as exc_info:
            client.extract(question="skew?", sources=[src])
    assert secret not in str(exc_info.value)
    assert "[REDACTED]" in str(exc_info.value)

    # 2. URLError echoing secret must also redact
    with patch("urllib.request.urlopen", side_effect=urllib.error.URLError(f"proxy rejected {secret}")):
        with pytest.raises(LiveAPIError) as url_exc:
            client.extract(question="skew?", sources=[src])
    assert secret not in str(url_exc.value)
    assert "[REDACTED]" in str(url_exc.value)

    # 3. Malformed status='answered' with empty spans must be status='error', NOT abstained!
    bad_answered = json.dumps(
        {
            "request_id": "req_bad",
            "model": "osp-gen1",
            "lane": "short",
            "status": "answered",
            "uncertain": False,
            "confidence": 0.9,
            "spans": [],
            "diagnostics": {"latency_ms": 50.0},
            "billing": {"input_tokens": 120, "amount_nano_usd": 3600, "status": "settled"},
        }
    ).encode("utf-8")

    class _FakeResp:
        def __init__(self, body: bytes) -> None:
            self._body = body

        def __enter__(self) -> _FakeResp:
            return self

        def __exit__(self, *args: object) -> None:
            return None

        def read(self) -> bytes:
            return self._body

    with patch("urllib.request.urlopen", return_value=_FakeResp(bad_answered)):
        tool_res = invoke_evidence_tool(
            fixture_root=bundle.fixture_root,
            paths=["src/queue_core/worker.py"],
            question="skew?",
            repo=bundle.repo,
            commit=bundle.commit,
            mode="live",
            live_client=client,
        )
    assert tool_res.status == "error"
    assert tool_res.had_error is True
    assert tool_res.abstained is False

    # 4. Valid status='insufficient' with empty spans is clean abstention
    good_abstain = json.dumps(
        {
            "request_id": "req_abst",
            "model": "osp-gen1",
            "lane": "short",
            "status": "insufficient",
            "uncertain": True,
            "confidence": 0.05,
            "spans": [],
            "diagnostics": {"latency_ms": 42.5},
            "billing": {"input_tokens": 150, "amount_nano_usd": 4500, "status": "settled"},
        }
    ).encode("utf-8")
    with patch("urllib.request.urlopen", return_value=_FakeResp(good_abstain)):
        abst_res = invoke_evidence_tool(
            fixture_root=bundle.fixture_root,
            paths=["src/queue_core/worker.py"],
            question="kafka?",
            repo=bundle.repo,
            commit=bundle.commit,
            mode="live",
            live_client=client,
        )
    assert abst_res.status == "abstained"
    assert abst_res.abstained is True
    assert abst_res.had_error is False
    assert abst_res.selector_tokens == 150
    assert abst_res.measured_cost == pytest.approx(4500 / 1e9)

    # 5. Exceeding max_calls=4 raises LiveCapExceededError
    with pytest.raises(LiveCapExceededError):
        client.extract(question="fifth call", sources=[src])

    with pytest.raises(LiveConfigError):
        LaniusExtractClient(api_key="")


def test_tokens_per_success_and_always_abstain_recall() -> None:
    _bundle, gold = load_fixture_bundle()
    rows = [
        MetricRow(
            case_id=cid,
            arm="all_abstain",
            mode="live",
            model="dummy",
            version="v0",
            outcome="correct_abstention" if g["expected_status"] == "abstain" else "false_abstention",
            valid_span=None,
            right_evidence=False,
            abstained=True,
            end_to_end_ms=1.0,
            tool_calls=1,
            input_uncached_tokens=None,
            input_cached_tokens=None,
            output_tokens=None,
            selector_tokens=100,
            measured_cost=0.000003,
        )
        for cid, g in gold.items()
    ]
    summary = summarize_arm("all_abstain", rows, gold)
    assert summary.evidence_recall == 0.0
    assert summary.coverage == 0.0
    assert summary.abstention_accuracy == 1.0
    assert summary.tokens_per_success == 600.0
