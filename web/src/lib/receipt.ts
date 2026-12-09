/**
 * Strict Unicode code-point receipt verification matching demo/receipt.py.
 * Uses Array.from(text) code-point indexing so surrogate pairs / Unicode match Python's str slicing.
 */

import type { EvidenceReceipt, SourceFile } from '../types/harness';
import { sha256Text } from './sha256';

export function toCodePoints(text: string): string[] {
  return Array.from(text);
}

export function codePointLength(text: string): number {
  return Array.from(text).length;
}

export function codePointSlice(text: string, start: number, end: number): string {
  const cps = Array.from(text);
  return cps.slice(start, end).join('');
}

export function deriveLineRange(text: string, start: number, end: number): [number, number] {
  if (!Number.isInteger(start) || !Number.isInteger(end)) {
    throw new Error('start and end must be integers');
  }
  const cps = toCodePoints(text);
  if (!(0 <= start && start < end && end <= cps.length)) {
    throw new Error(`Code-point slice [${start}, ${end}) out of bounds for len(text)=${cps.length}`);
  }
  let startLine = 1;
  for (let i = 0; i < start; i += 1) {
    if (cps[i] === '\n') startLine += 1;
  }
  let endLine = startLine;
  for (let i = start; i < end - 1; i += 1) {
    if (cps[i] === '\n') endLine += 1;
  }
  return [startLine, endLine];
}

export interface VerifyReceiptParams {
  source: SourceFile;
  start: number;
  end: number;
  quotedText: string;
  status?: string;
  expectedCommit?: string;
  expectedSha256?: string;
}

export function buildAndVerifyReceipt(params: VerifyReceiptParams): EvidenceReceipt {
  const {
    source,
    start,
    end,
    quotedText,
    status = 'cited',
    expectedCommit,
    expectedSha256,
  } = params;

  const actualDigest = sha256Text(source.text);
  const cps = toCodePoints(source.text);

  const makeInvalid = (reason: string, s = start, e = end): EvidenceReceipt => ({
    source_id: source.source_id,
    repo: source.repo,
    commit: source.commit,
    path: source.path,
    submitted_text_sha256: actualDigest,
    start: s,
    end: e,
    start_line: null,
    end_line: null,
    quoted_text: quotedText,
    status,
    valid_span: false,
    validation_error: reason,
  });

  if (expectedSha256 !== undefined && actualDigest !== expectedSha256) {
    return makeInvalid(`Digest mismatch: expected ${expectedSha256}, got ${actualDigest}`);
  }

  if (actualDigest !== source.sha256) {
    return makeInvalid(`Pinned source digest mismatch: manifest=${source.sha256}, actual=${actualDigest}`);
  }

  if (expectedCommit !== undefined && source.commit !== expectedCommit) {
    return makeInvalid(`Commit mismatch: expected ${expectedCommit}, got ${source.commit}`);
  }

  if (!Number.isInteger(start) || !Number.isInteger(end)) {
    return makeInvalid('Offsets must be integers', -1, -1);
  }

  if (!(0 <= start && start < end && end <= cps.length)) {
    return makeInvalid(`Invalid code-point range [${start}, ${end}) for length ${cps.length}`);
  }

  const exactSlice = cps.slice(start, end).join('');
  if (exactSlice !== quotedText) {
    return makeInvalid('Exact slice mismatch: source.text[start:end] != span.text');
  }

  const [startLine, endLine] = deriveLineRange(source.text, start, end);
  return {
    source_id: source.source_id,
    repo: source.repo,
    commit: source.commit,
    path: source.path,
    submitted_text_sha256: actualDigest,
    start,
    end,
    start_line: startLine,
    end_line: endLine,
    quoted_text: quotedText,
    status,
    valid_span: true,
    validation_error: null,
  };
}
