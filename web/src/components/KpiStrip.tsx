import { CheckCircle2, Lock, XCircle } from 'lucide-react';
import type { BenchmarkReplayReport, ReportMode } from '../types/harness';

interface KpiStripProps {
  report: BenchmarkReplayReport;
  reportMode: ReportMode;
}

function formatPct(val: number): string {
  return `${Math.round(val * 100)}%`;
}

export function KpiStrip({ report, reportMode }: KpiStripProps) {
  const off = report.arm_summaries.native_search_read;
  const on = report.arm_summaries.native_plus_evidence_tool;
  const okOff = off.correct_evidence_count + off.correct_abstention_count;
  const okOn = on.correct_evidence_count + on.correct_abstention_count;
  const capBytes = report.fixture.default_tool_max_output_bytes;
  const isLive = reportMode === 'live';

  return (
    <section aria-label="What we are comparing" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                isLive
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-amber-200 bg-amber-50 text-amber-800'
              }`}
            >
              {isLive ? 'Real Live Results' : 'Offline Sample Data'}
            </span>
            <h2 className="text-base font-bold tracking-tight text-slate-900">
              What we&apos;re comparing
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-600">
            Both setups run on the same 6 queue-service tasks. Native search stays enabled in both —
            we only add the read-only, 2 KB-capped{' '}
            <code className="font-mono text-slate-800">osp-gen1</code> lookup tool in the second setup.
          </p>
        </div>

        <div className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-700">
          <Lock className="h-3.5 w-3.5 text-emerald-600" />
          <span>
            Read-only sandbox blocks <code className="font-mono">../</code>, absolute paths &amp; symlinks (Exit 3)
          </span>
        </div>
      </div>

      {/* 2 Plain-English Approach Cards */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Approach 1: Native search & file reads */}
        <div className="flex flex-col justify-between rounded-xl border border-blue-200 bg-white p-4 shadow-sm">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 shrink-0 rounded-full bg-blue-600" />
                <h3 className="text-sm font-bold text-slate-900">Native search &amp; file reads</h3>
              </div>
              <span className="shrink-0 rounded-lg bg-slate-900 px-2.5 py-0.5 font-mono text-xs font-bold text-white">
                {okOff}/{off.n_cases} correct
              </span>
            </div>

            <p className="text-xs leading-relaxed text-slate-700">
              Standard grep and file reads only — leaner on simple single-file lookups, missed 1
              cross-file backoff rule → {okOff}/{off.n_cases}
            </p>

            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-1.5">
                <div className="text-[10px] font-medium text-slate-500">Found right code</div>
                <div className="font-mono text-sm font-bold text-slate-900">
                  {formatPct(off.evidence_recall)}
                </div>
              </div>
              <div className="rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-1.5">
                <div className="text-[10px] font-medium text-slate-500">
                  Correct &apos;Not found&apos;
                </div>
                <div className="font-mono text-sm font-bold text-emerald-700">
                  {formatPct(off.abstention_accuracy)}
                </div>
              </div>
              <div className="rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-1.5">
                <div className="text-[10px] font-medium text-slate-500">Tool calls</div>
                <div className="font-mono text-sm font-bold text-slate-900">
                  {off.total_tool_calls}
                </div>
              </div>
            </div>

            <div className="space-y-1 rounded-lg border border-slate-200/80 bg-slate-50/60 px-3 py-2 text-[11px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-600">Code passed to LLM (total / max single)</span>
                <span className="font-mono font-bold text-slate-900">
                  {off.total_returned_output_bytes.toLocaleString()} B{' '}
                  <span className="font-normal text-slate-500">
                    (max {off.max_single_output_bytes.toLocaleString()} B)
                  </span>
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-600">Code sent to osp-gen1</span>
                <span className="font-mono text-slate-400">None (local only)</span>
              </div>
            </div>
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2 text-[11px] text-slate-600">
            <span>Zero API calls or latency</span>
            <span className="inline-flex items-center gap-1">
              {off.wrong_evidence_valid_span_count > 0 ? (
                <>
                  <XCircle className="h-3.5 w-3.5 text-rose-600" />
                  <strong className="font-mono text-rose-700">
                    {off.wrong_evidence_valid_span_count}
                  </strong>{' '}
                  real quote, wrong file/line
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />0 wrong file/line
                </>
              )}
            </span>
          </div>
        </div>

        {/* Approach 2: Native search + bounded osp-gen1 tool */}
        <div className="flex flex-col justify-between rounded-xl border border-emerald-300 bg-white p-4 shadow-sm">
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="h-3 w-3 shrink-0 rounded-full bg-emerald-600" />
                <h3 className="text-sm font-bold text-slate-900">
                  Native search + bounded <code className="font-mono text-emerald-700">osp-gen1</code> tool
                </h3>
              </div>
              <span className="shrink-0 rounded-lg bg-emerald-700 px-2.5 py-0.5 font-mono text-xs font-bold text-white">
                {okOn}/{on.n_cases} correct
              </span>
            </div>

            <p className="text-xs leading-relaxed text-slate-700">
              {isLive
                ? "Keeps native search available and adds a read-only, 2 KB-capped osp-gen1 lookup — stays under budget and gets all 6/6 live, including saying 'Not found' on the missing Kafka config"
                : "Keeps native search available and adds a read-only, 2 KB-capped lookup — stays under budget, fixes the cross-file backoff rule, and says 'Not found' cleanly on the missing Kafka config (5/6 offline)"}
            </p>

            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-1.5">
                <div className="text-[10px] font-medium text-slate-500">Found right code</div>
                <div className="font-mono text-sm font-bold text-emerald-700">
                  {formatPct(on.evidence_recall)}
                </div>
              </div>
              <div className="rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-1.5">
                <div className="text-[10px] font-medium text-slate-500">
                  Correct &apos;Not found&apos;
                </div>
                <div className="font-mono text-sm font-bold text-emerald-700">
                  {formatPct(on.abstention_accuracy)}
                </div>
              </div>
              <div className="rounded-lg border border-slate-100 bg-slate-50 px-2.5 py-1.5">
                <div className="text-[10px] font-medium text-slate-500">Tool calls</div>
                <div className="font-mono text-sm font-bold text-slate-900">
                  {on.total_tool_calls}
                </div>
              </div>
            </div>

            <div className="space-y-1 rounded-lg border border-slate-200/80 bg-slate-50/60 px-3 py-2 text-[11px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-600">Code passed to LLM (total / max single)</span>
                <span className="font-mono font-bold text-slate-900">
                  {on.total_returned_output_bytes.toLocaleString()} B{' '}
                  <span className="font-normal text-emerald-700">
                    (max {on.max_single_output_bytes.toLocaleString()} B ≤ {capBytes.toLocaleString()} B)
                  </span>
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-600">Code sent to osp-gen1</span>
                <span className="font-mono text-slate-700">
                  <strong className="text-amber-800">
                    {on.total_tool_input_chars?.toLocaleString() ?? '—'} chars
                  </strong>
                  {isLive && on.total_measured_tokens !== null && (
                    <span className="text-emerald-700">
                      {' '}
                      · {on.total_measured_tokens.toLocaleString()} tok · $
                      {on.total_measured_cost_usd?.toFixed(6)}
                    </span>
                  )}
                </span>
              </div>
            </div>
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2 text-[11px] text-slate-600">
            <span>All 6 responses stayed under the 2,048 B cap</span>
            <span className="inline-flex items-center gap-1">
              {on.wrong_evidence_valid_span_count > 0 ? (
                <>
                  <XCircle className="h-3.5 w-3.5 text-rose-600" />
                  <strong className="font-mono text-rose-700">
                    {on.wrong_evidence_valid_span_count}
                  </strong>{' '}
                  real quote, wrong file/line
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />0 wrong file/line
                </>
              )}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
