import { useMemo } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  ResponsiveContainer,
} from 'recharts';
import { CheckCircle2, XCircle, MinusCircle, ArrowDownRight } from 'lucide-react';
import { CASE_SHORT_LABELS, TASKS_MANIFEST } from '../data/fixtures';
import type { BenchmarkReplayReport, BenchmarkRow, ReportMode } from '../types/harness';

interface ChartRow {
  caseId: string;
  shortCode: string;
  label: string;
  offBytes: number;
  onBytes: number;
  offCalls: number;
  onCalls: number;
  offOutcome: BenchmarkRow['outcome'];
  onOutcome: BenchmarkRow['outcome'];
  winnerNote: string;
}

interface ComparisonChartsProps {
  report: BenchmarkReplayReport;
  reportMode: ReportMode;
  selectedCaseId: string;
  onSelectCase: (caseId: string, scroll?: boolean) => void;
}

function outcomeShort(outcome: BenchmarkRow['outcome']): {
  label: string;
  tone: 'ok' | 'bad' | 'abstain';
} {
  switch (outcome) {
    case 'correct_evidence':
      return { label: 'OK', tone: 'ok' };
    case 'correct_abstention':
      return { label: 'Abstain', tone: 'abstain' };
    case 'wrong_evidence_valid_span':
      return { label: 'Wrong', tone: 'bad' };
    default:
      return { label: outcome, tone: 'bad' };
  }
}

