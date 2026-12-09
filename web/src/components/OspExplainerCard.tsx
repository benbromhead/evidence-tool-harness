import { Activity, ArrowRight, CheckCircle2, Cpu, FileText } from 'lucide-react';
import type { BenchmarkReplayReport } from '../types/harness';

interface OspExplainerCardProps {
  liveReport: BenchmarkReplayReport;
}

export function OspExplainerCard({ liveReport }: OspExplainerCardProps) {
  const on = liveReport.arm_summaries.native_plus_evidence_tool;
  const off = liveReport.arm_summaries.native_search_read;
  const onRows = liveReport.rows.filter((r) => r.arm === 'native_plus_evidence_tool');

  const calls = on.total_evidence_tool_calls;
  const emittedSpans = onRows.filter((r) => r.valid_span !== null).length;
  const validSpans = onRows.filter((r) => r.valid_span === true).length;
  const validSpanPct = emittedSpans > 0 ? Math.round((validSpans / emittedSpans) * 100) : 0;

  const okOn = on.correct_evidence_count + on.correct_abstention_count;
  const okOff = off.correct_evidence_count + off.correct_abstention_count;
  const capBytes = liveReport.fixture.default_tool_max_output_bytes;

  const runDate = liveReport.run_timestamp_utc.slice(0, 10);
  const tokens = on.total_measured_tokens;
  const costUsd = on.total_measured_cost_usd;
  const providerMs = on.provider_latency_ms_total;
  const avgProviderMs = providerMs !== null && calls > 0 ? providerMs / calls : null;
  const e2eSec = on.local_end_to_end_ms_total / 1000;

  return (
    <section
      aria-label="How osp-gen1 is used and measured performance"
      className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs"
    >
      {/* Top heading row */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div>
          <h2 className="text-sm font-bold tracking-tight text-slate-900">
            How <code className="rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-emerald-800">osp-gen1</code> is used
          </h2>
          <p className="mt-0.5 text-xs text-slate-600">
            Give a coding agent one safe, read-only, size-capped (<code className="font-mono text-slate-800">≤ 2,048 B</code>) codebase lookup tool (<code className="font-mono text-slate-800">Tool-ON</code>) and compare against native search/read using{' '}
            <code className="font-mono text-slate-800">examples/live_osp_gen1_report.json</code>.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-mono text-[11px] font-semibold text-emerald-900">
          <Activity className="h-3.5 w-3.5 text-emerald-600" />
          POST /v1/extract · return_evidence=true · Measured {runDate}
        </span>
      </div>

      {/* 3-Step Plain-English Flow */}
      <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 font-mono text-[10px] text-white">
                1
              </span>
              <FileText className="h-3.5 w-3.5 text-slate-600" />
              Input
            </span>
            <ArrowRight className="hidden h-4 w-4 text-slate-400 md:block" />
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
            The read-only sandbox blocks path escapes (<code className="font-mono text-slate-800">../</code>, <code className="font-mono text-slate-800">/etc/passwd</code>, escaping symlinks) inside <code className="font-mono text-slate-800">--root</code>, then sends shortlisted files with the question to <code className="font-mono text-slate-800">POST /v1/extract</code>.
          </p>
        </div>

        <div className="rounded-lg border border-indigo-200 bg-indigo-50/40 p-3">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-950">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 font-mono text-[10px] text-white">
                2
              </span>
              <Cpu className="h-3.5 w-3.5 text-indigo-600" />
              osp-gen1
            </span>
            <ArrowRight className="hidden h-4 w-4 text-indigo-400 md:block" />
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
            With <code className="font-mono text-indigo-900">return_evidence=true</code>, <code className="font-mono text-indigo-900">osp-gen1</code> pulls out the relevant lines answering the question — or abstains when the codebase has no answer.
          </p>
        </div>

        <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-3">
          <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-950">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-700 font-mono text-[10px] text-white">
              3
            </span>
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
            Verified Result
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-slate-700">
            Every cited excerpt is checked against the source file, tagged with line numbers, and capped at <code className="font-mono text-emerald-900">≤ {capBytes.toLocaleString()} B</code> JSON — then benchmarked against native search + read.
          </p>
        </div>
      </div>

      {/* Measured Performance Metrics Strip */}
      <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50/80 p-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-700">
            osp-gen1 Performance Metrics (Measured {runDate})
          </span>
          <span className="text-[11px] text-slate-500">
            Tool input: <strong className="font-mono text-slate-700">{on.total_tool_input_chars?.toLocaleString() ?? '—'}</strong> chars · Returned:{' '}
            <strong className="font-mono text-slate-700">{on.total_returned_output_bytes.toLocaleString()} B</strong> (vs {off.total_returned_output_bytes.toLocaleString()} B native) · Bytes/chars ≠ downstream LLM tokens
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
            <div className="text-[11px] font-medium text-slate-500">Endpoint &amp; Calls</div>
            <div className="mt-0.5 font-mono text-sm font-bold text-slate-900">{calls} live calls</div>
            <div className="font-mono text-[10px] text-slate-500">POST /v1/extract</div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
            <div className="text-[11px] font-medium text-slate-500">Bounded Live Score</div>
            <div className="mt-0.5 font-mono text-sm font-bold text-emerald-700">
              {okOn}/{on.n_cases} bounded
            </div>
            <div className="text-[10px] text-slate-500">
              Max {on.max_single_output_bytes.toLocaleString()} B ≤ {capBytes.toLocaleString()} B · {okOff}/{off.n_cases} native
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
            <div className="text-[11px] font-medium text-slate-500">Verified Citations</div>
            <div className="mt-0.5 font-mono text-sm font-bold text-emerald-700">
              {validSpans}/{emittedSpans} ({validSpanPct}%)
            </div>
            <div className="text-[10px] text-slate-500">
              {on.invalid_span_count} mismatched · {on.correct_abstention_count} clean abstain
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
            <div className="text-[11px] font-medium text-slate-500">Input Tokens</div>
            <div className="mt-0.5 font-mono text-sm font-bold text-slate-900">
              {tokens !== null ? tokens.toLocaleString() : '—'}
            </div>
            <div className="text-[10px] text-slate-500">
              {on.tokens_per_success !== null ? `${on.tokens_per_success.toFixed(0)} tok / success` : 'API measured'}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
            <div className="text-[11px] font-medium text-slate-500">Measured Cost</div>
            <div className="mt-0.5 font-mono text-sm font-bold text-slate-900">
              {costUsd !== null ? `$${costUsd.toFixed(6)}` : '—'}
            </div>
            <div className="text-[10px] text-slate-500">Total USD ({calls} calls)</div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
            <div className="text-[11px] font-medium text-slate-500">Provider vs E2E</div>
            <div className="mt-0.5 font-mono text-sm font-bold text-slate-900">
              {providerMs !== null ? `${providerMs.toFixed(1)} ms` : '—'}
            </div>
            <div className="text-[10px] text-slate-500">
              {avgProviderMs !== null ? `${avgProviderMs.toFixed(1)} ms/call` : '—'} · {e2eSec.toFixed(2)} s e2e
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
