import { CheckCircle2, HardDrive, Repeat, Lock } from 'lucide-react';
import type { BenchmarkReplayReport, ReportMode } from '../types/harness';

interface KpiStripProps {
  report: BenchmarkReplayReport;
  reportMode: ReportMode;
}

export function KpiStrip({ report, reportMode }: KpiStripProps) {
  const off = report.arm_summaries.native_search_read;
  const on = report.arm_summaries.native_plus_evidence_tool;
  const okOff = off.correct_evidence_count + off.correct_abstention_count;
  const okOn = on.correct_evidence_count + on.correct_abstention_count;
  const isLive = reportMode === 'live';

  const accuracyTag =
    okOn > okOff
      ? `${(on.overall_accuracy * 100).toFixed(0)}% ON`
      : okOn === okOff
        ? `${(on.overall_accuracy * 100).toFixed(1)}% tie`
        : `${(off.overall_accuracy * 100).toFixed(1)}% OFF`;

  return (
    <section
      aria-label="Harness summary metrics"
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
    >
      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-2xs">
        <div className="flex items-center justify-between text-xs font-medium text-slate-500">
          <span>Accuracy &amp; Recall (N = {off.n_cases})</span>
          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
        </div>
        <div className="mt-1 flex items-baseline gap-2">
          <span className="text-xl font-bold tracking-tight text-slate-900">
            {okOff}/{off.n_cases} vs {okOn}/{on.n_cases}
          </span>
          <span
            className={`rounded px-1.5 py-0.5 font-mono text-[11px] font-medium ${
              okOn > okOff
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-slate-100 text-slate-700'
            }`}
          >
            {accuracyTag}
          </span>
        </div>
        <p className="mt-1 text-[11px] text-slate-500">
          ON: Recall {on.evidence_recall.toFixed(2)} · Cov {on.coverage.toFixed(2)} · Abstain{' '}
          {on.abstention_accuracy.toFixed(2)} · WrongV {on.wrong_evidence_valid_span_count}
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-2xs">
        <div className="flex items-center justify-between text-xs font-medium text-slate-500">
          <span>Returned Payload Bytes</span>
          <HardDrive className="h-4 w-4 text-blue-600" />
        </div>
        <div className="mt-1 flex items-baseline gap-2">
          <span className="text-xl font-bold tracking-tight text-slate-900">
            {off.total_returned_output_bytes.toLocaleString()} B
          </span>
          <span className="text-xs font-medium text-slate-400">OFF</span>
          <span className="text-slate-300">·</span>
          <span className="text-xl font-bold tracking-tight text-emerald-700">
            {on.total_returned_output_bytes.toLocaleString()} B
          </span>
          <span className="text-xs font-medium text-emerald-700">ON</span>
        </div>
        <p className="mt-1 text-[11px] text-slate-500">
          Max single payload: {off.max_single_output_bytes.toLocaleString()} B (OFF) vs{' '}
          {on.max_single_output_bytes.toLocaleString()} B (ON ≤ 2,048 B)
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-2xs">
        <div className="flex items-center justify-between text-xs font-medium text-slate-500">
          <span>{isLive ? 'Live Usage (osp-gen1)' : 'Tool Calls & Live Usage'}</span>
          <Repeat className="h-4 w-4 text-indigo-600" />
        </div>
        <div className="mt-1 flex items-baseline gap-2">
          <span className="text-xl font-bold tracking-tight text-slate-900">
            {off.total_tool_calls} vs {on.total_tool_calls}
          </span>
          <span className="text-xs text-slate-500">calls</span>
          {isLive && on.total_measured_tokens !== null ? (
            <span className="ml-auto rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-800">
              {on.total_measured_tokens.toLocaleString()} tok
            </span>
          ) : (
            <span className="ml-auto rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] text-slate-600">
              Tokens: null
            </span>
          )}
        </div>
        <p className="mt-1 text-[11px] text-slate-500">
          {isLive && on.total_measured_cost_usd !== null
            ? `Cost: $${on.total_measured_cost_usd.toFixed(6)} · Provider: ${on.provider_latency_ms_total?.toFixed(0) ?? '—'} ms · E2E: ${(on.local_end_to_end_ms_total / 1000).toFixed(2)} s`
            : `Tool input: ${on.total_tool_input_chars?.toLocaleString()} chars (not billed tokens) · Cost: N/A`}
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-2xs">
        <div className="flex items-center justify-between text-xs font-medium text-slate-500">
          <span>Read-Only Sandbox Guardrail</span>
          <Lock className="h-4 w-4 text-slate-700" />
        </div>
        <div className="mt-1 flex items-baseline gap-2">
          <span className="text-xl font-bold tracking-tight text-slate-900">
            Exit 3 Block
          </span>
          <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-700">
            read_only=true
          </span>
        </div>
        <p className="mt-1 text-[11px] text-slate-500">
          Blocks <code className="font-mono text-slate-700">..</code>, absolute paths, and symlink escapes
        </p>
      </div>
    </section>
  );
}