export function ComparisonCharts({
  report,
  reportMode,
  selectedCaseId,
  onSelectCase,
}: ComparisonChartsProps) {
  const isLive = reportMode === 'live';

  const chartData = useMemo<ChartRow[]>(() => {
    const byCase = new Map<string, { off?: BenchmarkRow; on?: BenchmarkRow }>();
    for (const row of report.rows) {
      const entry = byCase.get(row.case_id) ?? {};
      if (row.arm === 'native_search_read') entry.off = row;
      else entry.on = row;
      byCase.set(row.case_id, entry);
    }

    return TASKS_MANIFEST.cases.map((task, idx) => {
      const pair = byCase.get(task.case_id);
      const off = pair?.off;
      const on = pair?.on;
      const shortCode = `C0${idx + 1}`;
      let winnerNote = 'Both arms match';
      if (task.case_id === 'case_01_direct_symbol') {
        winnerNote = `Native wins footprint (${off?.returned_output_bytes ?? 0} B vs ${on?.returned_output_bytes ?? 0} B)`;
      } else if (task.case_id === 'case_04_retry_override_decoy') {
        winnerNote =
          on?.outcome === 'correct_evidence'
            ? 'Both avoid deprecated v1 decoy'
            : 'Native wins (Tool-ON cites v1 decoy)';
      } else if (task.case_id === 'case_05_backoff_cap_bounded') {
        winnerNote = `Tool-ON wins (${on?.returned_output_bytes ?? 0} B, 2 calls vs native miss)`;
      } else if (task.case_id === 'case_06_absent_kafka_broker') {
        winnerNote = 'Both abstain cleanly (no Kafka)';
      }

      return {
        caseId: task.case_id,
        shortCode,
        label: CASE_SHORT_LABELS[task.case_id] ?? shortCode,
        offBytes: off?.returned_output_bytes ?? 0,
        onBytes: on?.returned_output_bytes ?? 0,
        offCalls: off?.tool_calls ?? 0,
        onCalls: on?.tool_calls ?? 0,
        offOutcome: off?.outcome ?? 'error',
        onOutcome: on?.outcome ?? 'error',
        winnerNote,
      };
    });
  }, [report]);

  return (
    <div className="flex h-full flex-col rounded-xl border border-slate-200 bg-white shadow-2xs">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            Tool-OFF vs Tool-ON Harness Comparison
          </h2>
          <p className="text-xs text-slate-500">
            Native search + read vs. adding the size-capped <code className="font-mono">osp-gen1</code> lookup tool (6 tasks)
          </p>
        </div>

        {/* Custom Legend */}
        <div className="flex items-center gap-3 text-[11px] font-medium">
          <span className="inline-flex items-center gap-1.5 text-slate-700">
            <span className="h-2.5 w-2.5 rounded-xs bg-blue-600" />
            Tool-OFF (native)
          </span>
          <span className="inline-flex items-center gap-1.5 text-slate-700">
            <span className="h-2.5 w-2.5 rounded-xs bg-emerald-600" />
            Tool-ON (+lookup tool)
          </span>
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-3 p-4">
        {/* Honest Tradeoff Callout Bar */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <div className="rounded-lg border border-blue-200/80 bg-blue-50/70 px-3 py-2 text-[11px] text-blue-950">
            <span className="font-semibold text-blue-800">Where Native (Tool-OFF) wins: </span>
            {isLive ? (
              <span>
                Lower payload bytes on simple single-file lookups (<strong className="font-mono">C01</strong> 646 B vs 1,461 B) with zero API latency or token cost.
              </span>
            ) : (
              <span>
                <strong className="font-mono">C01</strong> lower byte footprint (646 vs 921 B) &amp;{' '}
                <strong className="font-mono">C04</strong> avoids deprecated v1 decoy.
              </span>
            )}
          </div>
          <div className="rounded-lg border border-emerald-200/80 bg-emerald-50/70 px-3 py-2 text-[11px] text-emerald-950">
            <span className="font-semibold text-emerald-800">Where Tool-ON wins: </span>
            {isLive ? (
              <span>
                <strong className="font-mono">6/6</strong> live accuracy (beats native miss on <strong className="font-mono">C05</strong> and avoids v1 decoy on <strong className="font-mono">C04</strong>) in 12 calls, all ≤ 1,720 B.
              </span>
            ) : (
              <span>
                <strong className="font-mono">C05</strong> bounded backoff answer (1,074 B in 2 calls vs native 1,250 B, 3 calls wrong lines).
              </span>
            )}
          </div>
        </div>

        {/* Chart 1: Returned Output Bytes */}
        <div className="rounded-lg border border-slate-200/90 bg-slate-50/40 p-3">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-800">
              Returned Output Bytes by Case
            </span>
            <span className="font-mono text-[10px] text-slate-500">
              Dashed cap = 2,048 B · bytes ≠ billed tokens
            </span>
          </div>
          <div className="h-[190px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                margin={{ top: 10, right: 12, left: -6, bottom: 0 }}
                barGap={4}
                onClick={(state) => {
                  const payload = state?.activePayload?.[0]?.payload as ChartRow | undefined;
                  if (payload) onSelectCase(payload.caseId, false);
                }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="shortCode"
                  tick={{ fill: '#334155', fontSize: 11, fontWeight: 600 }}
                  axisLine={{ stroke: '#cbd5e1' }}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 2200]}
                  ticks={[0, 500, 1000, 1500, 2048]}
                  tick={{ fill: '#64748b', fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: '#f1f5f9' }}
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    fontSize: '11px',
                    boxShadow: '0 4px 12px rgba(15,23,42,0.08)',
                  }}
                  formatter={(value: number, name: string) => [
                    `${value.toLocaleString()} B`,
                    name === 'offBytes' ? 'Tool-OFF (native)' : 'Tool-ON (+evidence)',
                  ]}
                  labelFormatter={(shortCode) => {
                    const row = chartData.find((d) => d.shortCode === shortCode);
                    return row ? `${row.label} — ${row.winnerNote}` : String(shortCode);
                  }}
                />
                <ReferenceLine
                  y={2048}
                  stroke="#d97706"
                  strokeDasharray="4 3"
                  label={{
                    value: '2,048 B cap',
                    position: 'insideTopRight',
                    fill: '#b45309',
                    fontSize: 10,
                    fontWeight: 600,
                  }}
                />
                <Bar
                  dataKey="offBytes"
                  name="offBytes"
                  fill="#2563eb"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={24}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="onBytes"
                  name="onBytes"
                  fill="#059669"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={24}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Chart 2: Tool Calls per Case */}
        <div className="rounded-lg border border-slate-200/90 bg-slate-50/40 p-3">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-800">
              Tool Calls per Case (14 OFF vs 12 ON total)
            </span>
            <span className="font-mono text-[10px] text-slate-500">
              Tool-ON saves 1 call on C02 &amp; C05
            </span>
          </div>
          <div className="h-[135px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                margin={{ top: 6, right: 12, left: -18, bottom: 0 }}
                barGap={4}
                onClick={(state) => {
                  const payload = state?.activePayload?.[0]?.payload as ChartRow | undefined;
                  if (payload) onSelectCase(payload.caseId, false);
                }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="shortCode"
                  tick={{ fill: '#334155', fontSize: 11, fontWeight: 600 }}
                  axisLine={{ stroke: '#cbd5e1' }}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 4]}
                  ticks={[0, 1, 2, 3, 4]}
                  tick={{ fill: '#64748b', fontSize: 10 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: '#f1f5f9' }}
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    fontSize: '11px',
                  }}
                  formatter={(value: number, name: string) => [
                    `${value} calls`,
                    name === 'offCalls' ? 'Tool-OFF (native)' : 'Tool-ON (+evidence)',
                  ]}
                />
                <Bar
                  dataKey="offCalls"
                  name="offCalls"
                  fill="#2563eb"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={24}
                  isAnimationActive={false}
                />
                <Bar
                  dataKey="onCalls"
                  name="onCalls"
                  fill="#059669"
                  radius={[4, 4, 0, 0]}
                  maxBarSize={24}
                  isAnimationActive={false}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Clickable 6-Case Outcome Strip */}
        <div>
          <div className="mb-1.5 flex items-center justify-between text-[11px]">
            <span className="font-semibold text-slate-700">
              Per-Case Outcome Matrix (click any case to inspect trace &amp; cited lines)
            </span>
            <span className="inline-flex items-center gap-0.5 text-slate-400">
              Inspector below <ArrowDownRight className="h-3 w-3" />
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
            {chartData.map((item) => {
              const offBadge = outcomeShort(item.offOutcome);
              const onBadge = outcomeShort(item.onOutcome);
              const active = item.caseId === selectedCaseId;
              return (
                <button
                  key={item.caseId}
                  type="button"
                  onClick={() => onSelectCase(item.caseId, true)}
                  className={`flex flex-col items-start rounded-lg border px-2 py-1.5 text-left transition ${
                    active
                      ? 'border-slate-900 bg-slate-900 text-white shadow-xs'
                      : 'border-slate-200 bg-slate-50/80 text-slate-800 hover:border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  <span className="font-mono text-[11px] font-bold">{item.shortCode}</span>
                  <div className="mt-1 flex w-full flex-col gap-0.5 text-[10px]">
                    <span className="flex items-center justify-between gap-1">
                      <span className={active ? 'text-blue-200' : 'text-slate-500'}>OFF</span>
                      <span className="inline-flex items-center gap-0.5 font-medium">
                        {offBadge.tone === 'ok' && (
                          <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                        )}
                        {offBadge.tone === 'bad' && (
                          <XCircle className="h-3 w-3 text-rose-500" />
                        )}
                        {offBadge.tone === 'abstain' && (
                          <MinusCircle className="h-3 w-3 text-amber-500" />
                        )}
                        {offBadge.label}
                      </span>
                    </span>
                    <span className="flex items-center justify-between gap-1">
                      <span className={active ? 'text-emerald-200' : 'text-slate-500'}>ON</span>
                      <span className="inline-flex items-center gap-0.5 font-medium">
                        {onBadge.tone === 'ok' && (
                          <CheckCircle2 className="h-3 w-3 text-emerald-500" />
                        )}
                        {onBadge.tone === 'bad' && (
                          <XCircle className="h-3 w-3 text-rose-500" />
                        )}
                        {onBadge.tone === 'abstain' && (
                          <MinusCircle className="h-3 w-3 text-amber-500" />
                        )}
                        {onBadge.label}
                      </span>
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
