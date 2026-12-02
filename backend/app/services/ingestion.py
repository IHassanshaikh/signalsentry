from __future__ import annotations

import csv
from dataclasses import dataclass, field
from pathlib import Path
import re
import zipfile

import numpy as np
import pandas as pd
import wfdb

TIME_NAME_PATTERN = re.compile(r"^(t|time|timestamp|elapsed|sec|seconds|ms|sample|idx|index)(?:_(?:s|sec|ms|us))?$", re.I)
MS_NAME_PATTERN = re.compile(r"(?:_ms$|\bms\b|millisecond)", re.I)
LEAD_PRIORITY_PATTERN = re.compile(r"(ecg|mlii|lead|v[1-6]|ch\d+|signal|val|mv)", re.I)


@dataclass
class ParsedSignal:
    values: np.ndarray
    sampling_rate: float | None
    needs_sampling_rate: bool
    detected_channels: list[str]
    selected_channel: str
    sample_count: int
    duration_seconds: float | None
    file_format: str
    validation_notes: list[str] = field(default_factory=list)
    times: np.ndarray | None = None


def _sanitize_array(arr: np.ndarray, notes: list[str], label: str = "signal") -> np.ndarray:
    arr = np.asarray(arr, dtype=np.float64)
    bad_mask = ~np.isfinite(arr)
    bad_count = int(np.sum(bad_mask))
    if bad_count > 0:
        if bad_count == len(arr):
            raise ValueError(f"All {len(arr)} samples in {label} are non-finite (NaN/Inf).")
        good_idx = np.flatnonzero(~bad_mask)
        bad_idx = np.flatnonzero(bad_mask)
        arr[bad_idx] = np.interp(bad_idx, good_idx, arr[good_idx])
        notes.append(f"Linearly interpolated {bad_count} non-finite sample(s) in {label}.")
    return arr


def _infer_fs_from_time(time_values: np.ndarray, col_name: str, notes: list[str]) -> float | None:
    if len(time_values) < 4:
        return None
    diffs = np.diff(time_values)
    diffs = diffs[np.isfinite(diffs)]
    if len(diffs) < 3:
        return None
    median_dt = float(np.median(diffs))
    if median_dt <= 0:
        return None
    # Verify monotonicity / reasonable regularity
    iqr_dt = float(np.percentile(diffs, 75) - np.percentile(diffs, 25))
    if iqr_dt > 0.25 * median_dt:
        notes.append("Time column spacing is irregular; please verify sampling frequency.")
        return None

    in_ms = bool(MS_NAME_PATTERN.search(col_name)) or (0.4 <= median_dt <= 50.0)
    if in_ms and not re.search(r"^(sec|seconds)$", col_name, re.I):
        fs = 1000.0 / median_dt
        unit_label = "ms"
    else:
        fs = 1.0 / median_dt
        unit_label = "s"

    if 10.0 <= fs <= 10000.0:
        rounded = round(fs, 2)
        if abs(rounded - round(rounded)) < 0.05:
            rounded = float(round(rounded))
        notes.append(f"Inferred sampling rate {rounded:g} Hz from '{col_name}' ({unit_label}).")
        return rounded
    return None


def _sniff_delimiter(sample_text: str) -> str:
    try:
        dialect = csv.Sniffer().sniff(sample_text, delimiters=",\t; ")
        return dialect.delimiter
    except csv.Error:
        for delim in (",", "\t", ";"):
            if delim in sample_text:
                return delim
        return r"\s+"


