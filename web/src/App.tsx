import { useState } from 'react';
import { Header } from './components/Header';
import { KpiStrip } from './components/KpiStrip';
import { SandboxPlayground } from './components/SandboxPlayground';
import { ComparisonCharts } from './components/ComparisonCharts';
import { CaseInspector } from './components/CaseInspector';
import { RecipeViewer } from './components/RecipeViewer';
import { BENCHMARK_REPORT } from './data/fixtures';

export function App() {
  const [selectedCaseId, setSelectedCaseId] = useState<string>('case_04_retry_override_decoy');
  const [selectedFilePath, setSelectedFilePath] = useState<string>('src/queue_core/config.py');
  const [activeSection, setActiveSection] = useState<'workbench' | 'inspector' | 'recipe'>(
    'workbench',
  );

  const handleSelectCase = (caseId: string, shouldScroll = false) => {
    setSelectedCaseId(caseId);
    const matchingRow =
      BENCHMARK_REPORT.rows.find(
        (r) => r.case_id === caseId && r.arm === 'native_plus_evidence_tool',
      ) ?? BENCHMARK_REPORT.rows.find((r) => r.case_id === caseId);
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

  const handleJump = (section: 'workbench' | 'inspector' | 'recipe') => {
    setActiveSection(section);
    if (section === 'workbench') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (section === 'inspector') {
      document.getElementById('case-inspector')?.scrollIntoView({ behavior: 'smooth' });
    } else {
      document.getElementById('cli-recipe')?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <Header activeSection={activeSection} onJump={handleJump} />

      <main className="mx-auto max-w-[1440px] space-y-4 px-5 py-4">
        <KpiStrip />

        {/* Above-the-fold Two-Column Interactive Workbench */}
        <section
          aria-label="Interactive sandbox playground and benchmark comparison"
          className="grid grid-cols-1 gap-4 xl:grid-cols-12"
        >
          <div className="xl:col-span-6">
            <SandboxPlayground onInspectFile={handleInspectFileFromPlayground} />
          </div>
          <div className="xl:col-span-6">
            <ComparisonCharts
              selectedCaseId={selectedCaseId}
              onSelectCase={handleSelectCase}
            />
          </div>
        </section>

        {/* Per-Case Trace & Source File Code Inspector */}
        <CaseInspector
          selectedCaseId={selectedCaseId}
          onSelectCase={(id) => handleSelectCase(id, false)}
          selectedFilePath={selectedFilePath}
          onSelectFilePath={setSelectedFilePath}
        />

        {/* Thin CLI Wrapper Recipe */}
        <RecipeViewer />

        <footer className="border-t border-slate-200 pt-3 pb-6 text-center text-xs text-slate-500">
          <span>
            evidence-tool-harness · Static offline bundle ·{' '}
            <strong className="font-medium text-slate-700">
              Synthetic Fixture Replay (Live API not run; measured tokens &amp; cost are null)
            </strong>{' '}
            · MIT code / CC0-1.0 fixtures
          </span>
        </footer>
      </main>
    </div>
  );
}
export default App;
