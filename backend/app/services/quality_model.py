from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
import json
from pathlib import Path
from typing import Any

import joblib
import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier, RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from app.core.config import MODELS_STORE_DIR
from app.services.features import (
    ALL_FEATURE_NAMES,
    AMPLITUDE_FEATURES,
    BEAT_FEATURES,
    FREQUENCY_FEATURES,
    extract_segment_features,
    features_dict_to_vector,
)
from app.services.preprocessing import preprocess_ecg

MODEL_PATH = MODELS_STORE_DIR / "quality_rf.joblib"
MODEL_META_PATH = MODELS_STORE_DIR / "quality_rf_meta.json"


@dataclass
class LoadedQualityModel:
    pipeline: Pipeline
    feature_names: list[str]
    metadata: dict[str, Any]


_MODEL_CACHE: LoadedQualityModel | None = None


def generate_synthetic_pqrst_ecg(
    duration_seconds: float,
    sampling_rate: float,
    bpm: float = 70.0,
    rng: np.random.Generator | None = None,
) -> tuple[np.ndarray, np.ndarray]:
    """
    Generate a physiologically plausible P-QRS-T ECG waveform and reference R-peak indices
    using Gaussian-kernel beat synthesis with realistic heart-rate variability.
    """
    if rng is None:
        rng = np.random.default_rng(42)
    n = int(round(duration_seconds * sampling_rate))
    t = np.arange(n, dtype=np.float64) / sampling_rate
    ecg = np.zeros(n, dtype=np.float64)

    mean_rr = 60.0 / bpm
    beat_times: list[float] = []
    cur_t = float(rng.uniform(0.25, 0.55))
    while cur_t < duration_seconds - 0.25:
        beat_times.append(cur_t)
        rr_jitter = float(rng.normal(0.0, 0.025 * mean_rr))
        cur_t += max(0.35, mean_rr + rr_jitter)

    # P, Q, R, S, T wave components: (offset_s, amplitude_mV, width_s)
    components = [
        (-0.16, 0.11, 0.028),   # P
        (-0.042, -0.14, 0.011), # Q
        (0.0, 1.15, 0.013),     # R
        (0.038, -0.24, 0.014),  # S
        (0.24, 0.28, 0.055),    # T
    ]

    for bt in beat_times:
        amp_mod = float(rng.uniform(0.94, 1.06))
        for dt_offset, amp, width in components:
            center = bt + dt_offset
            lo = max(0, int((center - 4.0 * width) * sampling_rate))
            hi = min(n, int((center + 4.0 * width) * sampling_rate) + 1)
            if hi > lo:
                tau = t[lo:hi] - center
                ecg[lo:hi] += (amp * amp_mod) * np.exp(-0.5 * np.square(tau / width))

    # Very subtle physiological noise floor
    ecg += rng.normal(0.0, 0.012, size=n)
    r_peaks = np.asarray([int(round(bt * sampling_rate)) for bt in beat_times if 0 <= int(round(bt * sampling_rate)) < n], dtype=int)
    return ecg, r_peaks


