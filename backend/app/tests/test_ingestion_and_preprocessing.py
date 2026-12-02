from __future__ import annotations

from pathlib import Path

import numpy as np
import pandas as pd
import wfdb

from app.services.ingestion import downsample_waveform_arrays, parse_signal_file
from app.services.preprocessing import preprocess_ecg


def test_csv_with_time_infers_sampling_rate(tmp_path: Path) -> None:
    fs = 250.0
    t = np.arange(0, 10, 1.0 / fs)
    sig = np.sin(2 * np.pi * 1.2 * t)
    csv_path = tmp_path / "with_time.csv"
    pd.DataFrame({"time_s": t, "ECG_II": sig}).to_csv(csv_path, index=False)

    parsed = parse_signal_file(csv_path)
    assert parsed.needs_sampling_rate is False
    assert parsed.sampling_rate == 250.0
    assert parsed.selected_channel == "ECG_II"
    assert parsed.sample_count == 2500


def test_headerless_txt_requires_sampling_rate(tmp_path: Path) -> None:
    arr = np.sin(np.linspace(0, 20, 1000))
    txt_path = tmp_path / "headerless.txt"
    np.savetxt(txt_path, arr, fmt="%.5f")

    parsed = parse_signal_file(txt_path)
    assert parsed.needs_sampling_rate is True
    assert parsed.sampling_rate is None

    parsed_with_fs = parse_signal_file(txt_path, sampling_rate=200.0)
    assert parsed_with_fs.needs_sampling_rate is False
    assert parsed_with_fs.sampling_rate == 200.0
    assert parsed_with_fs.duration_seconds == 5.0


def test_wfdb_ingestion(tmp_path: Path) -> None:
    fs = 360
    t = np.arange(0, 5, 1.0 / fs)
    sig = np.column_stack([np.sin(2 * np.pi * 1.5 * t), np.cos(2 * np.pi * 1.5 * t)])
    wfdb.wrsamp(
        record_name="test_rec",
        fs=fs,
        units=["mV", "mV"],
        sig_name=["MLII", "V1"],
        p_signal=sig,
        fmt=["16", "16"],
        write_dir=str(tmp_path),
    )

    parsed = parse_signal_file(tmp_path / "test_rec.hea")
    assert parsed.file_format == "wfdb"
    assert parsed.sampling_rate == 360.0
    assert parsed.detected_channels == ["MLII", "V1"]
    assert parsed.selected_channel == "MLII"


def test_preprocessing_keeps_raw_immutable_and_attenuates_drift_and_line() -> None:
    fs = 250.0
    t = np.arange(0, 10, 1.0 / fs)
    qrs_like = np.sin(2 * np.pi * 8.0 * t)
    drift = 1.5 * np.sin(2 * np.pi * 0.15 * t)
    line60 = 0.8 * np.sin(2 * np.pi * 60.0 * t)
    raw = qrs_like + drift + line60
    raw_copy = raw.copy()

    filtered = preprocess_ecg(raw, sampling_rate=fs, bandpass_low_hz=0.5, bandpass_high_hz=40.0, notch_freq_hz=60.0)
    assert np.array_equal(raw, raw_copy)
    # Filtered copy should recover the 8 Hz component closely while rejecting 0.15 Hz & 60 Hz
    corr_clean = float(np.corrcoef(filtered[250:-250], qrs_like[250:-250])[0, 1])
    assert corr_clean > 0.95


def test_minmax_downsampling_preserves_peaks() -> None:
    n = 10000
    t = np.arange(n) / 250.0
    raw = np.zeros(n)
    raw[1234] = 4.2
    raw[5678] = -3.9
    t_ds, raw_ds, _, _, is_ds = downsample_waveform_arrays(t, raw, max_points=600)
    assert is_ds is True
    assert len(t_ds) <= 604
    assert float(np.max(raw_ds)) == 4.2
    assert float(np.min(raw_ds)) == -3.9
