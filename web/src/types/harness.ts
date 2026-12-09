export interface PinnedSourceManifest {
  source_id: string;
  path: string;
  commit: string;
  sha256: string;
  code_points: number;
  bytes: number;
  lines: number;
}

export interface BenchmarkTask {
  case_id: string;
  category: string;
  question: string;
  explicit_tool_paths: string[];
}

export interface TasksManifest {
  fixture_id: string;
  repo: string;
  commit: string;
  commit_note: string;
  encoding: string;
  line_ending_policy: string;
  repo_root: string;
  default_tool_max_output_bytes: number;
  pinned_host_runtime: {
    python_spec: string;
    tested_python: string;
    harness_version: string;
    host_adapter_status: string;
  };
  sources: PinnedSourceManifest[];
  cases: BenchmarkTask[];
}

export type ReportMode = 'live' | 'fixture';

export interface AcceptedEvidence {
  path: string;
  start: number;
  end: number;
  start_line: number;
  end_line: number;
  must_contain: string[];
  core_values?: string[];
}

export interface GoldLabel {
  expected_status: 'cited' | 'abstain';
  expected_answer: string | null;
  accepted_evidence: AcceptedEvidence[];
  decoy_paths: string[];
}

export interface GoldLabelsManifest {
  fixture_id: string;
  commit: string;
  note: string;
  labels: Record<string, GoldLabel>;
}

export interface ReplaySpan {
  source_id: string;
  start: number;
  end: number;
  text: string;
  score: number;
}

export interface ToolReplayEntry {
  status: string;
  uncertain: boolean;
  confidence: number;
  note?: string;
  spans: ReplaySpan[];
  billing: null;
  diagnostics: {
    latency_ms: number | null;
    windows: number;
    windows_left_out: number;
  };
}

export interface ToolReplayManifest {
  replay_label: string;
  live_api_run: boolean;
  disclaimer: string;
  model: string;
  version: string;
  cases: Record<string, ToolReplayEntry>;
}

export interface EvidenceReceipt {
  source_id: string;
  repo: string;
  commit: string;
  path: string;
  submitted_text_sha256: string;
  start: number;
  end: number;
  start_line: number | null;
  end_line: number | null;
  quoted_text: string;
  status: string;
  valid_span: boolean;
  validation_error: string | null;
}

export interface ArmSummary {
  arm: 'native_search_read' | 'native_plus_evidence_tool';
  native_search_read_available: boolean;
  evidence_tool_enabled: boolean;
  n_cases: number;
  cited_gold_cases: number;
  abstain_gold_cases: number;
  correct_evidence_count: number;
  correct_abstention_count: number;
  wrong_evidence_valid_span_count: number;
  invalid_span_count: number;
  false_abstention_count: number;
  error_count: number;
  overall_accuracy: number;
  evidence_recall: number;
  coverage: number;
  abstention_accuracy: number;
  total_tool_calls: number;
  total_native_read_calls: number;
  total_evidence_tool_calls: number;
  total_returned_output_bytes: number;
  max_single_output_bytes: number;
  all_outputs_within_bound: boolean;
  total_tool_input_chars: number | null;
  total_measured_tokens: number | null;
  tokens_per_success: number | null;
  total_measured_cost_usd: number | null;
  local_end_to_end_ms_total: number;
  provider_latency_ms_total: number | null;
}

export interface BenchmarkRow {
  case_id: string;
  arm: 'native_search_read' | 'native_plus_evidence_tool';
  mode: string;
  model: string;
  version: string;
  outcome:
    | 'correct_evidence'
    | 'correct_abstention'
    | 'wrong_evidence_valid_span'
    | 'invalid_span'
    | 'false_abstention'
    | 'error';
  valid_span: boolean | null;
  right_evidence: boolean;
  abstained: boolean;
  end_to_end_ms: number;
  tool_calls: number;
  input_uncached_tokens: number | null;
  input_cached_tokens: number | null;
  output_tokens: number | null;
  selector_tokens: number | null;
  measured_cost: number | null;
  provider_latency_ms: number | null;
  native_search_read_available: boolean;
  evidence_tool_enabled: boolean;
  native_read_calls: number;
  evidence_tool_calls: number;
  files_read: string[];
  returned_output_bytes: number;
  bounded_output_limit_bytes: number | null;
  output_within_bound: boolean;
  tool_input_chars: number | null;
  receipts: EvidenceReceipt[];
  evidence_receipts?: EvidenceReceipt[];
  api_status?: string | null;
  diagnostics_note?: string | null;
  error_message: string | null;
}

export interface BenchmarkReplayReport {
  variant: string;
  mode: string;
  replay_label: string;
  live_api_run: boolean;
  run_timestamp_utc: string;
  controlled_condition: string;
  fixture: {
    fixture_id: string;
    repo: string;
    commit: string;
    line_ending_policy: string;
    default_tool_max_output_bytes: number;
    pinned_host_runtime: {
      python_spec: string;
      tested_python: string;
      harness_version: string;
      host_adapter_status: string;
    };
    n_cases: number;
  };
  sandbox_guardrails: {
    blocks_parent_traversal: boolean;
    blocks_absolute_path: boolean;
    read_only_interface_only: boolean;
  };
  arm_summaries: {
    native_search_read: ArmSummary;
    native_plus_evidence_tool: ArmSummary;
  };
  rows: BenchmarkRow[];
}

export interface SourceFile {
  source_id: string;
  repo: string;
  commit: string;
  path: string;
  sha256: string;
  text: string;
  codePoints: number;
  utf8Bytes: number;
  lines: number;
}

export type SandboxViolationKind =
  | 'MALFORMED_PATH'
  | 'ABSOLUTE_PATH'
  | 'PARENT_TRAVERSAL'
  | 'SYMLINK_ESCAPE'
  | 'NOT_REGULAR_FILE'
  | 'NOT_FOUND';

export interface SandboxCheckResult {
  requestedPath: string;
  allowed: boolean;
  exitCode: 0 | 3;
  normalizedPath: string | null;
  violationKind: SandboxViolationKind | null;
  reason: string;
  symlinkTarget?: string;
  source?: SourceFile;
}

export interface ToolEnvelope {
  tool: 'read_only_evidence_tool';
  mode: 'fixture_replay';
  replay_label: 'synthetic_fixture_replay';
  live_api_run: false;
  read_only: true;
  repo: string;
  commit: string;
  declared_paths: string[];
  question: string;
  status: 'cited' | 'abstained' | 'error';
  max_output_bytes: number;
  provider_usage: null;
  error: string | null;
  truncated: boolean;
  receipts: EvidenceReceipt[];
  bounded: boolean;
  output_bytes: number;
}

export interface SandboxErrorEnvelope {
  tool: 'read_only_evidence_tool';
  read_only: true;
  question: string;
  status: 'error';
  receipts: [];
  error: string;
  exit_code: 3;
  violation_kind: SandboxViolationKind;
}

export interface PlaygroundRunResult {
  blocked: boolean;
  sandboxChecks: SandboxCheckResult[];
  envelope: ToolEnvelope | SandboxErrorEnvelope;
  serializedJson: string;
  outputBytes: number;
  maxOutputBytes: number;
  bounded: boolean;
  truncated: boolean;
  droppedReceiptCount: number;
  totalCandidateReceipts: number;
  toolInputChars: number;
  allCandidateReceipts: EvidenceReceipt[];
  keptReceipts: EvidenceReceipt[];
}
