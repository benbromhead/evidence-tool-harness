import { useState } from 'react';
import { Header } from './components/Header';
import { OspExplainerCard } from './components/OspExplainerCard';
import { KpiStrip } from './components/KpiStrip';
import { SandboxPlayground } from './components/SandboxPlayground';
import { ComparisonCharts } from './components/ComparisonCharts';
import { CaseInspector } from './components/CaseInspector';
import { RecipeViewer } from './components/RecipeViewer';
import { FIXTURE_BENCHMARK_REPORT, LIVE_BENCHMARK_REPORT } from './data/fixtures';
import type { ReportMode } from './types/harness';

export function App() {
  const [reportMode, setReportMode] = useState<ReportMode>('live');
  const [selectedCaseId, setSelectedCaseId] = useState<string>('case_05_backoff_cap_bounded');
  const [selectedFilePath, setSelectedFilePath] = useState<string>('src/queue_core/scheduler.py');
  const [activeSection, setActiveSection] = useState<'results' | 'inspector' | 'sandbox' | 'recipe'>(
    'results',
  );

  const activeReport =
    reportMode === 'live' ? LIVE_BENCHMARK_REPORT : FIXTURE_BENCHMARK_REPORT;

  const handleSelectCase = (caseId: string, shouldScroll = false) => {
    setSelectedCaseId(caseId);
    const matchingRow =
      activeReport.rows.find(
        (r) => r.case_id === caseId && r.arm === 'native_plus_evidence_tool',
      ) ?? activeReport.rows.find((r) => r.case_id === caseId);
    const firstReceiptPath = matchingRow?.receipts[0]?.path ?? matchingRow?.files_read[0];
    if (firstReceiptPath) {
      setSelectedFilePath(firstReceiptPath);
    }
    if (shouldScroll) {
      setActiveSection('inspector');
      document.getElementById('case-inspector')?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const handleInspectFileFromPlayground = (path: string) => {
    setSelectedFilePath(path);
    setActiveSection('inspector');
    document.getElementById('case-inspector')?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleJump = (section: 'results' | 'inspector' | 'sandbox' | 'recipe') => {
    setActiveSection(section);
    if (section === 'results') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (section === 'inspector') {
      document.getElementById('case-inspector')?.scrollIntoView({ behavior: 'smooth' });
    } else if (section === 'sandbox') {
      document.getElementById('sandbox-playground')?.scrollIntoView({ behavior: 'smooth' });
    } else {
      document.getElementById('cli-recipe')?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const isLive = reportMode === 'live';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <Header
        activeSection={activeSection}
        onJump={handleJump}
        report={activeReport}
        reportMode={reportMode}
        onChangeReportMode={setReportMode}
      />

      <main className="mx-auto max-w-[1400px] space-y-6 px-4 py-5 sm:px-6 lg:px-8">
        <KpiStrip report={activeReport} reportMode={reportMode} />

        <OspExplainerCard liveReport={LIVE_BENCHMARK_REPORT} />

        <ComparisonCharts
          report={activeReport}
          reportMode={reportMode}
          selectedCaseId={selectedCaseId}
          onSelectCase={handleSelectCase}
        />

        <CaseInspector
          report={activeReport}
          selectedCaseId={selectedCaseId}
          onSelectCase={(id) => handleSelectCase(id, false)}
          selectedFilePath={selectedFilePath}
          onSelectFilePath={setSelectedFilePath}
        />

        <hr className="border-slate-200" />

        <SandboxPlayground onInspectFile={handleInspectFileFromPlayground} />

        <RecipeViewer />

        <footer className="border-t border-slate-200 pt-4 pb-6 text-center text-xs text-slate-500">
          <span>
            evidence-tool-harness · Static bundle ·{' '}
            <strong className="font-medium text-slate-700">
              {isLive
                ? `Live osp-gen1 run (${activeReport.run_timestamp_utc.slice(0, 10)}; 2,220 measured tokens · $0.000067)`
                : 'Offline sample data (no live API calls)'}
            </strong>{' '}
            · MIT code / CC0-1.0 sample repo
          </span>
        </footer>
      </main>
    </div>
  );
}
export default App;
