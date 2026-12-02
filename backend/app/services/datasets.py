from __future__ import annotations

from pathlib import Path
from typing import Any

import numpy as np
import wfdb

from app.core.config import CUSTOM_DATASETS_DIR, MITDB_DIR, NSTDB_DIR, SAMPLE_ECG_DIR
from app.services.ingestion import downsample_waveform_arrays, parse_signal_file

CURATED_MITDB_RECORDS = ["100", "101", "103", "105", "112", "115", "118", "119", "200", "205"]
CURATED_NSTDB_RECORDS = ["bw", "em", "ma"]


def _list_wfdb_stems(folder: Path) -> list[str]:
    if not folder.exists():
        return []
    return sorted(
        {
            p.stem
            for p in folder.glob("*.hea")
            if (folder / f"{p.stem}.dat").exists() and (folder / f"{p.stem}.dat").stat().st_size > 0
        }
    )


def list_datasets() -> list[dict[str, Any]]:
    """Return status, attribution, and record listings for bundled and PhysioNet datasets."""
    sample_records: list[dict[str, Any]] = []
    if SAMPLE_ECG_DIR.exists():
        for p in sorted(SAMPLE_ECG_DIR.iterdir()):
            if p.suffix.lower() in (".csv", ".txt", ".hea"):
                sample_records.append(
                    {
                        "record_id": p.stem,
                        "filename": p.name,
                        "file_path": str(p),
                        "format": "wfdb" if p.suffix.lower() == ".hea" else p.suffix.lstrip(".").lower(),
                    }
                )

    mitdb_stems = _list_wfdb_stems(MITDB_DIR)
    nstdb_stems = _list_wfdb_stems(NSTDB_DIR)

    custom_records: list[dict[str, Any]] = []
    if CUSTOM_DATASETS_DIR.exists():
        seen_stems: set[str] = set()
        for p in sorted(CUSTOM_DATASETS_DIR.iterdir()):
            if p.suffix.lower() in (".csv", ".txt", ".hea"):
                if p.suffix.lower() == ".hea" and p.stem in seen_stems:
                    continue
                seen_stems.add(p.stem)
                custom_records.append(
                    {
                        "record_id": p.stem,
                        "filename": p.name,
                        "file_path": str(p),
                        "format": "wfdb" if p.suffix.lower() == ".hea" else p.suffix.lstrip(".").lower(),
                    }
                )

    return [
        {
            "key": "sample_ecg",
            "name": "Built-in Calibrated Sample Recordings",
            "description": "Curated local ECG recordings (clean reference, multi-artifact degraded, unreliable dropout, and WFDB fixture) for immediate offline evaluation.",
            "status": "ready" if sample_records else "not_downloaded",
            "local_dir": str(SAMPLE_ECG_DIR),
            "license": "MIT (SignalSentry Benchmark Fixtures)",
            "attribution": "SignalSentry Local Synthetic Physiological ECG Generator v1.0",
            "records": sample_records,
            "available_remote_records": [],
        },
        {
            "key": "mitdb",
            "name": "MIT-BIH Arrhythmia Database",
            "description": "Standard 360 Hz two-channel ambulatory ECG recordings with reference beat annotations from PhysioNet.",
            "status": "ready" if mitdb_stems else "not_downloaded",
            "local_dir": str(MITDB_DIR),
            "license": "Open Data Commons Attribution License v1.0 (ODC-BY)",
            "attribution": "Moody GB, Mark RG. The impact of the MIT-BIH Arrhythmia Database. IEEE Eng in Med and Biol 20(3):45-50 (2001). PhysioNet.",
            "records": [
                {
                    "record_id": stem,
                    "filename": f"{stem}.hea",
                    "file_path": str(MITDB_DIR / f"{stem}.hea"),
                    "format": "wfdb",
                }
                for stem in mitdb_stems
            ],
            "available_remote_records": CURATED_MITDB_RECORDS,
        },
        {
            "key": "nstdb",
            "name": "MIT-BIH Noise Stress Test Database",
            "description": "Authentic physiological baseline wander (bw), electrode motion (em), and muscle artifact (ma) noise recordings at 360 Hz.",
            "status": "ready" if nstdb_stems else "not_downloaded",
            "local_dir": str(NSTDB_DIR),
            "license": "Open Data Commons Attribution License v1.0 (ODC-BY)",
            "attribution": "Moody GB, Muldrow WE, Mark RG. A noise stress test for arrhythmia detectors. Computers in Cardiology 11:381-384 (1984). PhysioNet.",
            "records": [
                {
                    "record_id": stem,
                    "filename": f"{stem}.hea",
                    "file_path": str(NSTDB_DIR / f"{stem}.hea"),
                    "format": "wfdb",
                }
                for stem in nstdb_stems
            ],
            "available_remote_records": CURATED_NSTDB_RECORDS,
        },
        {
            "key": "custom",
            "name": "Local Imported Records",
            "description": "User-imported CSV, TXT, or WFDB recordings saved in the local research dataset directory.",
            "status": "ready" if custom_records else "empty",
            "local_dir": str(CUSTOM_DATASETS_DIR),
            "license": "User-provided local files",
            "attribution": "Local workspace repository",
            "records": custom_records,
            "available_remote_records": [],
        },
    ]


