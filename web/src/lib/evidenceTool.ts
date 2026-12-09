/**
 * Pure TypeScript port of demo/tool.py:
 * - Read-only sandbox verification over explicit paths
 * - Deterministic local extraction & fixture replay span verification
 * - Exact two-pass UTF-8 byte-budget enforcement matching Python's json.dumps(..., ensure_ascii=False)
 */

import { TASKS_MANIFEST, TOOL_REPLAY } from '../data/fixtures';
import type {
  EvidenceReceipt,
  PlaygroundRunResult,
  SandboxCheckResult,
  SandboxErrorEnvelope,
  SourceFile,
  ToolEnvelope,
} from '../types/harness';
import { buildAndVerifyReceipt, toCodePoints } from './receipt';
import { checkSandboxedPath } from './sandbox';
import { utf8ByteLength } from './sha256';

const STOPWORDS = new Set([
  'a', 'an', 'and', 'applies', 'are', 'as', 'at', 'be', 'before', 'by', 'does',
  'for', 'from', 'in', 'is', 'not', 'of', 'on', 'or', 'the', 'to', 'under',
  'what', 'which', 'with',
]);

const TOKEN_RE = /[A-Za-z_][A-Za-z0-9_\-+]*|[±µ€¥$]/g;
const ABSENCE_MARKERS = [
  'no kafka',
  'not implemented',
  'no kafka consumer group rebalance timeout',
];

/**
 * Matches Python `json.dumps(obj, ensure_ascii=False)` spacing (`", "` and `": "`)
 * so UTF-8 byte counts match the CLI tool exactly (e.g., 1089 bytes on the sample call).
 */
export function pythonJsonDumps(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => pythonJsonDumps(item)).join(', ')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>);
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}: ${pythonJsonDumps(v)}`).join(', ')}}`;
}

function extractQueryTokens(question: string): { keywords: Set<string>; identifiers: Set<string> } {
  const matches = question.match(TOKEN_RE) ?? [];
  const keywords = new Set<string>();
  const identifiers = new Set<string>();
  for (const tok of matches) {
    const low = tok.toLowerCase();
    if (STOPWORDS.has(low) || (low.length === 1 && low !== '±' && low !== 'µ')) {
      continue;
    }
    keywords.add(low);
    const hasInnerUpper = Array.from(tok.slice(1)).some((c) => c >= 'A' && c <= 'Z');
    const hasLower = Array.from(tok).some((c) => c >= 'a' && c <= 'z');
    if (tok.includes('_') || (hasInnerUpper && hasLower)) {
      identifiers.add(tok);
    }
  }
  return { keywords, identifiers };
}

function idfWeights(documents: string[], keywords: Set<string>): Map<string, number> {
  const nDocs = Math.max(1, documents.length);
  const lowDocs = documents.map((d) => d.toLowerCase());
  const weights = new Map<string, number>();
  for (const kw of keywords) {
    const df = lowDocs.reduce((acc, doc) => acc + (doc.includes(kw) ? 1 : 0), 0);
    weights.set(kw, Math.log((nDocs + 1.0) / (df + 1.0)) + 1.0);
  }
  return weights;
}

interface LineSpan {
  startCp: number;
  endCp: number;
  text: string;
}

function lineSpans(text: string): LineSpan[] {
  const cps = toCodePoints(text);
  const spans: LineSpan[] = [];
  let lineStart = 0;
  for (let i = 0; i < cps.length; i += 1) {
    if (cps[i] === '\n') {
      spans.push({
        startCp: lineStart,
        endCp: i,
        text: cps.slice(lineStart, i).join(''),
      });
      lineStart = i + 1;
    }
  }
  if (lineStart < cps.length) {
    spans.push({
      startCp: lineStart,
      endCp: cps.length,
      text: cps.slice(lineStart).join(''),
    });
  }
  return spans;
}

interface BlockSpan {
  startCp: number;
  endCp: number;
  text: string;
}

