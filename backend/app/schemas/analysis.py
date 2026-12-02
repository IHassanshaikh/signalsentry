from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class SignalPreviewRequest(BaseModel):
    file_path: str
    sampling_rate: float | None = Field(default=None, gt=0)
    channel_name: str | None = None
    max_points: int = Field(default=1200, ge=100, le=10000)


class SignalUploadResponse(BaseModel):
    file_path: str
    original_filename: str
    detected_channels: list[str]
    selected_channel: str
    inferred_sampling_rate: float | None
    needs_sampling_rate: bool
    sample_count: int
    duration_seconds: float | None
    format: str
    validation_notes: list[str] = Field(default_factory=list)
    reference_file_path: str | None = None


class SignalPreviewResponse(BaseModel):
    original_filename: str
    file_path: str
    detected_channels: list[str]
    selected_channel: str
    sampling_rate: float | None
    needs_sampling_rate: bool
    sample_count: int
    duration_seconds: float | None
    times: list[float]
    values: list[float]
    min_value: float
    max_value: float
    validation_notes: list[str] = Field(default_factory=list)


class AnalysisConfigSchema(BaseModel):
    window_seconds: float = Field(default=5.0, ge=1.0, le=30.0)
    overlap_pct: float = Field(default=50.0, ge=0.0, le=90.0)
    apply_filter: bool = True
    bandpass_low_hz: float = Field(default=0.5, ge=0.05, le=10.0)
    bandpass_high_hz: float = Field(default=40.0, ge=10.0, le=150.0)
    notch_freq_hz: float | None = Field(default=None)
    artifact_detection_enabled: bool = True
    ml_classifier_enabled: bool = True
    clean_threshold: float = Field(default=80.0, ge=40.0, le=99.0)
    degraded_threshold: float = Field(default=50.0, ge=10.0, le=79.0)


class AnalysisCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    file_path: str
    original_filename: str
    sampling_rate: float = Field(gt=1.0, le=10000.0)
    channel_name: str = "ECG"
    dataset_name: str | None = None
    reference_file_path: str | None = None
    config: AnalysisConfigSchema = Field(default_factory=AnalysisConfigSchema)
    run_sync: bool = False


class RerunAnalysisRequest(BaseModel):
    config: AnalysisConfigSchema = Field(default_factory=AnalysisConfigSchema)
    sampling_rate: float | None = Field(default=None, gt=1.0, le=10000.0)


class StageProgressItem(BaseModel):
    key: str
    label: str
    status: str  # pending | in_progress | completed | failed
    detail: str | None = None
    completed_at: str | None = None


class SegmentOut(BaseModel):
    id: str
    analysis_id: str
    segment_index: int
    start_time: float
    end_time: float
    start_sample: int
    end_sample: int
    quality_score: float
    quality_status: str
    main_finding: str
    feature_json: dict[str, Any]
    rejection_reason: str | None = None

    model_config = {"from_attributes": True}


class ArtifactOut(BaseModel):
    id: str
    analysis_id: str
    segment_id: str | None = None
    artifact_type: str
    severity: str
    start_time: float
    end_time: float
    evidence_json: dict[str, Any]

    model_config = {"from_attributes": True}


class AnalysisOut(BaseModel):
    id: str
    name: str
    original_filename: str
    file_path: str
    channel_name: str
    dataset_name: str | None = None
    sampling_rate: float
    duration_seconds: float
    sample_count: int
    overall_score: float
    overall_status: str
    clean_pct: float
    degraded_pct: float
    unreliable_pct: float
    status: str
    current_stage: str
    stage_progress_json: list[dict[str, Any]]
    error_message: str | None = None
    config_json: dict[str, Any]
    summary_json: dict[str, Any]
    created_at: datetime
    artifact_count: int = 0
    segment_count: int = 0

    model_config = {"from_attributes": True}


class WaveformResponse(BaseModel):
    analysis_id: str
    sampling_rate: float
    duration_seconds: float
    total_samples: int
    start_time: float
    end_time: float
    downsampled: bool
    returned_points: int
    times: list[float]
    raw: list[float]
    filtered: list[float] | None = None
    reference: list[float] | None = None


class AnalysisCompareRequest(BaseModel):
    analysis_a_id: str
    analysis_b_id: str


class GateExportRequest(BaseModel):
    mode: str = Field(default="clean_only", pattern="^(clean_only|clean_and_degraded)$")
    use_filtered: bool = False
