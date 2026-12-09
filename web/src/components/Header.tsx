import { ShieldCheck, Terminal, GitCommitHorizontal, AlertTriangle, Radio } from 'lucide-react';
import type { BenchmarkReplayReport, ReportMode } from '../types/harness';

interface HeaderProps {
  activeSection: 'results' | 'inspector' | 'sandbox' | 'recipe';
  onJump: (section: 'results' | 'inspector' | 'sandbox' | 'recipe') => void;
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
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto max-w-[1400px] px-4 py-4 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-2.5 py-1 font-mono text-xs font-semibold tracking-tight text-white">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                evidence-tool-harness
              </span>

              {isLive ? (
                <span
                  className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-900"
                  role="status"
                >
                  <Radio className="h-3.5 w-3.5 text-emerald-600" />
                  Live osp-gen1 run · {runDate}
                </span>
              ) : (
                <span
                  className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900"
                  role="status"
                >
                  <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                  Offline sample data · No API calls
                </span>
              )}

              <div
                role="group"
                aria-label="Choose dataset"
                className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-xs font-medium"
              >
                <button
                  type="button"
                  onClick={() => onChangeReportMode('live')}
                  className={`rounded-md px-3 py-1 transition ${
                    isLive
                      ? 'bg-emerald-700 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Live osp-gen1 run
                </button>
                <button
                  type="button"
                  onClick={() => onChangeReportMode('fixture')}
                  className={`rounded-md px-3 py-1 transition ${
                    !isLive
                      ? 'bg-amber-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Offline sample data
                </button>
              </div>
            </div>

            <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
              Can One Read-Only, 2 KB-Capped <code className="font-mono text-emerald-700">osp-gen1</code> Tool Beat Native File Reads?
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:flex-col lg:items-end">
            <div
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs text-slate-700"
              title={`Pinned repo commit ${shortCommit} · Read-only sandbox cap: 2,048 bytes`}
            >
              <GitCommitHorizontal className="h-3.5 w-3.5 text-slate-500" />
              <span className="font-semibold text-slate-900">{report.fixture.repo}</span>
              <span className="text-slate-300">|</span>
              <span>8 files · {report.fixture.n_cases} tasks</span>
            </div>

            <nav className="flex items-center rounded-lg border border-slate-200 bg-slate-100/80 p-0.5 text-xs font-medium">
              <button
                type="button"
                onClick={() => onJump('results')}
                className={`rounded-md px-2.5 py-1 transition ${
                  activeSection === 'results'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Live Results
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
                Task Inspector
              </button>
              <button
                type="button"
                onClick={() => onJump('sandbox')}
                className={`rounded-md px-2.5 py-1 transition ${
                  activeSection === 'sandbox'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Try It Yourself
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

        {/* Plain-English Story Lead */}
        <div className="mt-3.5 rounded-xl border border-emerald-200/80 bg-emerald-50/50 px-4 py-3">
          <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
            What this demo is testing
          </div>
          <p className="mt-1 max-w-4xl text-sm leading-relaxed text-slate-800">
            Instead of letting a coding agent read unbounded whole files, what if you give it one
            read-only, size-capped lookup tool (<code className="font-mono font-semibold text-emerald-900">≤ 2,048 bytes</code>)
            that stays locked inside the repo folder? We test 6 tasks comparing native file reads
            alone against adding the bounded <code className="font-mono font-semibold text-emerald-900">osp-gen1</code>{' '}
            tool.
          </p>
        </div>
      </div>
    </header>
  );
}