def download_physionet_subset(dataset_key: str, records: list[str] | None = None) -> dict[str, Any]:
    """Download curated MIT-BIH or NSTDB records locally using wfdb."""
    if dataset_key == "mitdb":
        target_dir = MITDB_DIR
        rec_list = records or CURATED_MITDB_RECORDS[:6]
    elif dataset_key == "nstdb":
        target_dir = NSTDB_DIR
        rec_list = records or CURATED_NSTDB_RECORDS
    else:
        raise ValueError(f"Dataset '{dataset_key}' does not support remote PhysioNet download.")

    target_dir.mkdir(parents=True, exist_ok=True)
    wfdb.dl_database(dataset_key, dl_dir=str(target_dir), records=rec_list)
    downloaded = _list_wfdb_stems(target_dir)
    return {
        "dataset_key": dataset_key,
        "downloaded_records": downloaded,
        "local_dir": str(target_dir),
    }


def resolve_dataset_record_path(dataset_key: str, record_id: str) -> Path:
    folder_map = {
        "sample_ecg": SAMPLE_ECG_DIR,
        "mitdb": MITDB_DIR,
        "nstdb": NSTDB_DIR,
        "custom": CUSTOM_DATASETS_DIR,
    }
    folder = folder_map.get(dataset_key)
    if folder is None or not folder.exists():
        raise FileNotFoundError(f"Dataset '{dataset_key}' directory not found.")

    for ext in (".hea", ".csv", ".txt"):
        candidate = folder / f"{record_id}{ext}"
        if candidate.exists():
            return candidate
    raise FileNotFoundError(f"Record '{record_id}' not found in dataset '{dataset_key}'.")


def preview_dataset_record(dataset_key: str, record_id: str, max_points: int = 2000) -> dict[str, Any]:
    path = resolve_dataset_record_path(dataset_key, record_id)
    parsed = parse_signal_file(path, sampling_rate=250.0 if path.suffix.lower() in (".csv", ".txt") else None)
    fs = float(parsed.sampling_rate or 250.0)
    # Preview first 30 seconds if long recording
    max_preview_samples = min(len(parsed.values), int(round(30.0 * fs)))
    times = np.arange(max_preview_samples, dtype=np.float64) / fs
    vals = parsed.values[:max_preview_samples]
    t_ds, v_ds, _, _, downsampled = downsample_waveform_arrays(times, vals, max_points=max_points)

    return {
        "dataset_key": dataset_key,
        "record_id": record_id,
        "file_path": str(path),
        "filename": path.name,
        "sampling_rate": fs,
        "channel_name": parsed.selected_channel,
        "detected_channels": parsed.detected_channels,
        "sample_count": parsed.sample_count,
        "duration_seconds": round(parsed.sample_count / fs, 2),
        "downsampled": downsampled,
        "times": [round(float(x), 4) for x in t_ds],
        "values": [round(float(y), 5) for y in v_ds],
    }