def _parse_delimited_file(
    path: Path,
    sampling_rate: float | None,
    channel_name: str | None,
) -> ParsedSignal:
    notes: list[str] = []
    with path.open("r", encoding="utf-8-sig", errors="replace") as f:
        head_lines = [f.readline() for _ in range(10)]
    sample_text = "".join(line for line in head_lines if line.strip() and not line.lstrip().startswith("#"))
    if not sample_text.strip():
        raise ValueError("Uploaded file appears empty or contains only comments.")

    delimiter = _sniff_delimiter(sample_text)
    first_tokens = re.split(delimiter if delimiter != r"\s+" else r"\s+", sample_text.splitlines()[0].strip())

    def _is_number(tok: str) -> bool:
        try:
            float(tok)
            return True
        except ValueError:
            return False

    has_header = any(tok and not _is_number(tok) for tok in first_tokens)
    read_kwargs = {
        "comment": "#",
        "header": 0 if has_header else None,
        "engine": "python" if delimiter == r"\s+" else "c",
    }
    if delimiter == r"\s+":
        read_kwargs["sep"] = r"\s+"
    else:
        read_kwargs["sep"] = delimiter

    df = pd.read_csv(path, **read_kwargs)
    if df.empty:
        raise ValueError("No rows parsed from signal file.")

    # Coerce columns to numeric and retain columns with >= 50% valid numbers
    numeric_cols: list[str] = []
    for col in list(df.columns):
        col_str = str(col).strip()
        series = pd.to_numeric(df[col], errors="coerce")
        if series.notna().mean() >= 0.5:
            df[col_str] = series
            if col_str != col:
                df = df.drop(columns=[col])
            numeric_cols.append(col_str)

    if not numeric_cols:
        raise ValueError("No numeric ECG signal columns detected in file.")

    if not has_header:
        renamed = {col: f"ch_{idx + 1}" for idx, col in enumerate(numeric_cols)}
        df = df.rename(columns=renamed)
        numeric_cols = list(renamed.values())

    time_col: str | None = None
    signal_cols: list[str] = []
    for col in numeric_cols:
        if TIME_NAME_PATTERN.match(col):
            time_col = col
        else:
            signal_cols.append(col)

    # Heuristic for headerless 2-column files: [time, signal]
    if time_col is None and not has_header and len(numeric_cols) >= 2:
        c0 = df[numeric_cols[0]].to_numpy(dtype=np.float64)
        diffs = np.diff(c0[np.isfinite(c0)])
        if len(diffs) > 5 and np.all(diffs > 0) and (np.std(diffs) / max(np.mean(diffs), 1e-12) < 0.05):
            inferred_test = _infer_fs_from_time(c0, "time", [])
            if inferred_test is not None:
                time_col = numeric_cols[0]
                signal_cols = numeric_cols[1:]
                notes.append("Detected column 1 as uniform time axis.")

    if not signal_cols:
        signal_cols = [numeric_cols[-1]]
        time_col = None if len(numeric_cols) == 1 else numeric_cols[0]

    selected_channel = channel_name if channel_name in signal_cols else None
    if selected_channel is None:
        prioritized = [c for c in signal_cols if LEAD_PRIORITY_PATTERN.search(c)]
        selected_channel = prioritized[0] if prioritized else signal_cols[0]

    inferred_fs: float | None = None
    if time_col is not None:
        t_arr = _sanitize_array(df[time_col].to_numpy(dtype=np.float64), notes, label="time")
        inferred_fs = _infer_fs_from_time(t_arr, time_col, notes)

    effective_fs = sampling_rate if sampling_rate is not None else inferred_fs
    needs_fs = effective_fs is None

    values = _sanitize_array(df[selected_channel].to_numpy(dtype=np.float64), notes, label=selected_channel)
    if len(values) < 50:
        raise ValueError(f"Signal is too short ({len(values)} samples). At least 50 samples are required.")

    duration = float(len(values) / effective_fs) if effective_fs else None
    times = np.arange(len(values), dtype=np.float64) / effective_fs if effective_fs else np.arange(len(values), dtype=np.float64)

    return ParsedSignal(
        values=values,
        sampling_rate=effective_fs,
        needs_sampling_rate=needs_fs,
        detected_channels=signal_cols,
        selected_channel=selected_channel,
        sample_count=int(len(values)),
        duration_seconds=duration,
        file_format=path.suffix.lstrip(".").lower() or "csv",
        validation_notes=notes,
        times=times,
    )


