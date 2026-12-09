import { CheckCircle2, HardDrive, Repeat, Lock } from 'lucide-react';
import { BENCHMARK_REPORT } from '../data/fixtures';

export function KpiStrip() {
  const off = BENCHMARK_REPORT.arm_summaries.native_search_read;
  const on = BENCHMARK_REPORT.arm_summaries.native_plus_evidence_tool;
  const okOff = off.correct_evidence_count + off.correct_abstention_count;
  const okOn = on.correct_evidence_count + on.correct_abstention_count;

  return (
    <section
      aria-label="Harness summary metrics"
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
    >
      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-2xs">
        <div className="flex items-center justify-between text-xs font-medium text-slate-500">
          <span>Accuracy &amp; Recall (N = 6)</span>
          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
        </div>
        <div className="mt-1 flex items-baseline gap-2">
          <span className="text-xl font-bold tracking-tight text-slate-900">
            {okOff}/{off.n_cases} vs {okOn}/{on.n_cases}
          </span>
          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-medium text-slate-700">
            83.3% tie
          </span>
        </div>
        <p className="mt-1 text-[11px] text-slate-500">
          Recall 0.80 · Cov 1.00 · Abstain 1.00 · C04 vs C05 tradeoff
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
          Max single payload: {off.max_single_output_bytes} B (OFF) vs {on.max_single_output_bytes} B (ON ≤ 2,048 B)
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-2xs">
        <div className="flex items-center justify-between text-xs font-medium text-slate-500">
          <span>Tool Calls &amp; Live Usage</span>
          <Repeat className="h-4 w-4 text-indigo-600" />
        </div>
        <div className="mt-1 flex items-baseline gap-2">
          <span className="text-xl font-bold tracking-tight text-slate-900">
            {off.total_tool_calls} vs {on.total_tool_calls}
          </span>
          <span className="text-xs text-slate-500">calls</span>
          <span className="ml-auto rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] text-slate-600">
            Tokens: null
          </span>
        </div>
        <p className="mt-1 text-[11px] text-slate-500">
          Tool input: {on.total_tool_input_chars?.toLocaleString()} chars (not billed tokens) · Cost: N/A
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