def inject_controlled_artifact(
    clean_ecg: np.ndarray,
    sampling_rate: float,
    artifact_kind: str,
    snr_db: float | None = None,
    rng: np.random.Generator | None = None,
) -> np.ndarray:
    """Apply controlled reproducible signal corruption for training or evaluation."""
    if rng is None:
        rng = np.random.default_rng(42)
    sig = clean_ecg.copy()
    n = len(sig)
    t = np.arange(n, dtype=np.float64) / sampling_rate
    sig_power = float(np.mean(np.square(sig - np.mean(sig)))) + 1e-9

    def _scale_noise(noise: np.ndarray, target_snr_db: float) -> np.ndarray:
        n_pow = float(np.mean(np.square(noise))) + 1e-12
        desired_n_pow = sig_power / (10.0 ** (target_snr_db / 10.0))
        return noise * np.sqrt(desired_n_pow / n_pow)

    if artifact_kind == "clean":
        return sig

    if artifact_kind in ("bw", "baseline_wander"):
        f_drift = float(rng.uniform(0.12, 0.35))
        drift = np.sin(2 * np.pi * f_drift * t + rng.uniform(0, 2 * np.pi)) + 0.4 * np.sin(2 * np.pi * 0.08 * t)
        target = snr_db if snr_db is not None else float(rng.uniform(-4.0, 2.0))
        return sig + _scale_noise(drift, target)

    if artifact_kind in ("hf", "ma", "high_freq_noise"):
        raw_n = rng.normal(0.0, 1.0, size=n)
        from scipy import signal as sp_signal

        nyq = 0.5 * sampling_rate
        if nyq > 45.0:
            sos = sp_signal.butter(3, [38.0, min(95.0, 0.9 * nyq)], btype="bandpass", fs=sampling_rate, output="sos")
            hf_n = sp_signal.sosfiltfilt(sos, raw_n) + 0.3 * raw_n
        else:
            hf_n = raw_n
        target = snr_db if snr_db is not None else float(rng.uniform(-3.0, 5.0))
        return sig + _scale_noise(hf_n, target)

    if artifact_kind == "powerline":
        line_hz = float(rng.choice([50.0, 60.0]))
        if 0.5 * sampling_rate <= line_hz + 3.0:
            line_hz = 0.35 * sampling_rate
        tone = np.sin(2 * np.pi * line_hz * t + rng.uniform(0, 2 * np.pi))
        target = snr_db if snr_db is not None else float(rng.uniform(-2.0, 4.0))
        return sig + _scale_noise(tone, target)

    if artifact_kind == "clipping":
        amp = float(np.percentile(np.abs(sig), 96))
        clip_level = max(0.15, amp * float(rng.uniform(0.45, 0.7)))
        return np.clip(sig, -clip_level, clip_level)

    if artifact_kind == "flatline":
        start = int(rng.uniform(0.1, 0.35) * n)
        dur = int(rng.uniform(0.45, 0.75) * n)
        end = min(n, start + dur)
        sig[start:end] = float(np.median(sig))
        return sig

    if artifact_kind in ("em", "transient_artifact"):
        # Electrode motion / abrupt impulse spikes
        num_spikes = int(rng.integers(2, 5))
        spike_sig = np.zeros(n, dtype=np.float64)
        for _ in range(num_spikes):
            center = int(rng.integers(int(0.1 * n), int(0.9 * n)))
            width = max(2, int(round(0.018 * sampling_rate)))
            lo = max(0, center - 4 * width)
            hi = min(n, center + 4 * width)
            tau = np.arange(lo, hi) - center
            amp = float(rng.choice([-1.0, 1.0]) * rng.uniform(2.5, 4.5))
            spike_sig[lo:hi] += amp * np.exp(-0.5 * np.square(tau / width))
        return sig + spike_sig

    # mixed
    out = sig
    choices = rng.choice(["baseline_wander", "high_freq_noise", "powerline", "transient_artifact"], size=2, replace=False)
    for kind in choices:
        out = inject_controlled_artifact(out, sampling_rate, str(kind), snr_db=snr_db, rng=rng)
    return out


def build_classifier_pipeline(model_name: str = "random_forest", random_seed: int = 42) -> Pipeline:
    """Create a scikit-learn classifier pipeline for segment quality prediction."""
    if model_name == "logistic_regression":
        clf = LogisticRegression(max_iter=1500, class_weight="balanced", random_state=random_seed)
    elif model_name == "hist_gb":
        clf = HistGradientBoostingClassifier(max_depth=5, learning_rate=0.08, max_iter=150, random_state=random_seed)
    else:
        clf = RandomForestClassifier(
            n_estimators=160,
            max_depth=10,
            min_samples_leaf=3,
            class_weight="balanced",
            random_state=random_seed,
            n_jobs=1,
        )
    return Pipeline([("scaler", StandardScaler()), ("clf", clf)])


