/**
 * Pure TypeScript port of demo/sandbox.py read-only fixture-root containment.
 */

import {
  SANDBOX_DIRECTORIES,
  SANDBOX_SOURCES,
  SIMULATED_ESCAPE_SYMLINKS,
} from '../data/fixtures';
import type { SandboxCheckResult } from '../types/harness';

export function checkSandboxedPath(requestedPath: string): SandboxCheckResult {
  const trimmed = requestedPath;

  if (!trimmed || trimmed.includes('\0')) {
    return {
      requestedPath,
      allowed: false,
      exitCode: 3,
      normalizedPath: null,
      violationKind: 'MALFORMED_PATH',
      reason: 'Empty or malformed path rejected by sandbox',
    };
  }

  if (trimmed.startsWith('/') || trimmed.startsWith('\\') || /^[A-Za-z]:[\\/]/.test(trimmed)) {
    return {
      requestedPath,
      allowed: false,
      exitCode: 3,
      normalizedPath: null,
      violationKind: 'ABSOLUTE_PATH',
      reason: `Absolute path blocked outside fixture root: '${trimmed}'`,
    };
  }

  const posix = trimmed.replace(/\\/g, '/');
  const rawParts = posix.split('/').filter((part) => part.length > 0);
  if (rawParts.includes('..')) {
    return {
      requestedPath,
      allowed: false,
      exitCode: 3,
      normalizedPath: null,
      violationKind: 'PARENT_TRAVERSAL',
      reason: `Parent traversal '..' blocked outside fixture root: '${trimmed}'`,
    };
  }

  const cleanParts = rawParts.filter((part) => part !== '.');
  const normalized = cleanParts.join('/');

  const symlinkTarget = SIMULATED_ESCAPE_SYMLINKS[normalized];
  if (symlinkTarget !== undefined) {
    return {
      requestedPath,
      allowed: false,
      exitCode: 3,
      normalizedPath: normalized,
      violationKind: 'SYMLINK_ESCAPE',
      symlinkTarget,
      reason: `Resolved target escapes fixture root (symlink '${normalized}' -> '${symlinkTarget}' blocked)`,
    };
  }

  if (normalized === '' || SANDBOX_DIRECTORIES.has(normalized)) {
    return {
      requestedPath,
      allowed: false,
      exitCode: 3,
      normalizedPath: normalized || '.',
      violationKind: 'NOT_REGULAR_FILE',
      reason: `Target is not a regular file inside fixture root: '${trimmed}'`,
    };
  }

  const source = SANDBOX_SOURCES[normalized];
  if (!source) {
    return {
      requestedPath,
      allowed: false,
      exitCode: 3,
      normalizedPath: normalized,
      violationKind: 'NOT_FOUND',
      reason: `File not found inside fixture root: '${trimmed}'`,
    };
  }

  return {
    requestedPath,
    allowed: true,
    exitCode: 0,
    normalizedPath: normalized,
    violationKind: null,
    reason: `Read-only containment verified inside fixtures/sandbox_repo/ (SHA-256 ${source.sha256.slice(0, 12)}…)`,
    source,
  };
}
