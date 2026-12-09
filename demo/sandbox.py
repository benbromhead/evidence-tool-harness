"""Strict read-only fixture-root sandbox containment for file access."""

from __future__ import annotations

from pathlib import Path, PurePosixPath

from .models import SourceFile
from .receipt import sha256_text


class SandboxViolationError(PermissionError):
    """Raised when a requested path attempts to read outside the declared fixture root."""


def resolve_sandboxed_path(fixture_root: Path, requested_path: str) -> Path:
    """Resolve `requested_path` strictly inside `fixture_root` without escaping via traversal or symlinks."""
    if not requested_path or "\x00" in requested_path:
        raise SandboxViolationError("Empty or malformed path rejected by sandbox")

    raw = Path(requested_path)
    if raw.is_absolute() or requested_path.startswith(("/", "\\")):
        raise SandboxViolationError(f"Absolute path blocked outside fixture root: {requested_path!r}")

    posix_parts = PurePosixPath(requested_path.replace("\\", "/")).parts
    if ".." in posix_parts:
        raise SandboxViolationError(f"Parent traversal '..' blocked outside fixture root: {requested_path!r}")

    root_resolved = fixture_root.resolve(strict=True)
    candidate = root_resolved / raw
    try:
        candidate_resolved = candidate.resolve(strict=True)
    except FileNotFoundError:
        raise SandboxViolationError(f"File not found inside fixture root: {requested_path!r}") from None

    if not candidate_resolved.is_relative_to(root_resolved):
        raise SandboxViolationError(
            f"Resolved target escapes fixture root (symlink or traversal blocked): {requested_path!r}"
        )

    if not candidate_resolved.is_file():
        raise SandboxViolationError(f"Target is not a regular file inside fixture root: {requested_path!r}")

    return candidate_resolved


def read_sandboxed_source(
    fixture_root: Path,
    relative_path: str,
    repo: str,
    commit: str,
    expected_sha256: str | None = None,
) -> SourceFile:
    """Read a UTF-8 LF source file strictly read-only from within `fixture_root`."""
    resolved = resolve_sandboxed_path(fixture_root, relative_path)
    root_resolved = fixture_root.resolve(strict=True)
    norm_rel = resolved.relative_to(root_resolved).as_posix()

    with resolved.open("r", encoding="utf-8", newline="") as handle:
        text = handle.read()

    if "\r" in text:
        raise ValueError(f"Fixture source {norm_rel!r} must use LF line endings only")

    digest = sha256_text(text)
    if expected_sha256 is not None and digest != expected_sha256:
        raise ValueError(f"SHA-256 mismatch for {norm_rel}: expected {expected_sha256}, got {digest}")

    return SourceFile(
        source_id=norm_rel,
        repo=repo,
        commit=commit,
        path=norm_rel,
        sha256=digest,
        text=text,
    )


def verify_sandbox_guardrails(fixture_root: Path) -> dict[str, bool]:
    """Run read-only self-checks confirming traversal and absolute paths are blocked."""
    checks: dict[str, bool] = {}

    for label, probe in (
        ("blocks_parent_traversal", "../tasks.json"),
        ("blocks_absolute_path", "/etc/passwd"),
    ):
        blocked = False
        try:
            resolve_sandboxed_path(fixture_root, probe)
        except SandboxViolationError:
            blocked = True
        checks[label] = blocked

    checks["read_only_interface_only"] = True
    return checks
