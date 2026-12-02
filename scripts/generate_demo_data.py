"""Generate deterministic local physiological ECG demo CSV & WFDB fixtures in data/datasets/sample_ecg/."""
from __future__ import annotations

from pathlib import Path
import sys

import numpy as np
import pandas as pd
import wfdb

REPO_ROOT = Path(__file__).resolve().parents[1]
BACKEND_DIR = REPO_ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import SAMPLE_ECG_DIR, ensure_directories  # noqa: E402
from app.services.quality_model import generate_synthetic_pqrst_ecg, inject_controlled_artifact  # noqa: E402


def generate_all_demo_files(seed: int = 42) -> list[Path]:
    ensure_directories()
    rng = np.random.default_rng(seed)
    fs = 250.0
    created: list[Path] = []

    # 1. Mixed-quality 45s ECG (clean -> baseline drift -> clean -> HF + powerline -> clipping -> transient -> clean)
    dur_mixed = 45.0
    clean_45, _ = generate_synthetic_pqrst_ecg(dur_mixed, fs, bpm=72.0, rng=rng)
    mixed = clean_45.copy()

    def _idx(t_sec: float) -> int:
        return int(round(t_sec * fs))

    # 10s-17s: Baseline wander
    s1, e1 = _idx(10.0), _idx(17.0)
    t_drift = np.arange(e1 - s1) / fs
    mixed[s1:e1] += 0.85 * np.sin(2 * np.pi * 0.22 * t_drift) + 0.35 * np.sin(2 * np.pi * 0.1 * t_drift)

    # 22.5s-28.5s: High-frequency EMG noise + 60 Hz powerline
    s2, e2 = _idx(22.5), _idx(28.5)
    t_hf = np.arange(e2 - s2) / fs
    mixed[s2:e2] += rng.normal(0.0, 0.22, size=e2 - s2) + 0.32 * np.sin(2 * np.pi * 60.0 * t_hf)

    # 31s-36s: Rail clipping + transient electrode motion spike
    s3, e3 = _idx(31.0), _idx(36.0)
    mixed[s3:e3] = np.clip(mixed[s3:e3] * 1.4, -0.52, 0.52)
    spike_center = _idx(37.5)
    mixed[spike_center - 3 : spike_center + 4] += np.array([1.1, 2.8, 3.9, 2.6, 1.0, -1.8, -0.9])

    t_45 = np.arange(len(mixed), dtype=np.float64) / fs
    mixed_path = SAMPLE_ECG_DIR / "demo_mixed_ecg.csv"
    pd.DataFrame({"time_s": np.round(t_45, 4), "ECG_II": np.round(mixed, 5)}).to_csv(mixed_path, index=False)
    created.append(mixed_path)

    # 2. Clean 30s reference ECG
    clean_30, _ = generate_synthetic_pqrst_ecg(30.0, fs, bpm=68.0, rng=rng)
    t_30 = np.arange(len(clean_30), dtype=np.float64) / fs
    clean_path = SAMPLE_ECG_DIR / "demo_clean_ecg.csv"
    pd.DataFrame({"time_s": np.round(t_30, 4), "ECG_II": np.round(clean_30, 5)}).to_csv(clean_path, index=False)
    created.append(clean_path)

    # 3. Unreliable 30s multi-failure ECG (flatline dropout + severe broadband noise + clipping)
    base_30, _ = generate_synthetic_pqrst_ecg(30.0, fs, bpm=76.0, rng=rng)
    unrel = base_30.copy()
    unrel[_idx(2.0) : _idx(9.0)] = 0.02
    unrel[_idx(11.0) : _idx(19.0)] = inject_controlled_artifact(unrel[_idx(11.0) : _idx(19.0)], fs, "high_freq_noise", snr_db=-4.0, rng=rng)
    unrel[_idx(20.0) : _idx(26.0)] = np.clip(unrel[_idx(20.0) : _idx(26.0)] * 2.2, -0.45, 0.45)
    unrel_path = SAMPLE_ECG_DIR / "demo_unreliable_ecg.csv"
    pd.DataFrame({"time_s": np.round(t_30, 4), "ECG_II": np.round(unrel, 5)}).to_csv(unrel_path, index=False)
    created.append(unrel_path)

    # 4. Headerless single-column file for testing manual sampling-rate prompt
    no_fs_path = SAMPLE_ECG_DIR / "demo_no_header_250hz.txt"
    np.savetxt(no_fs_path, np.round(mixed[:2500], 5), fmt="%.5f")
    created.append(no_fs_path)

    # 5. Local WFDB fixture (.hea + .dat)
    wfdb_sig = np.column_stack([mixed, clean_45])
    wfdb.wrsamp(
        record_name="sample_wfdb_demo",
        fs=int(fs),
        units=["mV", "mV"],
        sig_name=["MLII", "V1"],
        p_signal=wfdb_sig,
        fmt=["16", "16"],
        write_dir=str(SAMPLE_ECG_DIR),
    )
    created.append(SAMPLE_ECG_DIR / "sample_wfdb_demo.hea")

    return created


if __name__ == "__main__":
    files = generate_all_demo_files()
    for p in files:
        print(f"Generated: {p}")