def train_and_save_default_model(random_seed: int = 42) -> LoadedQualityModel:
    """
    Train and cache a deterministic baseline 3-class + binary-clean Random Forest SQI model.
    Uses controlled multi-artifact physiological ECG segments (seed=42) with explicit provenance.
    """
    global _MODEL_CACHE
    rng = np.random.default_rng(random_seed)
    fs = 250.0
    win_sec = 5.0

    X_rows: list[np.ndarray] = []
    y_labels: list[str] = []  # Clean | Degraded | Unreliable

    # Generate balanced cohort of Clean (200), Degraded (200), Unreliable (200)
    scenarios = [
        ("Clean", "clean", None, 180),
        ("Clean", "baseline_wander", 16.0, 40),
        ("Degraded", "baseline_wander", 2.5, 50),
        ("Degraded", "high_freq_noise", 4.5, 50),
        ("Degraded", "powerline", 2.0, 50),
        ("Degraded", "clipping", None, 40),
        ("Unreliable", "flatline", None, 60),
        ("Unreliable", "high_freq_noise", -4.0, 50),
        ("Unreliable", "transient_artifact", -2.0, 50),
        ("Unreliable", "mixed", -3.0, 50),
    ]

    for label, kind, snr, count in scenarios:
        for _ in range(count):
            bpm = float(rng.uniform(54.0, 102.0))
            raw_clean, _ = generate_synthetic_pqrst_ecg(win_sec, fs, bpm=bpm, rng=rng)
            raw_sig = inject_controlled_artifact(raw_clean, fs, kind, snr_db=snr, rng=rng)
            filt_sig = preprocess_ecg(raw_sig, fs)
            feats = extract_segment_features(raw_sig, filt_sig, fs)
            X_rows.append(features_dict_to_vector(feats))
            y_labels.append(label)

    X = np.vstack(X_rows)
    y = np.asarray(y_labels)
    pipe = build_classifier_pipeline("random_forest", random_seed=random_seed)
    pipe.fit(X, y)

    meta = {
        "model_type": "RandomForestClassifier",
        "training_source": "Calibrated Physiological ECG Benchmark v1 (synthetic P-QRS-T + controlled multi-artifact injections)",
        "random_seed": random_seed,
        "sample_count": int(len(y)),
        "classes": list(pipe.classes_),
        "feature_names": ALL_FEATURE_NAMES,
        "feature_groups": {
            "amplitude": AMPLITUDE_FEATURES,
            "frequency": FREQUENCY_FEATURES,
            "beat": BEAT_FEATURES,
        },
        "trained_at": datetime.now(timezone.utc).isoformat(),
    }

    MODELS_STORE_DIR.mkdir(parents=True, exist_ok=True)
    joblib.dump(pipe, MODEL_PATH)
    MODEL_META_PATH.write_text(json.dumps(meta, indent=2), encoding="utf-8")

    _MODEL_CACHE = LoadedQualityModel(pipeline=pipe, feature_names=ALL_FEATURE_NAMES, metadata=meta)
    return _MODEL_CACHE


def get_quality_model() -> LoadedQualityModel:
    """Return cached local quality model, loading or training deterministically if absent."""
    global _MODEL_CACHE
    if _MODEL_CACHE is not None:
        return _MODEL_CACHE
    if MODEL_PATH.exists() and MODEL_META_PATH.exists():
        try:
            pipe = joblib.load(MODEL_PATH)
            meta = json.loads(MODEL_META_PATH.read_text(encoding="utf-8"))
            if meta.get("feature_names") == ALL_FEATURE_NAMES:
                _MODEL_CACHE = LoadedQualityModel(
                    pipeline=pipe,
                    feature_names=ALL_FEATURE_NAMES,
                    metadata=meta,
                )
                return _MODEL_CACHE
        except Exception:
            pass
    return train_and_save_default_model(random_seed=42)


def predict_segment_quality_ml(features: dict[str, Any]) -> dict[str, Any]:
    """Predict class probabilities and clean probability for a single segment."""
    loaded = get_quality_model()
    vec = features_dict_to_vector(features).reshape(1, -1)
    probs = loaded.pipeline.predict_proba(vec)[0]
    classes = list(loaded.pipeline.classes_)
    prob_map = {str(cls): round(float(p), 4) for cls, p in zip(classes, probs)}
    pred_class = str(classes[int(np.argmax(probs))])
    p_clean = float(prob_map.get("Clean", 0.0))
    p_degraded = float(prob_map.get("Degraded", 0.0))
    # Soft probability-weighted ML quality expectation
    ml_expected_score = round(100.0 * p_clean + 62.0 * p_degraded + 18.0 * float(prob_map.get("Unreliable", 0.0)), 2)
    return {
        "predicted_class": pred_class,
        "probabilities": prob_map,
        "p_clean": round(p_clean, 4),
        "ml_expected_score": ml_expected_score,
    }
