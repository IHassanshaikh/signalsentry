from __future__ import annotations

import numpy as np

from app.services.features import extract_segment_features
from app.services.preprocessing import preprocess_ecg
from app.services.quality_model import generate_synthetic_pqrst_ecg, inject_controlled_artifact
from app.services.quality_rules import evaluate_segment_rules
from app.services.scoring import compute_segment_score
from app.services.segmentation import aggregate_timeline


def _run_window_check(raw: np.ndarray, fs: float = 250.0) -> tuple[dict, list[str]]:
    filt = preprocess_ecg(raw, fs)
    feats = extract_segment_features(raw, filt, fs)
    findings, penalties = evaluate_segment_rules(feats, fs, len(raw) / fs)
    scored = compute_segment_score(feats, findings, penalties, ml_prediction=None, ml_enabled=False)
    return scored, [f.artifact_type for f in findings]


def test_clean_ecg_scores_clean() -> None:
    rng = np.random.default_rng(7)
    clean, _ = generate_synthetic_pqrst_ecg(5.0, 250.0, bpm=72.0, rng=rng)
    scored, found = _run_window_check(clean, 250.0)
    assert scored["quality_status"] == "Clean"
    assert scored["quality_score"] >= 80.0
    assert found == []


def test_flatline_detector() -> None:
    flat = np.full(1250, 0.05, dtype=np.float64)
    scored, found = _run_window_check(flat, 250.0)
    assert "flatline" in found
    assert scored["quality_status"] == "Unreliable"
    assert scored["quality_score"] < 50.0


def test_clipping_detector() -> None:
    rng = np.random.default_rng(11)
    clean, _ = generate_synthetic_pqrst_ecg(5.0, 250.0, bpm=72.0, rng=rng)
    clipped = np.clip(clean * 2.5, -0.4, 0.4)
    scored, found = _run_window_check(clipped, 250.0)
    assert "clipping" in found
    assert scored["quality_score"] < 80.0


def test_baseline_wander_detector() -> None:
    rng = np.random.default_rng(13)
    clean, _ = generate_synthetic_pqrst_ecg(5.0, 250.0, bpm=70.0, rng=rng)
    drifted = inject_controlled_artifact(clean, 250.0, "baseline_wander", snr_db=-2.0, rng=rng)
    scored, found = _run_window_check(drifted, 250.0)
    assert "baseline_wander" in found
    assert scored["quality_score"] < 80.0


def test_high_frequency_noise_detector() -> None:
    rng = np.random.default_rng(17)
    clean, _ = generate_synthetic_pqrst_ecg(5.0, 250.0, bpm=70.0, rng=rng)
    noisy = inject_controlled_artifact(clean, 250.0, "high_freq_noise", snr_db=-3.0, rng=rng)
    scored, found = _run_window_check(noisy, 250.0)
    assert "high_freq_noise" in found
    assert scored["quality_score"] < 80.0


def test_powerline_interference_detector() -> None:
    rng = np.random.default_rng(19)
    clean, _ = generate_synthetic_pqrst_ecg(5.0, 250.0, bpm=70.0, rng=rng)
    pl = inject_controlled_artifact(clean, 250.0, "powerline", snr_db=-2.0, rng=rng)
    scored, found = _run_window_check(pl, 250.0)
    assert "powerline_interference" in found
    assert scored["quality_score"] < 85.0


def test_transient_artifact_detector() -> None:
    rng = np.random.default_rng(23)
    clean, _ = generate_synthetic_pqrst_ecg(5.0, 250.0, bpm=70.0, rng=rng)
    spiked = inject_controlled_artifact(clean, 250.0, "transient_artifact", rng=rng)
    scored, found = _run_window_check(spiked, 250.0)
    assert "transient_artifact" in found
    assert scored["quality_score"] < 80.0


def test_timeline_percentages_sum_to_100() -> None:
    segs = [
        {"start_time": 0.0, "end_time": 5.0, "quality_score": 95.0, "main_finding": "None"},
        {"start_time": 2.5, "end_time": 7.5, "quality_score": 64.0, "main_finding": "Baseline wander"},
        {"start_time": 5.0, "end_time": 10.0, "quality_score": 25.0, "main_finding": "Flatline"},
    ]
    out = aggregate_timeline(10.0, segs)
    total = round(out["clean_pct"] + out["degraded_pct"] + out["unreliable_pct"], 1)
    assert abs(total - 100.0) <= 0.2
    assert len(out["timeline_blocks"]) >= 2