function logicalBlocks(source: SourceFile): BlockSpan[] {
  const cps = toCodePoints(source.text);
  const lines = lineSpans(source.text);
  const blocks: BlockSpan[] = [];

  const addTrimmed = (startCp: number, endCp: number): void => {
    const raw = cps.slice(startCp, endCp).join('');
    if (!raw.trim()) return;
    const leadingMatch = raw.match(/^\s*/);
    const trailingMatch = raw.match(/\s*$/);
    const lead = leadingMatch ? toCodePoints(leadingMatch[0]).length : 0;
    const trail = trailingMatch ? toCodePoints(trailingMatch[0]).length : 0;
    const s = startCp + lead;
    const e = endCp - trail;
    if (s < e) {
      blocks.push({ startCp: s, endCp: e, text: cps.slice(s, e).join('') });
    }
  };

  const n = lines.length;
  for (let i = 0; i < n; i += 1) {
    const line = lines[i];
    if (!line) continue;
    const stripped = line.text.trim();
    if (!stripped || stripped === '"""' || stripped === "'''") continue;
    let endI = i;
    while (endI + 1 < Math.min(n, i + 4)) {
      const nextLine = lines[endI + 1];
      const curLine = lines[endI];
      if (!nextLine || !curLine) break;
      const nxt = nextLine.text;
      const nxtS = nxt.trim();
      if (!nxtS || nxtS === '"""' || nxtS === "'''") break;
      const curTrimEnd = curLine.text.trimEnd();
      const continuation =
        nxt.startsWith('    ') &&
        !['-', 'def ', 'class ', 'if ', 'return '].some((p) => nxtS.startsWith(p)) &&
        (curTrimEnd.endsWith(';') ||
          curTrimEnd.endsWith(',') ||
          curTrimEnd.endsWith('(') ||
          ['ACTIVE_', 'DEPRECATED_', 'heartbeat_lease', 'compute_backoff_ms'].some((p) =>
            stripped.startsWith(p),
          ) ||
          ['"', ')', 'any ', 'starting '].some((p) => nxtS.startsWith(p)));
      if (continuation) {
        endI += 1;
        if (nxtS === ')') break;
      } else {
        break;
      }
    }
    const endLine = lines[endI];
    if (endLine) {
      addTrimmed(line.startCp, endLine.endCp);
    }
  }

  const seen = new Set<string>();
  const out: BlockSpan[] = [];
  for (const b of blocks) {
    const key = `${b.startCp}:${b.endCp}`;
    if (!seen.has(key)) {
      seen.add(key);
      out.push(b);
    }
  }
  return out;
}

function isAbsenceOnlyPassage(text: string, question: string): boolean {
  const low = text.toLowerCase();
  const qLow = question.toLowerCase();
  if (ABSENCE_MARKERS.some((m) => low.includes(m))) {
    if (['kafka', 'rabbitmq', 'broker', 'rebalance'].some((t) => qLow.includes(t))) {
      return true;
    }
  }
  return false;
}

