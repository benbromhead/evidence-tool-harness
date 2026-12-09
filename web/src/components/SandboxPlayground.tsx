import { useMemo, useState } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Plus,
  X,
  FileCode2,
  CheckCircle2,
  AlertCircle,
  Scissors,
  Code2,
  FileText,
} from 'lucide-react';
import {
  HOSTILE_PROBE_PRESETS,
  SANDBOX_FILE_PATHS,
  SANDBOX_SOURCES,
  TASKS_MANIFEST,
} from '../data/fixtures';
import { runEvidenceToolPlayground } from '../lib/evidenceTool';
import type { SandboxErrorEnvelope, ToolEnvelope } from '../types/harness';

interface QuickScenario {
  id: string;
  label: string;
  paths: string[];
  question: string;
  maxOutputBytes: number;
  maxSpans: number;
  replayCaseId: string | null;
}

const SCENARIOS: QuickScenario[] = [
  {
    id: 'unicode',
    label: 'Q3 Clock-Skew ±250ms',
    paths: ['src/queue_core/worker.py', 'docs/v2/runbook.md'],
    question: 'What clock-skew tolerance rule does heartbeat_lease enforce?',
    maxOutputBytes: 2048,
    maxSpans: 3,
    replayCaseId: null,
  },
  {
    id: 'backoff',
    label: 'Q5 Backoff Cap',
    paths: ['src/queue_core/scheduler.py', 'docs/v2/runbook.md'],
    question: 'What maximum exponential backoff in milliseconds does compute_backoff_ms enforce?',
    maxOutputBytes: 1536,
    maxSpans: 3,
    replayCaseId: null,
  },
  {
    id: 'v2-lease',
    label: 'Q2 Multi-File v2',
    paths: ['docs/v1/runbook.md', 'docs/v2/runbook.md', 'src/queue_core/config.py'],
    question: 'Under the active v2 queue policy, what lease timeout in seconds applies before a stalled job is reclaimed?',
    maxOutputBytes: 2048,
    maxSpans: 3,
    replayCaseId: null,
  },
  {
    id: 'abstain',
    label: 'Q6 Missing Kafka',
    paths: ['docs/architecture.md', 'src/queue_core/config.py'],
    question: 'What Kafka consumer group rebalance timeout is configured in acme-worker-queue?',
    maxOutputBytes: 2048,
    maxSpans: 3,
    replayCaseId: null,
  },
];

const BUDGET_TICKS = [512, 1024, 1536, 2048, 3072, 4096];

interface SandboxPlaygroundProps {
  onInspectFile?: (path: string) => void;
}

