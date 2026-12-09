import { useMemo } from 'react';
import {
  CheckCircle2,
  XCircle,
  MinusCircle,
  FileCode2,
  AlertTriangle,
  Sparkles,
} from 'lucide-react';
import {
  CASE_SHORT_LABELS,
  GOLD_LABELS,
  SANDBOX_FILE_PATHS,
  SANDBOX_SOURCES,
  TASKS_MANIFEST,
} from '../data/fixtures';
import { toCodePoints } from '../lib/receipt';
import type {
  BenchmarkReplayReport,
  BenchmarkRow,
  EvidenceReceipt,
  SourceFile,
} from '../types/harness';

interface CaseInspectorProps {
  report: BenchmarkReplayReport;
  selectedCaseId: string;
  onSelectCase: (caseId: string) => void;
  selectedFilePath: string;
  onSelectFilePath: (path: string) => void;
}

interface HighlightSpan {
  start: number;
  end: number;
  arm: 'off' | 'on';
  isRight: boolean;
}

function renderLineWithHighlights(
  lineCps: string[],
  lineStartCp: number,
  spans: HighlightSpan[],
): React.ReactNode {
  const lineEndCp = lineStartCp + lineCps.length;
  const overlapping = spans.filter((s) => s.start < lineEndCp && s.end > lineStartCp);
  if (overlapping.length === 0) {
    return lineCps.join('');
  }

  // Build non-overlapping segments along the line's code points using pure React elements
  const boundaries = new Set<number>([0, lineCps.length]);
  for (const s of overlapping) {
    boundaries.add(Math.max(0, s.start - lineStartCp));
    boundaries.add(Math.min(lineCps.length, s.end - lineStartCp));
  }
  const sorted = Array.from(boundaries).sort((a, b) => a - b);

  const nodes: React.ReactNode[] = [];
  for (let i = 0; i < sorted.length - 1; i += 1) {
    const segStart = sorted[i] ?? 0;
    const segEnd = sorted[i + 1] ?? 0;
    if (segStart >= segEnd) continue;
    const absStart = lineStartCp + segStart;
    const text = lineCps.slice(segStart, segEnd).join('');

    const matching = overlapping.filter((s) => s.start <= absStart && s.end > absStart);
    if (matching.length === 0) {
      nodes.push(<span key={`plain-${segStart}`}>{text}</span>);
    } else {
      const hasOn = matching.some((m) => m.arm === 'on');
      const hasOff = matching.some((m) => m.arm === 'off');
      const anyWrong = matching.some((m) => !m.isRight);

      let cls = 'rounded-xs px-0.5 ';
      if (anyWrong) {
        cls += 'bg-rose-200/80 text-rose-950 ring-1 ring-rose-300';
      } else if (hasOn && hasOff) {
        cls += 'bg-teal-200/80 text-teal-950 ring-1 ring-teal-400';
      } else if (hasOn) {
        cls += 'bg-emerald-200/80 text-emerald-950 ring-1 ring-emerald-300';
      } else {
        cls += 'bg-blue-200/80 text-blue-950 ring-1 ring-blue-300';
      }

      nodes.push(
        <mark key={`mark-${segStart}`} className={cls}>
          {text}
        </mark>,
      );
    }
  }
  return nodes;
}

function OutcomeBadge({ row }: { row: BenchmarkRow }) {
  if (row.outcome === 'correct_evidence') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
        <CheckCircle2 className="h-3.5 w-3.5" />
        Correct Answer
      </span>
    );
  }
  if (row.outcome === 'correct_abstention') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-semibold text-sky-900">
        <MinusCircle className="h-3.5 w-3.5" />
        Correct &apos;Not found&apos;
      </span>
    );
  }
  if (row.outcome === 'false_abstention') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
        <MinusCircle className="h-3.5 w-3.5" />
        Missed (said &apos;Not found&apos;)
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-800">
      <XCircle className="h-3.5 w-3.5" />
      {row.outcome === 'wrong_evidence_valid_span' ? 'Real quote, wrong file/line' : row.outcome}
    </span>
  );
}

