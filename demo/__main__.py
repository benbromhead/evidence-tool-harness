"""CLI entrypoint: `python -m demo harness --mode fixture` and standalone `evidence-tool`."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from .lanius_client import (
    DEFAULT_MAX_CALLS,
    DEFAULT_MODEL,
    LaniusExtractClient,
    LiveAPIError,
    LiveCapExceededError,
    LiveConfigError,
)
from .runner import format_terminal_report, run_harness
from .sandbox import SandboxViolationError
from .tool import DEFAULT_MAX_OUTPUT_BYTES, format_sandbox_error_envelope, invoke_evidence_tool


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python -m demo",
        description="Read-only bounded JSON evidence tool and native host workflow comparison.",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    harness_cmd = sub.add_parser(
        "harness",
        help="Compare native search/read (tool-OFF) vs native + bounded read-only evidence tool (tool-ON).",
    )
    harness_cmd.add_argument(
        "--mode",
        choices=("fixture", "live"),
        default="fixture",
        help="fixture (offline synthetic replay, default) or live (opt-in Lanius API via LANIUS_API_KEY).",
    )
    harness_cmd.add_argument(
        "--max-calls",
        type=int,
        default=DEFAULT_MAX_CALLS,
        help=f"Maximum live Lanius API calls allowed in --mode live (default: {DEFAULT_MAX_CALLS}).",
    )
    harness_cmd.add_argument(
        "--model",
        default=DEFAULT_MODEL,
        help=f"Lanius model name for --mode live (default: {DEFAULT_MODEL}).",
    )
    harness_cmd.add_argument(
        "--effort",
        choices=("fast", "auto", "max"),
        default="auto",
        help="Lanius extraction effort setting for --mode live (default: auto).",
    )
    harness_cmd.add_argument(
        "--cases",
        nargs="+",
        default=None,
        help="Optional subset of case_ids to run.",
    )
    harness_cmd.add_argument(
        "--json-out",
        type=Path,
        default=None,
        help="Optional path to write full machine-readable JSON output.",
    )

    tool = sub.add_parser(
        "evidence-tool",
        help="Host-neutral read-only JSON tool accepting explicit sandboxed paths and a question.",
    )
    tool.add_argument("--root", type=Path, required=True, help="Declared read-only fixture root directory.")
    tool.add_argument("--paths", nargs="+", required=True, help="Explicit relative paths inside --root.")
    tool.add_argument("--question", required=True, help="Question to extract verified evidence for.")
    tool.add_argument("--repo", default="acme-worker-queue", help="Repository identifier for receipts.")
    tool.add_argument("--commit", default="e5f05a9b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f", help="Pinned commit ID.")
    tool.add_argument(
        "--max-output-bytes",
        type=int,
        default=DEFAULT_MAX_OUTPUT_BYTES,
        help=f"Maximum UTF-8 bytes allowed for the JSON tool output (default: {DEFAULT_MAX_OUTPUT_BYTES}).",
    )
    tool.add_argument(
        "--mode",
        choices=("fixture", "live"),
        default="fixture",
        help="fixture (offline local bounded tool) or live (opt-in Lanius API via LANIUS_API_KEY).",
    )
    tool.add_argument("--max-calls", type=int, default=1, help="Max live calls for a single tool invocation.")
    tool.add_argument("--model", default=DEFAULT_MODEL, help="Lanius model for --mode live.")
    tool.add_argument("--effort", choices=("fast", "auto", "max"), default="auto", help="Lanius effort setting.")
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    if args.command == "harness":
        try:
            report = run_harness(
                mode=args.mode,
                case_ids=args.cases,
                max_calls=args.max_calls,
                model=args.model,
                effort=args.effort,
            )
        except (LiveConfigError, LiveCapExceededError, LiveAPIError) as exc:
            print(f"ERROR: {exc}", file=sys.stderr)
            return 2
        except ValueError as exc:
            print(f"ERROR: {exc}", file=sys.stderr)
            return 1

        print(format_terminal_report(report))
        if args.json_out is not None:
            args.json_out.parent.mkdir(parents=True, exist_ok=True)
            args.json_out.write_text(
                json.dumps(report, indent=2, ensure_ascii=False) + "\n",
                encoding="utf-8",
            )
        return 0

    if args.command == "evidence-tool":
        live_client: LaniusExtractClient | None = None
        if args.mode == "live":
            try:
                live_client = LaniusExtractClient(
                    model=args.model,
                    effort=args.effort,
                    max_calls=args.max_calls,
                )
            except (LiveConfigError, LiveCapExceededError) as exc:
                print(f"ERROR: {exc}", file=sys.stderr)
                return 2
        try:
            outcome = invoke_evidence_tool(
                fixture_root=args.root,
                paths=args.paths,
                question=args.question,
                repo=args.repo,
                commit=args.commit,
                mode=args.mode,
                max_output_bytes=args.max_output_bytes,
                live_client=live_client,
            )
        except SandboxViolationError as exc:
            err_env = format_sandbox_error_envelope(exc, args.question)
            print(json.dumps(err_env, indent=2, ensure_ascii=False), file=sys.stderr)
            return 3
        except ValueError as exc:
            print(f"ERROR: {exc}", file=sys.stderr)
            return 1

        print(json.dumps(outcome.envelope, indent=2, ensure_ascii=False))
        return 0 if not outcome.had_error else 2

    parser.error(f"Unknown command: {args.command}")
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