export function SandboxPlayground({ onInspectFile }: SandboxPlaygroundProps) {
  const [selectedPaths, setSelectedPaths] = useState<string[]>([
    'src/queue_core/worker.py',
    'docs/v2/runbook.md',
  ]);
  const [customPathInput, setCustomPathInput] = useState<string>('');
  const [question, setQuestion] = useState<string>(
    'What clock-skew tolerance rule does heartbeat_lease enforce?',
  );
  const [maxOutputBytes, setMaxOutputBytes] = useState<number>(2048);
  const [outputTab, setOutputTab] = useState<'receipts' | 'json'>('receipts');

  const result = useMemo(
    () =>
      runEvidenceToolPlayground({
        paths: selectedPaths,
        question,
        maxOutputBytes,
        maxSpans: 3,
      }),
    [selectedPaths, question, maxOutputBytes],
  );

  const toggleSandboxFile = (path: string) => {
    setSelectedPaths((prev) =>
      prev.includes(path) ? prev.filter((p) => p !== path) : [...prev, path],
    );
  };

  const addCustomPath = (rawPath: string) => {
    const trimmed = rawPath.trim();
    if (!trimmed) return;
    setSelectedPaths((prev) => (prev.includes(trimmed) ? prev : [...prev, trimmed]));
    setCustomPathInput('');
  };

  const removePath = (path: string) => {
    setSelectedPaths((prev) => prev.filter((p) => p !== path));
  };

  const applyScenario = (scenario: QuickScenario) => {
    setSelectedPaths(scenario.paths);
    setQuestion(scenario.question);
    setMaxOutputBytes(scenario.maxOutputBytes);
  };

  const probeHostilePath = (hostilePath: string) => {
    // Keep any clean files + inject the hostile path at the end so the user sees the exact block live
    setSelectedPaths((prev) => {
      const safeOnly = prev.filter((p) => p in SANDBOX_SOURCES);
      const base = safeOnly.length > 0 ? safeOnly.slice(0, 1) : ['src/queue_core/worker.py'];
      return [...base, hostilePath];
    });
  };

  const clearHostilePaths = () => {
    setSelectedPaths((prev) => {
      const safeOnly = prev.filter((p) => p in SANDBOX_SOURCES);
      return safeOnly.length > 0 ? safeOnly : ['src/queue_core/worker.py', 'docs/v2/runbook.md'];
    });
  };

  const usagePct = Math.min(100, Math.round((result.outputBytes / maxOutputBytes) * 100));
  const overBudget = result.outputBytes > maxOutputBytes;

  const gaugeColor = result.blocked
    ? 'bg-rose-600'
    : overBudget
      ? 'bg-rose-600'
      : result.truncated
        ? 'bg-amber-500'
        : usagePct > 85
          ? 'bg-amber-500'
          : 'bg-emerald-600';

  const isErrorEnv = (env: ToolEnvelope | SandboxErrorEnvelope): env is SandboxErrorEnvelope =>
    'exit_code' in env;

  return (
    <section
      id="sandbox-playground"
      aria-label="Try It Yourself: Test Sandbox and 2 KB Size Cap"
      className="space-y-3 rounded-2xl border border-indigo-200/80 bg-indigo-50/30 p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-full border border-indigo-200 bg-indigo-100/80 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-indigo-800">
              Interactive Sandbox
            </span>
            <h2 className="text-base font-bold tracking-tight text-slate-900">
              Try It Yourself: Test Sandbox &amp; 2 KB Size Cap
            </h2>
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Runs locally in your browser (no API calls). Try hostile paths like{' '}
            <code className="font-mono text-slate-800">../tasks.json</code> or{' '}
            <code className="font-mono text-slate-800">/etc/passwd</code> and drag the byte-cap
            slider to watch the tool trim quotes safely under the limit.
          </p>
        </div>

        {/* Scenario presets */}
        <div className="flex flex-wrap items-center gap-1.5">
          {SCENARIOS.map((sc) => (
            <button
              key={sc.id}
              type="button"
              onClick={() => applyScenario(sc)}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
            >
              {sc.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-1 flex-col gap-3.5 p-4">
        {/* Sandbox File Selector + Hostile Path Tester */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-semibold text-slate-700">
              1. Explicit Paths inside <code className="font-mono text-slate-900">fixtures/sandbox_repo/</code>
            </label>
            <div className="flex flex-wrap items-center gap-1">
              <span className="text-[11px] font-medium text-rose-700">Hostile probes:</span>
              {HOSTILE_PROBE_PRESETS.slice(0, 4).map((probe) => (
                <button
                  key={probe.id}
                  type="button"
                  title={probe.description}
                  onClick={() => probeHostilePath(probe.path)}
                  className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-rose-700 transition hover:bg-rose-100"
                >
                  <ShieldAlert className="h-3 w-3" />
                  {probe.id === 'symlink-escape' ? 'symlink→tasks.json' : probe.path}
                </button>
              ))}
            </div>
          </div>

          {/* 8 sandbox files pill selector */}
          <div className="flex flex-wrap gap-1">
            {SANDBOX_FILE_PATHS.map((filePath) => {
              const active = selectedPaths.includes(filePath);
              const meta = SANDBOX_SOURCES[filePath];
              const isDecoy =
                filePath === 'docs/v1/runbook.md' || filePath === 'src/queue_core/legacy_config.py';
              return (
                <button
                  key={filePath}
                  type="button"
                  onClick={() => toggleSandboxFile(filePath)}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[11px] transition ${
                    active
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  <FileCode2 className={`h-3 w-3 ${active ? 'text-emerald-300' : 'text-slate-400'}`} />
                  <span>{filePath.replace('src/queue_core/', 'queue_core/')}</span>
                  {isDecoy && (
                    <span
                      className={`rounded px-1 text-[9px] font-sans font-semibold ${
                        active ? 'bg-amber-400/20 text-amber-200' : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      v1
                    </span>
                  )}
                  {meta && (
                    <span className={`text-[10px] ${active ? 'text-slate-300' : 'text-slate-400'}`}>
                      {meta.utf8Bytes}B
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Custom / hostile path input + active path chips */}
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={customPathInput}
              onChange={(e) => setCustomPathInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addCustomPath(customPathInput);
                }
              }}
              placeholder="Type any path to test sandbox (e.g. ../tasks.json, /etc/passwd, docs/escape_symlink.md)"
              aria-label="Custom or hostile path input"
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-slate-400 focus:bg-white focus:outline-none"
            />
            <button
              type="button"
              onClick={() => addCustomPath(customPathInput)}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" />
              Test Path
            </button>
          </div>

          {/* Active path validation pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {result.sandboxChecks.map((chk) => (
              <span
                key={chk.requestedPath}
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[11px] ${
                  chk.allowed
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-rose-300 bg-rose-50 font-semibold text-rose-800'
                }`}
              >
                {chk.allowed ? (
                  <ShieldCheck className="h-3 w-3 text-emerald-600" />
                ) : (
                  <ShieldAlert className="h-3 w-3 text-rose-600" />
                )}
                <span>{chk.requestedPath}</span>
                {!chk.allowed && (
                  <span className="rounded bg-rose-600 px-1 text-[9px] font-sans font-bold text-white">
                    EXIT 3
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => removePath(chk.requestedPath)}
                  aria-label={`Remove ${chk.requestedPath}`}
                  className="ml-0.5 rounded-full p-0.5 hover:bg-black/10"
                >
                  <X className="h-2.5 w-2.5" />
                </button>
              </span>
            ))}
            {result.blocked && (
              <button
                type="button"
                onClick={clearHostilePaths}
                className="text-[11px] font-medium text-slate-600 underline hover:text-slate-900"
              >
                Reset to safe paths
              </button>
            )}
          </div>
        </div>

        {/* Question + Max Output Bytes Slider Row */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <div className="md:col-span-7">
            <label
              htmlFor="playground-question"
              className="mb-1 block text-xs font-semibold text-slate-700"
            >
              2. Query / Evidence Question
            </label>
            <input
              id="playground-question"
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 focus:border-slate-400 focus:bg-white focus:outline-none"
            />
          </div>

          <div className="md:col-span-5">
            <div className="mb-1 flex items-center justify-between">
              <label
                htmlFor="max-bytes-slider"
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700"
              >
                <SlidersHorizontal className="h-3.5 w-3.5 text-slate-500" />
                <span>max_output_bytes</span>
              </label>
              <span className="font-mono text-xs font-semibold text-slate-900">
                {maxOutputBytes.toLocaleString()} B
              </span>
            </div>
            <input
              id="max-bytes-slider"
              type="range"
              min={512}
              max={4096}
              step={64}
              value={maxOutputBytes}
              onChange={(e) => setMaxOutputBytes(Number(e.target.value))}
              className="budget-slider w-full"
            />
            <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-slate-400">
              {BUDGET_TICKS.map((tick) => (
                <button
                  key={tick}
                  type="button"
                  onClick={() => setMaxOutputBytes(tick)}
                  className={`transition hover:text-slate-800 ${
                    maxOutputBytes === tick ? 'font-bold text-slate-900' : ''
                  }`}
                >
                  {tick}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Live Byte-Budget Gauge */}
        <div className="rounded-lg border border-slate-200 bg-slate-50/80 px-3.5 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-slate-800">Output Size Cap Gauge</span>
              <span className="font-mono text-slate-600">
                <strong className={overBudget ? 'text-rose-700' : 'text-slate-900'}>
                  {result.outputBytes.toLocaleString()}
                </strong>{' '}
                / {maxOutputBytes.toLocaleString()} bytes ({usagePct}%)
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
              {result.blocked ? (
                <span className="rounded bg-rose-100 px-1.5 py-0.5 font-semibold text-rose-800">
                  SANDBOX BLOCKED · EXIT 3
                </span>
              ) : (
                <>
                  <span
                    className={`rounded px-1.5 py-0.5 font-semibold ${
                      result.bounded
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-rose-100 text-rose-800'
                    }`}
                  >
                    bounded={String(result.bounded)}
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 font-semibold ${
                      result.truncated
                        ? 'bg-amber-100 text-amber-900'
                        : 'bg-slate-200/80 text-slate-700'
                    }`}
                  >
                    truncated={String(result.truncated)}
                  </span>
                  <span className="rounded bg-slate-200/80 px-1.5 py-0.5 text-slate-700">
                    citations={result.keptReceipts.length}/{result.totalCandidateReceipts}
                  </span>
                  <span className="rounded bg-slate-200/80 px-1.5 py-0.5 text-slate-700">
                    in={result.toolInputChars} ch
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
            <div
              className={`h-full rounded-full transition-all duration-200 ${gaugeColor}`}
              style={{ width: `${Math.max(4, usagePct)}%` }}
            />
          </div>

          {!result.blocked && result.truncated && (
            <div className="mt-1.5 flex items-center gap-1.5 text-[11px] font-medium text-amber-800">
              <Scissors className="h-3.5 w-3.5 shrink-0 text-amber-600" />
              <span>
                Dropped {result.droppedReceiptCount} citation
                {result.droppedReceiptCount === 1 ? '' : 's'} to stay within the{' '}
                <code className="font-mono">{maxOutputBytes} B</code> cap
                {result.bounded
                  ? ' (enforced cleanly).'
                  : ' — empty envelope itself exceeds budget.'}
              </span>
            </div>
          )}
        </div>

        {/* Output Switcher + Live Receipt / JSON Pane */}
        <div className="flex flex-1 flex-col overflow-hidden rounded-lg border border-slate-200">
          <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-3 py-1.5">
            <div className="flex items-center gap-1 text-xs font-medium">
              <button
                type="button"
                onClick={() => setOutputTab('receipts')}
                className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] transition ${
                  outputTab === 'receipts'
                    ? 'bg-white text-slate-900 shadow-2xs ring-1 ring-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <FileText className="h-3 w-3" />
                Cited Lines ({result.keptReceipts.length})
              </button>
              <button
                type="button"
                onClick={() => setOutputTab('json')}
                className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] transition ${
                  outputTab === 'json'
                    ? 'bg-white text-slate-900 shadow-2xs ring-1 ring-slate-200'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Code2 className="h-3 w-3" />
                Size-Capped JSON ({result.outputBytes} B)
              </button>
            </div>
            <span className="font-mono text-[10px] text-slate-500">
              status={result.envelope.status} · commit={TASKS_MANIFEST.commit.slice(0, 8)}
            </span>
          </div>

          <div className="max-h-[215px] flex-1 overflow-y-auto bg-white p-3">
            {outputTab === 'json' ? (
              <pre className="whitespace-pre-wrap break-all font-mono text-[11px] leading-relaxed text-slate-800">
                {JSON.stringify(result.envelope, null, 2)}
              </pre>
            ) : result.blocked && isErrorEnv(result.envelope) ? (
              <div className="rounded-lg border border-rose-200 bg-rose-50 p-3">
                <div className="flex items-center gap-2 text-xs font-bold text-rose-900">
                  <ShieldAlert className="h-4 w-4 text-rose-600" />
                  <span>
                    Read-Only Sandbox Violation ({result.envelope.violation_kind} · exit code 3)
                  </span>
                </div>
                <p className="mt-1.5 font-mono text-xs text-rose-800">
                  {result.envelope.error}
                </p>
                <p className="mt-2 text-[11px] text-rose-700">
                  No file content was read. <code className="font-mono">demo/sandbox.py</code>{' '}
                  enforces strict confinement inside <code className="font-mono">fixtures/sandbox_repo/</code>{' '}
                  and exposes zero write operations.
                </p>
              </div>
            ) : result.keptReceipts.length === 0 ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                  <AlertCircle className="h-4 w-4 text-amber-600" />
                  <span>
                    {result.truncated
                      ? 'All quotes were trimmed to stay under the byte cap'
                      : "Said 'Not found' — no matching lines in the selected files"}
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  {result.truncated
                    ? `Increase the size cap above ${result.outputBytes} B to include exact quotes.`
                    : "A clean 'Not found' reply is kept strictly separate from a sandbox or tool error."}
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {result.keptReceipts.map((rec, idx) => (
                  <div
                    key={`${rec.path}-${rec.start}-${rec.end}-${idx}`}
                    className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        <button
                          type="button"
                          onClick={() => onInspectFile?.(rec.path)}
                          className="font-mono font-semibold text-slate-900 underline decoration-slate-300 underline-offset-2 hover:text-blue-700"
                        >
                          {rec.path}
                        </button>
                        <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-800">
                          L{rec.start_line}–L{rec.end_line}
                        </span>
                      </div>
                      <span className="font-mono text-[10px] text-slate-500">
                        sha256:{rec.submitted_text_sha256.slice(0, 12)}… · verified
                      </span>
                    </div>
                    <pre className="mt-1.5 overflow-x-auto rounded border border-slate-200/80 bg-white px-2.5 py-1.5 font-mono text-[11px] leading-snug text-slate-800">
                      {rec.quoted_text}
                    </pre>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
      </div>
    </section>
  );
}
