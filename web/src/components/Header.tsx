import { ShieldCheck, Terminal, GitCommitHorizontal, AlertTriangle, Radio } from 'lucide-react';
import type { BenchmarkReplayReport, ReportMode } from '../types/harness';

interface HeaderProps {
  activeSection: 'workbench' | 'inspector' | 'recipe';
  onJump: (section: 'workbench' | 'inspector' | 'recipe') => void;
  report: BenchmarkReplayReport;
  reportMode: ReportMode;
  onChangeReportMode: (mode: ReportMode) => void;
}

export function Header({
  activeSection,
  onJump,
  report,
  reportMode,
  onChangeReportMode,
}: HeaderProps) {
  const shortCommit = report.fixture.commit.slice(0, 12);
  const runDate = report.run_timestamp_utc.slice(0, 10);
  const isLive = reportMode === 'live';

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-5 py-2.5">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-white shadow-xs">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-semibold tracking-tight text-slate-900">
                evidence-tool-harness
              </h1>
              <span className="hidden rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-medium text-slate-600 sm:inline-block">
                v{report.fixture.pinned_host_runtime.harness_version}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Safe Read-Only, Size-Capped Codebase Lookup Tool · Tool-ON vs. Native Search
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Dataset Toggle: Live osp-gen1 vs Synthetic Fixture */}
          <div
            role="group"
            aria-label="Benchmark dataset source"
            className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100/90 p-0.5 text-xs font-medium"
          >
            <button
              type="button"
              onClick={() => onChangeReportMode('live')}
              className={`rounded-md px-2.5 py-1 transition ${
                isLive
                  ? 'bg-emerald-700 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Live osp-gen1 (2026-12-09)
            </button>
            <button
              type="button"
              onClick={() => onChangeReportMode('fixture')}
              className={`rounded-md px-2.5 py-1 transition ${
                !isLive
                  ? 'bg-amber-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Synthetic Fixture
            </button>
          </div>

          {/* Prominent Status Disclosure Badge */}
          {isLive ? (
            <div
              className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 text-xs font-semibold tracking-wide text-emerald-900 shadow-2xs"
              role="status"
            >
              <Radio className="h-3.5 w-3.5 text-emerald-600" />
              <span>LIVE RUN · osp-gen1 · {runDate}</span>
            </div>
          ) : (
            <div
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-semibold tracking-wide text-amber-900 shadow-2xs"
              role="status"
            >
              <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
              <span>SYNTHETIC FIXTURE REPLAY · LIVE NOT RUN</span>
            </div>
          )}

          <div className="hidden items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[11px] text-slate-600 2xl:flex">
            <GitCommitHorizontal className="h-3.5 w-3.5 text-slate-400" />
            <span>{report.fixture.repo}</span>
            <span className="text-slate-300">@</span>
            <span className="text-slate-800">{shortCommit}</span>
          </div>

          <nav className="flex items-center rounded-lg border border-slate-200 bg-slate-100/80 p-0.5 text-xs font-medium">
            <button
              type="button"
              onClick={() => onJump('workbench')}
              className={`rounded-md px-2.5 py-1 transition ${
                activeSection === 'workbench'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Playground &amp; Charts
            </button>
            <button
              type="button"
              onClick={() => onJump('inspector')}
              className={`rounded-md px-2.5 py-1 transition ${
                activeSection === 'inspector'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Case Traces
            </button>
            <button
              type="button"
              onClick={() => onJump('recipe')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 transition ${
                activeSection === 'recipe'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Terminal className="h-3 w-3" />
              CLI Recipe
            </button>
          </nav>
        </div>
      </div>
    </header>
  );
}
