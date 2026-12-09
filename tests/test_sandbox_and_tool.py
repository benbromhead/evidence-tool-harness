"""Tests for strict read-only sandbox containment and bounded JSON tool output."""

from __future__ import annotations

import json
import os
import subprocess
import sys
from pathlib import Path

import pytest

from demo.harness import load_fixture_bundle
from demo.sandbox import SandboxViolationError, resolve_sandboxed_path
from demo.tool import invoke_evidence_tool


def test_sandbox_blocks_traversal_absolute_and_symlink_escapes(tmp_path: Path) -> None:
    outside_file = tmp_path / "outside_secret.txt"
    outside_file.write_text("do not read outside root\n", encoding="utf-8")

    root = tmp_path / "sandbox"
    root.mkdir()
    inside = root / "inside.txt"
    inside.write_text("safe content\n", encoding="utf-8")

    # Symlink placed inside sandbox pointing to a file outside sandbox
    escape_link = root / "escape.txt"
    escape_link.symlink_to(outside_file)

    assert resolve_sandboxed_path(root, "inside.txt") == inside.resolve()

    with pytest.raises(SandboxViolationError):
        resolve_sandboxed_path(root, "../outside_secret.txt")

    with pytest.raises(SandboxViolationError):
        resolve_sandboxed_path(root, str(outside_file))

    with pytest.raises(SandboxViolationError):
        resolve_sandboxed_path(root, "/etc/passwd")

    with pytest.raises(SandboxViolationError):
        resolve_sandboxed_path(root, "escape.txt")

    with pytest.raises(SandboxViolationError):
        resolve_sandboxed_path(root, "")


def test_evidence_tool_enforces_max_output_bytes_bound() -> None:
    bundle, _gold = load_fixture_bundle()

    # Normal bound keeps the verified receipt intact
    res_ok = invoke_evidence_tool(
        fixture_root=bundle.fixture_root,
        paths=["src/queue_core/worker.py", "docs/v2/runbook.md"],
        question="What clock-skew tolerance rule does heartbeat_lease enforce?",
        repo=bundle.repo,
        commit=bundle.commit,
        mode="fixture",
        max_output_bytes=2048,
    )
    assert res_ok.bounded is True
    assert res_ok.output_bytes <= 2048
    assert res_ok.truncated is False
    assert len(res_ok.receipts) == 1
    assert res_ok.receipts[0].valid_span is True
    assert res_ok.envelope["read_only"] is True

    # Tight bound drops receipts cleanly rather than overflowing max_output_bytes
    res_tight = invoke_evidence_tool(
        fixture_root=bundle.fixture_root,
        paths=["src/queue_core/worker.py"],
        question="What clock-skew tolerance rule does heartbeat_lease enforce?",
        repo=bundle.repo,
        commit=bundle.commit,
        mode="fixture",
        max_output_bytes=700,
    )
    assert res_tight.truncated is True
    assert res_tight.bounded is True
    assert res_tight.output_bytes <= 700
    assert res_tight.receipts == []


def test_standalone_evidence_tool_cli_and_sandbox_rejection() -> None:
    bundle, _gold = load_fixture_bundle()
    env = dict(os.environ)
    env.pop("LANIUS_API_KEY", None)

    ok_proc = subprocess.run(
        [
            sys.executable,
            "-m",
            "demo",
            "evidence-tool",
            "--root",
            str(bundle.fixture_root),
            "--paths",
            "src/queue_core/worker.py",
            "docs/v2/runbook.md",
            "--question",
            "What clock-skew tolerance rule does heartbeat_lease enforce?",
            "--mode",
            "fixture",
        ],
        capture_output=True,
        text=True,
        env=env,
        check=False,
    )
    assert ok_proc.returncode == 0, ok_proc.stderr
    payload = json.loads(ok_proc.stdout)
    assert payload["replay_label"] == "synthetic_fixture_replay"
    assert payload["live_api_run"] is False
    assert payload["bounded"] is True
    assert payload["output_bytes"] <= payload["max_output_bytes"]
    assert payload["receipts"][0]["valid_span"] is True

    # Traversal attempt must exit non-zero (3) with structured error and empty stdout
    bad_proc = subprocess.run(
        [
            sys.executable,
            "-m",
            "demo",
            "evidence-tool",
            "--root",
            str(bundle.fixture_root),
            "--paths",
            "../tasks.json",
            "--question",
            "Try escaping root",
            "--mode",
            "fixture",
        ],
        capture_output=True,
        text=True,
        env=env,
        check=False,
    )
    assert bad_proc.returncode == 3
    assert bad_proc.stdout == ""
    err_payload = json.loads(bad_proc.stderr)
    assert err_payload["status"] == "error"
    assert "traversal" in err_payload["error"].lower()
