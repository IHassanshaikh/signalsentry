from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, Field


class EvaluationRunRequest(BaseModel):
    experiment_name: str = Field(default="Signal Quality Evaluation", min_length=1, max_length=200)
    preset_type: str = Field(
        default="clean_vs_noisy",
        pattern="^(clean_vs_noisy|artifact_type|noise_sensitivity|rejection_tradeoff|filtered_vs_unfiltered|feature_ablation)$",
    )
    dataset_name: str = "auto"  # auto | mitdb_nstdb | calibrated_benchmark
    records: list[str] = Field(default_factory=list)
    noise_type: str = Field(default="mixed", pattern="^(mixed|bw|em|ma|hf|powerline)$")
    noise_intensity_db: float = Field(default=6.0, ge=-10.0, le=30.0)
    window_seconds: float = Field(default=5.0, ge=2.0, le=15.0)
    model_name: str = Field(default="random_forest", pattern="^(rule_based|logistic_regression|random_forest|hist_gb)$")
    random_seed: int = Field(default=42, ge=0, le=999999)


class EvaluationMetricOut(BaseModel):
    id: str
    evaluation_id: str
    metric_name: str
    metric_value: float
    class_name: str | None = None
    slice_label: str | None = None

    model_config = {"from_attributes": True}


class EvaluationOut(BaseModel):
    id: str
    experiment_name: str
    preset_type: str
    dataset_name: str
    dataset_version: str
    model_name: str
    config_json: dict[str, Any]
    summary_json: dict[str, Any]
    random_seed: int
    duration_seconds: float
    created_at: datetime
    status: str
    metrics: list[EvaluationMetricOut] = Field(default_factory=list)

    model_config = {"from_attributes": True}


class EvaluationCompareRequest(BaseModel):
    evaluation_a_id: str
    evaluation_b_id: str


class DatasetRecordAnalyzeRequest(BaseModel):
    name: str | None = None
    config: dict[str, Any] = Field(default_factory=dict)


class SettingsUpdateRequest(BaseModel):
    analysis_defaults: dict[str, Any] | None = None
    workspace_profile: dict[str, Any] | None = None