def _parse_wfdb_file(
    path: Path,
    sampling_rate: float | None,
    channel_name: str | None,
) -> ParsedSignal:
    notes: list[str] = []
    work_path = path

    if path.suffix.lower() == ".zip":
        extract_dir = path.parent / f"{path.stem}_wfdb"
        extract_dir.mkdir(parents=True, exist_ok=True)
        with zipfile.ZipFile(path, "r") as zf:
            zf.extractall(extract_dir)
        hea_files = list(extract_dir.rglob("*.hea"))
        if not hea_files:
            raise ValueError("ZIP archive does not contain a WFDB .hea header file.")
        work_path = hea_files[0]

    record_stem = work_path.with_suffix("")
    record = wfdb.rdrecord(str(record_stem))
    if record.p_signal is None or record.p_signal.size == 0:
        raise ValueError("WFDB record contains no physical signal samples.")

    channels = list(record.sig_name or [f"ch_{i + 1}" for i in range(record.p_signal.shape[1])])
    selected = channel_name if channel_name in channels else channels[0]
    ch_idx = channels.index(selected)

    raw_vals = _sanitize_array(record.p_signal[:, ch_idx], notes, label=selected)
    inferred_fs = float(record.fs)
    effective_fs = sampling_rate if sampling_rate is not None else inferred_fs
    duration = float(len(raw_vals) / effective_fs)
    times = np.arange(len(raw_vals), dtype=np.float64) / effective_fs

    return ParsedSignal(
        values=raw_vals,
        sampling_rate=effective_fs,
        needs_sampling_rate=False,
        detected_channels=channels,
        selected_channel=selected,
        sample_count=int(len(raw_vals)),
        duration_seconds=duration,
        file_format="wfdb",
        validation_notes=notes,
        times=times,
    )


def parse_signal_file(
    file_path: str | Path,
    sampling_rate: float | None = None,
    channel_name: str | None = None,
) -> ParsedSignal:
    """Parse a CSV, TXT, or WFDB ECG recording from disk without modifying raw values."""
    path = Path(file_path)
    if not path.exists():
        raise FileNotFoundError(f"Signal file not found: {path}")

    suffix = path.suffix.lower()
    if suffix in (".hea", ".dat", ".zip"):
        return _parse_wfdb_file(path, sampling_rate=sampling_rate, channel_name=channel_name)
    return _parse_delimited_file(path, sampling_rate=sampling_rate, channel_name=channel_name)


def downsample_waveform_arrays(
    times: np.ndarray,
    raw: np.ndarray,
    filtered: np.ndarray | None = None,
    reference: np.ndarray | None = None,
    max_points: int = 2400,
) -> tuple[np.ndarray, np.ndarray, np.ndarray | None, np.ndarray | None, bool]:
    """
    Envelope-preserving min-max bucket downsampling.

    Preserves QRS R-peaks and transient spikes across long recordings by keeping
    per-bucket extrema indices from both raw and filtered arrays.
    """
    n = len(raw)
    if n <= max_points or max_points < 20:
        return times, raw, filtered, reference, False

    extrema_per_bucket = 4 if filtered is not None else 2
    num_buckets = max(10, max_points // extrema_per_bucket)
    edges = np.linspace(0, n, num_buckets + 1, dtype=int)

    selected_indices: list[int] = []
    for b in range(num_buckets):
        start, end = int(edges[b]), int(edges[b + 1])
        if end <= start:
            continue
        raw_slice = raw[start:end]
        idx_set = {start + int(np.argmin(raw_slice)), start + int(np.argmax(raw_slice))}
        if filtered is not None:
            filt_slice = filtered[start:end]
            idx_set.add(start + int(np.argmin(filt_slice)))
            idx_set.add(start + int(np.argmax(filt_slice)))
        selected_indices.extend(sorted(idx_set))

    if not selected_indices or selected_indices[0] != 0:
        selected_indices.insert(0, 0)
    if selected_indices[-1] != n - 1:
        selected_indices.append(n - 1)

    idx_arr = np.unique(np.asarray(selected_indices, dtype=int))
    return (
        times[idx_arr],
        raw[idx_arr],
        filtered[idx_arr] if filtered is not None else None,
        reference[idx_arr] if reference is not None else None,
        True,
    )
