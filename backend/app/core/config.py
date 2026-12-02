from __future__ import annotations

from pathlib import Path
from typing import Any


REPO_ROOT: Path = Path(__file__).resolve().parents[3]
BACKEND_ROOT: Path = Path(__file__).resolve().parents[2]
DATA_DIR: Path = REPO_ROOT / "data"
UPLOADS_DIR: Path = DATA_DIR / "uploads"
PROCESSED_DIR: Path = DATA_DIR / "processed"
DATASETS_DIR: Path = DATA_DIR / "datasets"
EXPORTS_DIR: Path = DATA_DIR / "exports"
SAMPLE_ECG_DIR: Path = DATASETS_DIR / "sample_ecg"
MITDB_DIR: Path = DATASETS_DIR / "mitdb"
NSTDB_DIR: Path = DATASETS_DIR / "nstdb"
CUSTOM_DATASETS_DIR: Path = DATASETS_DIR / "custom"
DB_PATH: Path = DATA_DIR / "signalsentry.db"
MODELS_STORE_DIR: Path = BACKEND_ROOT / "app" / "models_store"
RESEARCH_RESULTS_DIR: Path = REPO_ROOT / "research" / "results"

APP_NAME = "SignalSentry"
APP_VERSION = "1.0.0"
ENGINE_VERSION = "1.0.0"
GITHUB_URL = "https://github.com/signalsentry/signalsentry"

PIPELINE_STAGES: list[tuple[str, str]] = [
    ("reading_signal", "Reading signal"),
    ("validating_data", "Validating data"),
    ("segmenting_waveform", "Segmenting waveform"),
    ("extracting_features", "Extracting features"),
    ("detecting_artifacts", "Detecting artifacts"),
    ("computing_score", "Computing reliability score"),
    ("preparing_results", "Preparing results"),
]

DEFAULT_ANALYSIS_CONFIG: dict[str, Any] = {
    "window_seconds": 5.0,
    "overlap_pct": 50.0,
    "apply_filter": True,
    "bandpass_low_hz": 0.5,
    "bandpass_high_hz": 40.0,
    "notch_freq_hz": None,
    "artifact_detection_enabled": True,
    "ml_classifier_enabled": True,
    "clean_threshold": 80.0,
    "degraded_threshold": 50.0,
}

DEFAULT_SETTINGS: dict[str, Any] = {
    "analysis_defaults": dict(DEFAULT_ANALYSIS_CONFIG),
    "workspace_profile": {
        "workspace_name": "Signal Reliability Lab",
        "researcher_name": "Hassan",
        "retention_days": 90,
        "local_only": True,
    },
}


def ensure_directories() -> None:
    """Create required local storage directories if missing."""
    for directory in (
        DATA_DIR,
        UPLOADS_DIR,
        PROCESSED_DIR,
        DATASETS_DIR,
        EXPORTS_DIR,
        SAMPLE_ECG_DIR,
        MITDB_DIR,
        NSTDB_DIR,
        CUSTOM_DATASETS_DIR,
        MODELS_STORE_DIR,
        RESEARCH_RESULTS_DIR,
    ):
        directory.mkdir(parents=True, exist_ok=True)
