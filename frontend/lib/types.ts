export interface AuthUser {
  id: string;
  full_name: string;
  email: string;
  organization?: string | null;
  role: "researcher" | "judge" | string;
  created_at: string;
}

export interface AuthResponse {
  token: string;
  user: AuthUser;
  seeded_sample_id?: string | null;
}

export type QualityStatus = "Clean" | "Degraded" | "Unreliable" | "Pending";

export interface StageProgressItem {
  key: string;
  label: string;
  status: "pending" | "in_progress" | "completed" | "failed";
  detail?: string | null;
  completed_at?: string | null;
}

export interface TimelineBlock {
  start_time: number;
  end_time: number;
  status: QualityStatus;
  label: string;
  mean_score: number;
}

export interface ArtifactRollupItem {
  artifact_type: string;
  label: string;
  detected: boolean;
  severity: "None" | "Low" | "Moderate" | "High";
  affected_duration_seconds: number;
  intervals: [number, number][];
  evidence: string;
  event_count: number;
}

export interface GateSummary {
  decision: "ACCEPTED" | "PARTIAL ACCEPTANCE" | "REJECTED";
  recommendation: string;
  clean_pct: number;
  degraded_pct: number;
  unreliable_pct: number;
  rejected_segment_count: number;
  caution_segment_count: number;
  rejected_segments: {
    segment_index: number;
    start_time: number;
    end_time: number;
    quality_score: number;
    quality_status: string;
    rejection_reason: string | null;
  }[];
  caution_segments: {
    segment_index: number;
    start_time: number;
    end_time: number;
    quality_score: number;
    quality_status: string;
    rejection_reason: string | null;
  }[];
}

export interface AnalysisConfig {
  window_seconds: number;
  overlap_pct: number;
  apply_filter: boolean;
  bandpass_low_hz: number;
  bandpass_high_hz: number;
  notch_freq_hz: number | null;
  artifact_detection_enabled: boolean;
  ml_classifier_enabled: boolean;
  clean_threshold: number;
  degraded_threshold: number;
}

export interface AnalysisSummary {
  timeline_blocks?: TimelineBlock[];
  artifact_rollup?: Record<string, ArtifactRollupItem>;
  reliability_gate?: GateSummary;
  validation_notes?: string[];
  reference_metrics?: {
    available: boolean;
    raw_snr_db: number;
    filtered_snr_db: number;
    raw_correlation: number;
    filtered_correlation: number;
  } | null;
  mean_bpm?: number;
}

export interface AnalysisItem {
  id: string;
  name: string;
  original_filename: string;
  file_path: string;
  channel_name: string;
  dataset_name?: string | null;
  sampling_rate: number;
  duration_seconds: number;
  sample_count: number;
  overall_score: number;
  overall_status: QualityStatus;
  clean_pct: number;
  degraded_pct: number;
  unreliable_pct: number;
  status: "queued" | "processing" | "completed" | "failed";
  current_stage: string;
  stage_progress_json: StageProgressItem[];
  error_message?: string | null;
  config_json: AnalysisConfig;
  summary_json: AnalysisSummary;
  created_at: string;
  artifact_count: number;
  segment_count: number;
}

export interface SegmentItem {
  id: string;
  analysis_id: string;
  segment_index: number;
  start_time: number;
  end_time: number;
  start_sample: number;
  end_sample: number;
  quality_score: number;
  quality_status: QualityStatus;
  main_finding: string;
  feature_json: Record<string, unknown>;
  rejection_reason?: string | null;
}

export interface ArtifactEvent {
  id: string;
  analysis_id: string;
  segment_id?: string | null;
  artifact_type: string;
  severity: string;
  start_time: number;
  end_time: number;
  evidence_json: Record<string, unknown>;
}

export interface WaveformData {
  analysis_id: string;
  sampling_rate: number;
  duration_seconds: number;
  total_samples: number;
  start_time: number;
  end_time: number;
  downsampled: boolean;
  returned_points: number;
  times: number[];
  raw: number[];
  filtered?: number[] | null;
  reference?: number[] | null;
}

export interface SignalUploadResult {
  file_path: string;
  original_filename: string;
  detected_channels: string[];
  selected_channel: string;
  inferred_sampling_rate: number | null;
  needs_sampling_rate: boolean;
  sample_count: number;
  duration_seconds: number | null;
  format: string;
  validation_notes: string[];
  reference_file_path?: string | null;
}

export interface SignalPreviewResult {
  original_filename: string;
  file_path: string;
  detected_channels: string[];
  selected_channel: string;
  sampling_rate: number | null;
  needs_sampling_rate: boolean;
  sample_count: number;
  duration_seconds: number | null;
  times: number[];
  values: number[];
  min_value: number;
  max_value: number;
  validation_notes: string[];
}

export interface DatasetInfo {
  key: string;
  name: string;
  description: string;
  status: string;
  local_dir: string;
  license: string;
  attribution: string;
  records: {
    record_id: string;
    filename: string;
    file_path: string;
    format: string;
  }[];
  available_remote_records: string[];
}

export interface EvaluationMetricItem {
  id: string;
  evaluation_id: string;
  metric_name: string;
  metric_value: number;
  class_name?: string | null;
  slice_label?: string | null;
}

export interface EvaluationItem {
  id: string;
  experiment_name: string;
  preset_type: string;
  dataset_name: string;
  dataset_version: string;
  model_name: string;
  config_json: Record<string, unknown>;
  summary_json: {
    train_count?: number;
    test_count?: number;
    split_strategy?: string;
    reproduction_command?: string;
    primary_metrics?: Record<string, number | null>;
    model_comparison?: Record<string, unknown>[];
    per_class_metrics?: Record<string, unknown>[];
    confusion_matrix?: { labels: string[]; matrix: number[][] };
    noise_robustness_curve?: Record<string, unknown>[];
    coverage_tradeoff?: Record<string, unknown>[];
    ablation_results?: Record<string, unknown>[];
    failed_samples?: Record<string, unknown>[];
  };
  random_seed: number;
  duration_seconds: number;
  created_at: string;
  status: string;
  metrics: EvaluationMetricItem[];
}

export interface SettingsPayload {
  analysis_defaults: AnalysisConfig;
  workspace_profile: {
    workspace_name: string;
    researcher_name: string;
    retention_days: number;
    local_only: boolean;
  };
  storage: {
    data_dir: string;
    database_path: string;
    uploads_dir: string;
    uploads_bytes: number;
    processed_bytes: number;
    exports_bytes: number;
    database_bytes: number;
    total_bytes: number;
  };
  about: {
    app_version: string;
    engine_version: string;
    github_url: string;
    dataset_attribution: string[];
  };
}