function adHocLocalExtract(
  sources: SourceFile[],
  question: string,
  commit: string,
  maxSpans: number,
): { receipts: EvidenceReceipt[]; abstained: boolean } {
  const { keywords, identifiers } = extractQueryTokens(question);
  const weights = idfWeights(
    sources.map((s) => s.text),
    keywords,
  );
  const wantsActive = ['active', 'v2'].some((w) => question.toLowerCase().includes(w));

  interface ScoredCandidate {
    score: number;
    src: SourceFile;
    start: number;
    end: number;
    text: string;
    cov: number;
  }

  const candidates: ScoredCandidate[] = [];

  for (const src of sources) {
    for (const block of logicalBlocks(src)) {
      const low = block.text.toLowerCase();
      const matched = Array.from(keywords).filter((kw) => low.includes(kw));
      if (matched.length === 0) continue;

      let score = matched.reduce((acc, kw) => acc + (weights.get(kw) ?? 1.0), 0);
      for (const ident of identifiers) {
        if (block.text.includes(ident)) {
          score += 2.5;
        }
      }
      if (wantsActive) {
        if (low.includes('deprecated') || low.includes('superseded') || src.path.toLowerCase().includes('v1')) {
          score -= 5.0;
        }
        if (low.includes('active v2') || src.path.toLowerCase().includes('v2')) {
          score += 2.0;
        }
      }
      score -= block.text.length / 1500.0;
      const cov = matched.length / Math.max(1, keywords.size);
      candidates.push({
        score,
        src,
        start: block.startCp,
        end: block.endCp,
        text: block.text,
        cov,
      });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0];
  if (!best || best.cov < 0.25 || isAbsenceOnlyPassage(best.text, question)) {
    return { receipts: [], abstained: true };
  }

  // Pick top non-overlapping candidates up to maxSpans (so slider truncation is interactive when multiple spans match)
  const chosen: ScoredCandidate[] = [];
  for (const cand of candidates) {
    if (chosen.length >= maxSpans) break;
    if (cand.cov < 0.25 || isAbsenceOnlyPassage(cand.text, question)) continue;
    if (chosen.length > 0 && cand.score < best.score * 0.55) continue;
    const overlapsExisting = chosen.some(
      (c) => c.src.path === cand.src.path && cand.start < c.end && cand.end > c.start,
    );
    if (!overlapsExisting) {
      chosen.push(cand);
    }
  }

  const receipts = chosen.map((cand) =>
    buildAndVerifyReceipt({
      source: cand.src,
      start: cand.start,
      end: cand.end,
      quotedText: cand.text,
      status: 'cited',
      expectedCommit: commit,
    }),
  );

  return { receipts, abstained: receipts.length === 0 };
}

function enforceByteBound(
  baseEnvelope: Omit<ToolEnvelope, 'truncated' | 'receipts' | 'bounded' | 'output_bytes'>,
  receipts: EvidenceReceipt[],
  maxOutputBytes: number,
): {
  envelope: ToolEnvelope;
  keptReceipts: EvidenceReceipt[];
  serializedJson: string;
  outputBytes: number;
  bounded: boolean;
  truncated: boolean;
} {
  const kept = [...receipts];
  let truncated = false;

  const measure = (recs: EvidenceReceipt[], isTrunc: boolean): { env: ToolEnvelope; raw: string; size: number } => {
    const env: ToolEnvelope = {
      ...baseEnvelope,
      truncated: isTrunc,
      receipts: recs,
      bounded: true,
      output_bytes: 0,
    };
    const pass1 = pythonJsonDumps(env);
    env.output_bytes = utf8ByteLength(pass1);
    let pass2 = pythonJsonDumps(env);
    let len2 = utf8ByteLength(pass2);
    if (len2 !== env.output_bytes) {
      env.output_bytes = len2;
      pass2 = pythonJsonDumps(env);
      len2 = utf8ByteLength(pass2);
    }
    return { env, raw: pass2, size: len2 };
  };

  let current = measure(kept, truncated);
  while (current.size > maxOutputBytes && kept.length > 0) {
    kept.pop();
    truncated = true;
    current = measure(kept, truncated);
  }

  const bounded = current.size <= maxOutputBytes;
  if (!bounded) {
    current.env.bounded = false;
    const passA = pythonJsonDumps(current.env);
    current.env.output_bytes = utf8ByteLength(passA);
    const passB = pythonJsonDumps(current.env);
    current.raw = passB;
    current.size = utf8ByteLength(passB);
  }

  return {
    envelope: current.env,
    keptReceipts: kept,
    serializedJson: current.raw,
    outputBytes: current.size,
    bounded,
    truncated,
  };
}

export interface RunPlaygroundParams {
  paths: string[];
  question: string;
  maxOutputBytes: number;
  maxSpans?: number;
  /** Optional case_id to replay exact tool_replay.json spans when paths cover the case. */
  replayCaseId?: string | null;
}

export function runEvidenceToolPlayground(params: RunPlaygroundParams): PlaygroundRunResult {
  const { paths, question, maxOutputBytes, maxSpans = 3, replayCaseId = null } = params;
  const checks: SandboxCheckResult[] = paths.map((p) => checkSandboxedPath(p));
  const firstViolation = checks.find((c) => !c.allowed);

  if (paths.length === 0) {
    const emptyErr: SandboxErrorEnvelope = {
      tool: 'read_only_evidence_tool',
      read_only: true,
      question,
      status: 'error',
      receipts: [],
      error: 'At least one explicit relative path is required inside fixtures/sandbox_repo/',
      exit_code: 3,
      violation_kind: 'MALFORMED_PATH',
    };
    const serialized = pythonJsonDumps(emptyErr);
    return {
      blocked: true,
      sandboxChecks: checks,
      envelope: emptyErr,
      serializedJson: serialized,
      outputBytes: utf8ByteLength(serialized),
      maxOutputBytes,
      bounded: utf8ByteLength(serialized) <= maxOutputBytes,
      truncated: false,
      droppedReceiptCount: 0,
      totalCandidateReceipts: 0,
      toolInputChars: 0,
      allCandidateReceipts: [],
      keptReceipts: [],
    };
  }

  if (firstViolation) {
    const errEnv: SandboxErrorEnvelope = {
      tool: 'read_only_evidence_tool',
      read_only: true,
      question,
      status: 'error',
      receipts: [],
      error: firstViolation.reason,
      exit_code: 3,
      violation_kind: firstViolation.violationKind ?? 'MALFORMED_PATH',
    };
    const serialized = pythonJsonDumps(errEnv);
    return {
      blocked: true,
      sandboxChecks: checks,
      envelope: errEnv,
      serializedJson: serialized,
      outputBytes: utf8ByteLength(serialized),
      maxOutputBytes,
      bounded: utf8ByteLength(serialized) <= maxOutputBytes,
      truncated: false,
      droppedReceiptCount: 0,
      totalCandidateReceipts: 0,
      toolInputChars: 0,
      allCandidateReceipts: [],
      keptReceipts: [],
    };
  }

  const sources: SourceFile[] = [];
  const sourceById = new Map<string, SourceFile>();
  for (const check of checks) {
    if (check.source && !sourceById.has(check.source.source_id)) {
      sources.push(check.source);
      sourceById.set(check.source.source_id, check.source);
    }
  }

  const filesRead = sources.map((s) => s.path);
  const toolInputChars = sources.reduce((acc, s) => acc + s.codePoints, 0);

  let receipts: EvidenceReceipt[] = [];
  let status: 'cited' | 'abstained' | 'error' = 'cited';

  const replayEntry = replayCaseId ? TOOL_REPLAY.cases[replayCaseId] : undefined;
  if (replayEntry && maxSpans === 1) {
    if (replayEntry.spans.length === 0) {
      status = 'abstained';
      receipts = [];
    } else {
      status = 'cited';
      receipts = replayEntry.spans.map((sp) => {
        const src = sourceById.get(sp.source_id);
        if (!src) {
          return {
            source_id: sp.source_id,
            repo: TASKS_MANIFEST.repo,
            commit: TASKS_MANIFEST.commit,
            path: sp.source_id,
            submitted_text_sha256: '',
            start: sp.start,
            end: sp.end,
            start_line: null,
            end_line: null,
            quoted_text: sp.text,
            status: replayEntry.status,
            valid_span: false,
            validation_error: `Span source_id '${sp.source_id}' was not in declared paths`,
          };
        }
        return buildAndVerifyReceipt({
          source: src,
          start: sp.start,
          end: sp.end,
          quotedText: sp.text,
          status: replayEntry.status,
          expectedCommit: TASKS_MANIFEST.commit,
        });
      });
    }
  } else {
    const extracted = adHocLocalExtract(sources, question, TASKS_MANIFEST.commit, maxSpans);
    receipts = extracted.receipts;
    status = extracted.abstained ? 'abstained' : 'cited';
  }

  const baseEnvelope: Omit<ToolEnvelope, 'truncated' | 'receipts' | 'bounded' | 'output_bytes'> = {
    tool: 'read_only_evidence_tool',
    mode: 'fixture_replay',
    replay_label: 'synthetic_fixture_replay',
    live_api_run: false,
    read_only: true,
    repo: TASKS_MANIFEST.repo,
    commit: TASKS_MANIFEST.commit,
    declared_paths: filesRead,
    question,
    status,
    max_output_bytes: maxOutputBytes,
    provider_usage: null,
    error: null,
  };

  const boundedResult = enforceByteBound(baseEnvelope, receipts, maxOutputBytes);

  return {
    blocked: false,
    sandboxChecks: checks,
    envelope: boundedResult.envelope,
    serializedJson: boundedResult.serializedJson,
    outputBytes: boundedResult.outputBytes,
    maxOutputBytes,
    bounded: boundedResult.bounded,
    truncated: boundedResult.truncated,
    droppedReceiptCount: receipts.length - boundedResult.keptReceipts.length,
    totalCandidateReceipts: receipts.length,
    toolInputChars,
    allCandidateReceipts: receipts,
    keptReceipts: boundedResult.keptReceipts,
  };
}