function ReceiptDetail({
  receipt,
  isRight,
  onClickPath,
}: {
  receipt: EvidenceReceipt;
  isRight: boolean;
  onClickPath: (path: string) => void;
}) {
  return (
    <div
      className={`mt-2 rounded-lg border p-2.5 text-xs ${
        isRight
          ? 'border-emerald-200 bg-emerald-50/50'
          : 'border-rose-200 bg-rose-50/60'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
        <button
          type="button"
          onClick={() => onClickPath(receipt.path)}
          className="font-mono font-semibold text-slate-900 underline decoration-slate-300 underline-offset-2 hover:text-blue-700"
        >
          {receipt.path}
        </button>
        <div className="flex items-center gap-1.5 font-mono text-[10px]">
          <span className="rounded bg-white px-1.5 py-0.5 text-slate-700 ring-1 ring-slate-200">
            L{receipt.start_line}–L{receipt.end_line}
          </span>
          <span
            className={`rounded px-1.5 py-0.5 font-semibold ${
              receipt.valid_span ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
            }`}
          >
            {receipt.valid_span ? 'exact quote' : 'mismatch'}
          </span>
        </div>
      </div>
      <pre className="mt-1.5 overflow-x-auto rounded border border-slate-200/80 bg-white px-2.5 py-1.5 font-mono text-[11px] leading-snug text-slate-800">
        {receipt.quoted_text}
      </pre>
      {!isRight && receipt.valid_span && (
        <p className="mt-1.5 flex items-center gap-1 text-[11px] font-medium text-rose-800">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          Real quote from the file, but not the lines that answer the question.
        </p>
      )}
    </div>
  );
}

export function CaseInspector({
  report,
  selectedCaseId,
  onSelectCase,
  selectedFilePath,
  onSelectFilePath,
}: CaseInspectorProps) {
  const activeTask = useMemo(
    () => TASKS_MANIFEST.cases.find((c) => c.case_id === selectedCaseId) ?? TASKS_MANIFEST.cases[0],
    [selectedCaseId],
  );

  const gold = activeTask ? GOLD_LABELS.labels[activeTask.case_id] : undefined;

  const { offRow, onRow } = useMemo(() => {
    const id = activeTask?.case_id ?? '';
    return {
      offRow: report.rows.find((r) => r.case_id === id && r.arm === 'native_search_read'),
      onRow: report.rows.find(
        (r) => r.case_id === id && r.arm === 'native_plus_evidence_tool',
      ),
    };
  }, [activeTask, report]);

  const activeSource: SourceFile | undefined =
    SANDBOX_SOURCES[selectedFilePath] ?? SANDBOX_SOURCES['src/queue_core/worker.py'];

  const activeSpans = useMemo<HighlightSpan[]>(() => {
    if (!activeSource) return [];
    const spans: HighlightSpan[] = [];
    if (offRow) {
      for (const r of offRow.receipts) {
        if (r.path === activeSource.path && r.valid_span) {
          spans.push({ start: r.start, end: r.end, arm: 'off', isRight: offRow.right_evidence });
        }
      }
    }
    if (onRow) {
      for (const r of onRow.receipts) {
        if (r.path === activeSource.path && r.valid_span) {
          spans.push({ start: r.start, end: r.end, arm: 'on', isRight: onRow.right_evidence });
        }
      }
    }
    return spans;
  }, [activeSource, offRow, onRow]);

  const codeLines = useMemo(() => {
    if (!activeSource) return [];
    const cps = toCodePoints(activeSource.text);
    const result: { lineNum: number; startCp: number; cps: string[] }[] = [];
    let start = 0;
    let lineNum = 1;
    for (let i = 0; i < cps.length; i += 1) {
      if (cps[i] === '\n') {
        result.push({ lineNum, startCp: start, cps: cps.slice(start, i) });
        start = i + 1;
        lineNum += 1;
      }
    }
    if (start <= cps.length) {
      result.push({ lineNum, startCp: start, cps: cps.slice(start) });
    }
    return result;
  }, [activeSource]);

  const caseRelevantFiles = useMemo(() => {
    const set = new Set<string>();
    offRow?.files_read.forEach((f) => set.add(f));
    onRow?.files_read.forEach((f) => set.add(f));
    return set;
  }, [offRow, onRow]);

  if (!activeTask || !offRow || !onRow) return null;

  return (
    <section
      id="case-inspector"
      className="rounded-xl border border-slate-200 bg-white shadow-2xs"
    >
      {/* Header + 6-case selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Task-by-Task Answer &amp; Source Inspector
          </h2>
          <p className="text-xs text-slate-600">
            Compare <strong>Native search &amp; file reads</strong> vs.{' '}
            <strong>Native search + bounded osp-gen1 tool</strong> side by side and inspect the
            exact lines each setup quoted.
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {TASKS_MANIFEST.cases.map((t) => {
            const active = t.case_id === activeTask.case_id;
            return (
              <button
                key={t.case_id}
                type="button"
                onClick={() => onSelectCase(t.case_id)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                  active
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-slate-100'
                }`}
              >
                {CASE_SHORT_LABELS[t.case_id] ?? t.case_id}
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-4 p-5">
        {/* Task prompt & Gold expectation */}
        <div className="flex flex-wrap items-start justify-between gap-4 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-900">
                {CASE_SHORT_LABELS[activeTask.case_id] ?? activeTask.case_id}
              </span>
              <span className="rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
                {activeTask.category.replace(/_/g, ' ')}
              </span>
            </div>
            <p className="text-sm font-medium text-slate-900">{activeTask.question}</p>
          </div>
          {gold && (
            <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs">
              <div className="flex items-center gap-1.5 font-semibold text-slate-700">
                <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                <span>Reference Answer</span>
              </div>
              <p className="mt-0.5 text-slate-800">
                {gold.expected_status === 'abstain'
                  ? "Should say 'Not found' (this feature does not exist in the codebase)"
                  : gold.expected_answer}
              </p>
              {gold.decoy_paths.length > 0 && (
                <p className="mt-0.5 font-mono text-[10px] text-rose-700">
                  Trap files: {gold.decoy_paths.join(', ')}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Side-by-side Arm Trace Cards */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Native search & file reads */}
          <div className="rounded-xl border border-blue-200/80 bg-blue-50/20 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-blue-600" />
                <h3 className="text-sm font-bold text-slate-900">Native search &amp; file reads</h3>
              </div>
              <OutcomeBadge row={offRow} />
            </div>

            <dl className="mt-3 grid grid-cols-4 gap-2 rounded-lg border border-slate-200/80 bg-white p-2.5 text-center font-mono text-[11px]">
              <div>
                <dt className="font-sans text-[10px] text-slate-500">Tool calls</dt>
                <dd className="font-bold text-slate-900">{offRow.tool_calls}</dd>
              </div>
              <div>
                <dt className="font-sans text-[10px] text-slate-500">Passed to LLM</dt>
                <dd className="font-bold text-slate-900">{offRow.returned_output_bytes} B</dd>
              </div>
              <div>
                <dt className="font-sans text-[10px] text-slate-500">Tokens</dt>
                <dd className="text-slate-400">
                  {offRow.selector_tokens !== null ? offRow.selector_tokens : '—'}
                </dd>
              </div>
              <div>
                <dt className="font-sans text-[10px] text-slate-500">Cost USD</dt>
                <dd className="text-slate-400">
                  {offRow.measured_cost !== null ? `$${offRow.measured_cost.toFixed(6)}` : '—'}
                </dd>
              </div>
            </dl>

            <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="font-medium text-slate-500">Files opened:</span>
              {offRow.files_read.map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => onSelectFilePath(f)}
                  className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-700 hover:border-blue-400 hover:text-blue-700"
                >
                  {f}
                </button>
              ))}
            </div>

            {offRow.receipts.length === 0 ? (
              <p className="mt-3 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600">
                Said &apos;Not found&apos; with 0 quotes returned.
              </p>
            ) : (
              offRow.receipts.map((rec, i) => (
                <ReceiptDetail
                  key={`off-${i}`}
                  receipt={rec}
                  isRight={offRow.right_evidence}
                  onClickPath={onSelectFilePath}
                />
              ))
            )}
          </div>

          {/* Native search + bounded osp-gen1 tool */}
          <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/20 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" />
                <h3 className="text-sm font-bold text-slate-900">
                  Native search + bounded <code className="font-mono text-emerald-700">osp-gen1</code> tool
                </h3>
              </div>
              <OutcomeBadge row={onRow} />
            </div>

            <dl className="mt-3 grid grid-cols-5 gap-2 rounded-lg border border-slate-200/80 bg-white p-2.5 text-center font-mono text-[11px]">
              <div>
                <dt className="font-sans text-[10px] text-slate-500">Tool calls</dt>
                <dd className="font-bold text-slate-900">{onRow.tool_calls}</dd>
              </div>
              <div>
                <dt className="font-sans text-[10px] text-slate-500">Passed to LLM</dt>
                <dd className="font-bold text-slate-900">{onRow.returned_output_bytes} B</dd>
              </div>
              <div>
                <dt className="font-sans text-[10px] text-slate-500">Sent to osp-gen1</dt>
                <dd className="font-semibold text-amber-800">
                  {onRow.tool_input_chars !== null ? `${onRow.tool_input_chars} ch` : '—'}
                </dd>
              </div>
              <div>
                <dt className="font-sans text-[10px] text-slate-500">Tokens</dt>
                <dd className={onRow.selector_tokens !== null ? 'font-semibold text-emerald-700' : 'text-slate-400'}>
                  {onRow.selector_tokens !== null ? onRow.selector_tokens : '—'}
                </dd>
              </div>
              <div>
                <dt className="font-sans text-[10px] text-slate-500">Cost USD</dt>
                <dd className={onRow.measured_cost !== null ? 'font-semibold text-emerald-700' : 'text-slate-400'}>
                  {onRow.measured_cost !== null ? `$${onRow.measured_cost.toFixed(6)}` : '—'}
                </dd>
              </div>
            </dl>

            <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="font-medium text-slate-500">Files inspected:</span>
              {onRow.files_read.map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => onSelectFilePath(f)}
                  className="rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-slate-700 hover:border-emerald-400 hover:text-emerald-700"
                >
                  {f}
                </button>
              ))}
            </div>

            {onRow.receipts.length === 0 ? (
              <p className="mt-3 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600">
                Said &apos;Not found&apos; with 0 quotes returned.
              </p>
            ) : (
              onRow.receipts.map((rec, i) => (
                <ReceiptDetail
                  key={`on-${i}`}
                  receipt={rec}
                  isRight={onRow.right_evidence}
                  onClickPath={onSelectFilePath}
                />
              ))
            )}
          </div>
        </div>

        {/* Source File Code Inspector with Exact Code-Point Span Highlights */}
        {activeSource && (
          <div className="overflow-hidden rounded-xl border border-slate-200">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3.5 py-2">
              <div className="flex flex-wrap items-center gap-1">
                {SANDBOX_FILE_PATHS.map((path) => {
                  const isSelected = path === activeSource.path;
                  const isRelevant = caseRelevantFiles.has(path);
                  return (
                    <button
                      key={path}
                      type="button"
                      onClick={() => onSelectFilePath(path)}
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-mono text-[11px] transition ${
                        isSelected
                          ? 'bg-slate-900 font-semibold text-white'
                          : isRelevant
                            ? 'bg-white text-slate-900 ring-1 ring-slate-300 hover:bg-slate-100'
                            : 'text-slate-500 hover:bg-slate-200/60 hover:text-slate-800'
                      }`}
                    >
                      <FileCode2 className="h-3 w-3" />
                      <span>{path.replace('src/queue_core/', 'queue_core/')}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] text-slate-600">
                <span>
                  {activeSource.lines} lines · {activeSource.utf8Bytes.toLocaleString()} B
                </span>
                <span className="text-slate-300">|</span>
                <span>sha256:{activeSource.sha256.slice(0, 14)}…</span>
              </div>
            </div>

            {/* Highlight Legend */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-white px-4 py-1.5 text-[11px] text-slate-600">
              <span className="font-mono font-medium text-slate-800">
                fixtures/sandbox_repo/{activeSource.path}
              </span>
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-xs bg-blue-200 ring-1 ring-blue-300" />
                  Native search quoted
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-xs bg-emerald-200 ring-1 ring-emerald-300" />
                  Bounded osp-gen1 quoted
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-xs bg-teal-200 ring-1 ring-teal-400" />
                  Both setups
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-xs bg-rose-200 ring-1 ring-rose-300" />
                  Wrong file/line
                </span>
              </div>
            </div>

            <div className="overflow-x-auto bg-white p-3 font-mono text-xs leading-relaxed">
              <table className="w-full border-collapse">
                <tbody>
                  {codeLines.map((line) => (
                    <tr key={line.lineNum} className="hover:bg-slate-50/90">
                      <td className="w-10 select-none pr-3 text-right align-top text-[11px] text-slate-400">
                        {line.lineNum}
                      </td>
                      <td className="whitespace-pre text-slate-800">
                        {renderLineWithHighlights(line.cps, line.startCp, activeSpans)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
