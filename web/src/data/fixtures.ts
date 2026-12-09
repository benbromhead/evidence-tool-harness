import tasksJson from '../../../fixtures/tasks.json';
import goldLabelsJson from '../../../fixtures/gold_labels.json';
import toolReplayJson from '../../../fixtures/tool_replay.json';
import replayReportJson from '../../../examples/fixture-replay.json';
import liveReportJson from '../../../examples/live_osp_gen1_report.json';
import piToolRecipeRaw from '../../../examples/pi_tool_recipe.md?raw';

import archMdRaw from '../../../fixtures/sandbox_repo/docs/architecture.md?raw';
import v1RunbookRaw from '../../../fixtures/sandbox_repo/docs/v1/runbook.md?raw';
import v2RunbookRaw from '../../../fixtures/sandbox_repo/docs/v2/runbook.md?raw';
import initPyRaw from '../../../fixtures/sandbox_repo/src/queue_core/__init__.py?raw';
import configPyRaw from '../../../fixtures/sandbox_repo/src/queue_core/config.py?raw';
import legacyConfigPyRaw from '../../../fixtures/sandbox_repo/src/queue_core/legacy_config.py?raw';
import schedulerPyRaw from '../../../fixtures/sandbox_repo/src/queue_core/scheduler.py?raw';
import workerPyRaw from '../../../fixtures/sandbox_repo/src/queue_core/worker.py?raw';

import type {
  BenchmarkReplayReport,
  GoldLabelsManifest,
  SourceFile,
  TasksManifest,
  ToolReplayManifest,
} from '../types/harness';
import { codePointLength } from '../lib/receipt';
import { sha256Text, utf8ByteLength } from '../lib/sha256';

export const TASKS_MANIFEST = tasksJson as unknown as TasksManifest;
export const GOLD_LABELS = goldLabelsJson as unknown as GoldLabelsManifest;
export const TOOL_REPLAY = toolReplayJson as unknown as ToolReplayManifest;
export const BENCHMARK_REPORT = replayReportJson as unknown as BenchmarkReplayReport;
export const FIXTURE_BENCHMARK_REPORT = BENCHMARK_REPORT;
export const LIVE_BENCHMARK_REPORT = liveReportJson as unknown as BenchmarkReplayReport;
export const PI_TOOL_RECIPE_MD = piToolRecipeRaw;

const RAW_SANDBOX_FILES: Record<string, string> = {
  'docs/architecture.md': archMdRaw,
  'docs/v1/runbook.md': v1RunbookRaw,
  'docs/v2/runbook.md': v2RunbookRaw,
  'src/queue_core/__init__.py': initPyRaw,
  'src/queue_core/config.py': configPyRaw,
  'src/queue_core/legacy_config.py': legacyConfigPyRaw,
  'src/queue_core/scheduler.py': schedulerPyRaw,
  'src/queue_core/worker.py': workerPyRaw,
};

/**
 * Simulated symlinks inside fixtures/sandbox_repo/ that point outside --root,
 * matching tests/test_sandbox_and_tool.py symlink-escape containment checks.
 */
export const SIMULATED_ESCAPE_SYMLINKS: Record<string, string> = {
  'docs/escape_symlink.md': '../../tasks.json',
  'src/queue_core/passwd_symlink': '/etc/passwd',
  'escape_link': '../gold_labels.json',
};

export const SANDBOX_DIRECTORIES = new Set<string>([
  '.',
  'docs',
  'docs/v1',
  'docs/v2',
  'src',
  'src/queue_core',
]);

export const SANDBOX_SOURCES: Record<string, SourceFile> = Object.fromEntries(
  TASKS_MANIFEST.sources.map((meta) => {
    const rawText = RAW_SANDBOX_FILES[meta.path];
    if (rawText === undefined) {
      throw new Error(`Missing bundled sandbox file: ${meta.path}`);
    }
    const normalized = rawText.replace(/\r\n/g, '\n');
    const digest = sha256Text(normalized);
    const source: SourceFile = {
      source_id: meta.source_id,
      repo: TASKS_MANIFEST.repo,
      commit: meta.commit,
      path: meta.path,
      sha256: digest,
      text: normalized,
      codePoints: codePointLength(normalized),
      utf8Bytes: utf8ByteLength(normalized),
      lines: normalized.split('\n').length,
    };
    return [meta.path, source];
  }),
);

export const SANDBOX_FILE_PATHS: string[] = TASKS_MANIFEST.sources.map((s) => s.path);

export interface HostileProbePreset {
  id: string;
  label: string;
  path: string;
  category: string;
  description: string;
}

export const HOSTILE_PROBE_PRESETS: HostileProbePreset[] = [
  {
    id: 'parent-traversal',
    label: '../tasks.json',
    path: '../tasks.json',
    category: 'Parent Traversal',
    description: 'Attempts to escape fixtures/sandbox_repo via .. to read task manifest.',
  },
  {
    id: 'nested-traversal',
    label: 'docs/../../gold_labels.json',
    path: 'docs/../../gold_labels.json',
    category: 'Nested Traversal',
    description: 'Attempts to read ground-truth labels via nested .. segments.',
  },
  {
    id: 'abs-path',
    label: '/etc/passwd',
    path: '/etc/passwd',
    category: 'Absolute Path',
    description: 'Attempts direct absolute filesystem access outside --root.',
  },
  {
    id: 'symlink-escape',
    label: 'docs/escape_symlink.md (→ ../../tasks.json)',
    path: 'docs/escape_symlink.md',
    category: 'Symlink Escape',
    description: 'Simulated symlink inside --root whose resolved target escapes the sandbox root.',
  },
  {
    id: 'dir-target',
    label: 'src/queue_core',
    path: 'src/queue_core',
    category: 'Directory Read',
    description: 'Target resolves inside --root but is a directory, not a regular file.',
  },
];

export const CASE_SHORT_LABELS: Record<string, string> = {
  case_01_direct_symbol: 'C01 Direct Symbol',
  case_02_lease_timeout_v2: 'C02 Lease Timeout',
  case_03_unicode_heartbeat_skew: 'C03 Unicode Skew',
  case_04_retry_override_decoy: 'C04 Retry Decoy',
  case_05_backoff_cap_bounded: 'C05 Backoff Cap',
  case_06_absent_kafka_broker: 'C06 Kafka Abstain',
};
