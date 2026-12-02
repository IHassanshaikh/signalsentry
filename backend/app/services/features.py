from __future__ import annotations

from typing import Any

import numpy as np
from scipy import signal, stats

AMPLITUDE_FEATURES = [
    "rms",
    "std",
    "peak_to_peak",
    "kurtosis",
    "skewness",
    "flatline_ratio",
    "clipping_ratio",
    "derivative_spike_ratio",
    "max_z_amplitude",
]

FREQUENCY_FEATURES = [
    "low_freq_power_ratio",
    "qrs_band_power_ratio",
    "high_freq_power_ratio",
    "powerline_power_ratio",
    "spectral_entropy",
    "zero_crossing_rate",
]

BEAT_FEATURES = [
    "detected_beat_count",
    "estimated_bpm",
    "rr_interval_cv",
    "rr_outlier_ratio",
    "beat_template_corr",
]

ALL_FEATURE_NAMES = AMPLITUDE_FEATURES + FREQUENCY_FEATURES + BEAT_FEATURES


def detect_r_peaks_lightweight(ecg_segment: np.ndarray, sampling_rate: float) -> np.ndarray:
    """
    Adaptive bandpass + squared moving-integration QRS R-peak detector.
    Used both for beat-consistency SQI features and downstream R-peak benchmark evaluation.
    """
    n = len(ecg_segment)
    if n < max(32, int(0.8 * sampling_rate)):
        return np.array([], dtype=int)

    nyquist = 0.5 * sampling_rate
    low = min(5.0, 0.3 * nyquist)
    high = min(18.0, 0.85 * nyquist)
    centered = ecg_segment - np.median(ecg_segment)

    if high > low * 1.25 and n > 24:
        sos = signal.butter(3, [low, high], btype="bandpass", fs=sampling_rate, output="sos")
        qrs_band = signal.sosfiltfilt(sos, centered)
    else:
        qrs_band = centered

    diff_sq = np.square(np.diff(qrs_band, prepend=qrs_band[0]))
    win = max(3, int(round(0.12 * sampling_rate)))
    kernel = np.ones(win, dtype=np.float64) / win
    mwi = np.convolve(diff_sq, kernel, mode="same")

    med = float(np.median(mwi))
    mad = float(np.median(np.abs(mwi - med))) + 1e-12
    p75 = float(np.percentile(mwi, 75))
    prominence = max(3.5 * mad, 0.25 * p75, 1e-9)
    min_dist = max(1, int(round(0.28 * sampling_rate)))

    peaks, _ = signal.find_peaks(mwi, distance=min_dist, prominence=prominence)
    if len(peaks) == 0:
        return peaks

    # Refine each peak to the local extremum in raw bandpass signal within +-60ms
    search_rad = max(2, int(round(0.06 * sampling_rate)))
    refined: list[int] = []
    abs_qrs = np.abs(qrs_band)
    for pk in peaks:
        lo = max(0, pk - search_rad)
        hi = min(n, pk + search_rad + 1)
        refined.append(lo + int(np.argmax(abs_qrs[lo:hi])))

    return np.unique(np.asarray(refined, dtype=int))


def extract_segment_features(
    raw_slice: np.ndarray,
    filtered_slice: np.ndarray,
    sampling_rate: float,
    recording_bounds: tuple[float, float] | None = None,
    recording_iqr: float | None = None,
) -> dict[str, Any]:
    """
    Extract 20 documented features across Amplitude, Frequency, and Beat groups.

    Uses raw_slice for clipping/flatline/baseline-wander/powerline/HF-noise measurements
    so pre-filtering never hides physical signal defects, and uses filtered_slice for
    physiological QRS beat consistency checks.
    """
    raw = np.asarray(raw_slice, dtype=np.float64)
    filt = np.asarray(filtered_slice, dtype=np.float64)
    n = len(raw)

    # 1. Amplitude & Time-domain features (on raw signal centered by median for scale invariance)
    centered_raw = raw - np.median(raw)
    rms = float(np.sqrt(np.mean(np.square(centered_raw))))
    std = float(np.std(raw))
    ptp = float(np.ptp(raw))

    if std > 1e-9:
        kurt = float(stats.kurtosis(centered_raw, fisher=True, bias=False)) if n > 10 else 0.0
        skew = float(stats.skew(centered_raw, bias=False)) if n > 10 else 0.0
    else:
        kurt, skew = 0.0, 0.0

    # Flatline ratio across 0.25s sub-blocks
    sub_len = max(8, int(round(0.25 * sampling_rate)))
    num_sub = max(1, n // sub_len)
    ref_iqr = recording_iqr if (recording_iqr is not None and recording_iqr > 1e-6) else max(float(np.percentile(raw, 75) - np.percentile(raw, 25)), 1e-4)
    flat_tol = max(1e-5, 0.008 * ref_iqr)
    flat_blocks = 0
    for i in range(num_sub):
        block = raw[i * sub_len : (i + 1) * sub_len]
        if float(np.std(block)) < flat_tol and float(np.ptp(block)) < flat_tol * 2.5:
            flat_blocks += 1
    flatline_ratio = float(flat_blocks / num_sub)

    # Clipping ratio: consecutive samples pinned at global min/max bounds with near-zero slope
    if recording_bounds is not None:
        rec_min, rec_max = recording_bounds
    else:
        rec_min, rec_max = float(np.min(raw)), float(np.max(raw))
    rec_span = max(rec_max - rec_min, 1e-9)
    rail_margin = 0.005 * rec_span
    near_rail = (raw <= rec_min + rail_margin) | (raw >= rec_max - rail_margin)
    dx = np.abs(np.diff(raw, prepend=raw[0]))
    slope_tol = max(1e-6, 0.002 * rec_span)
    clipped_mask = near_rail & (dx <= slope_tol)
    # Require >= 4 consecutive samples (~16ms @ 250Hz) to count as saturation
    clip_run = 0
    clipped_samples = 0
    min_run = max(3, int(round(0.015 * sampling_rate)))
    for flag in clipped_mask:
        if flag:
            clip_run += 1
        else:
            if clip_run >= min_run:
                clipped_samples += clip_run
            clip_run = 0
    if clip_run >= min_run:
        clipped_samples += clip_run
    # Also detect symmetric hard-clipping inside the segment itself when bounds equal segment extrema
    seg_min, seg_max = float(np.min(raw)), float(np.max(raw))
    if seg_max - seg_min > 1e-6:
        at_seg_extrema = ((raw >= seg_max - 1e-4 * (seg_max - seg_min)) | (raw <= seg_min + 1e-4 * (seg_max - seg_min))) & (dx <= 1e-4 * (seg_max - seg_min))
        seg_clip_count = int(np.sum(at_seg_extrema))
        if seg_clip_count >= max(min_run, int(0.03 * n)):
            clipped_samples = max(clipped_samples, seg_clip_count)
    clipping_ratio = float(min(1.0, clipped_samples / max(1, n)))

    # Derivative spike & QRS-envelope amplitude ratio (transient artifact indicators)
    # Use 97th percentile as normal QRS scale so physiological R-peaks are not misflagged as spikes
    p97_dx = float(np.percentile(dx, 97)) + 1e-6
    derivative_spike_ratio = float(np.mean(dx > 2.3 * p97_dx))
    p97_amp = float(np.percentile(np.abs(centered_raw), 97)) + 1e-6
    max_z_amplitude = float(np.max(np.abs(centered_raw)) / p97_amp)

    # 2. Frequency & Spectral features (Welch PSD on raw detrended signal)
    nperseg = min(n, max(64, int(round(4.0 * sampling_rate))))
    raw_detrended = raw - np.mean(raw)
    freqs, psd = signal.welch(raw_detrended, fs=sampling_rate, nperseg=nperseg)
    total_power = float(np.trapezoid(psd, freqs)) + 1e-12
    nyquist = 0.5 * sampling_rate

    def _band_power(f_lo: float, f_hi: float) -> float:
        mask = (freqs >= f_lo) & (freqs <= f_hi)
        if np.sum(mask) < 2:
            return float(np.sum(psd[mask]) * (freqs[1] - freqs[0])) if len(freqs) > 1 and np.any(mask) else 0.0
        return float(np.trapezoid(psd[mask], freqs[mask]))

    low_power = _band_power(0.0, 0.55)
    qrs_power = _band_power(5.0, min(15.0, 0.9 * nyquist))
    ecg_band_power = _band_power(0.55, min(40.0, 0.9 * nyquist)) + 1e-12

    if nyquist > 42.0:
        hf_power = _band_power(40.0, nyquist)
    else:
        hf_power = _band_power(0.6 * nyquist, nyquist)

    low_freq_power_ratio = float(min(1.0, low_power / total_power))
    qrs_band_power_ratio = float(min(1.0, qrs_power / ecg_band_power))
    high_freq_power_ratio = float(min(1.0, hf_power / total_power))

    # Powerline interference at 50 Hz or 60 Hz (requires Nyquist > 55 / 65 Hz)
    powerline_ratio = 0.0
    for target_hz in (50.0, 60.0):
        if nyquist > target_hz + 5.0:
            line_p = _band_power(target_hz - 1.5, target_hz + 1.5)
            flank_p = _band_power(target_hz - 5.0, target_hz - 2.0) + _band_power(target_hz + 2.0, target_hz + 5.0) + 1e-12
            ratio = line_p / (0.5 * flank_p)
            if ratio > powerline_ratio:
                powerline_ratio = float(ratio)

    psd_norm = psd / (np.sum(psd) + 1e-12)
    psd_pos = psd_norm[psd_norm > 0]
    spec_entropy = float(-np.sum(psd_pos * np.log2(psd_pos)) / max(np.log2(len(psd_norm)), 1.0))

    centered_signs = np.signbit(centered_raw)
    zcr = float(np.sum(centered_signs[1:] != centered_signs[:-1]) / max(1, n - 1))

    # 3. Beat & Rhythm consistency features (non-diagnostic beat extractability)
    peaks = detect_r_peaks_lightweight(filt, sampling_rate)
    duration_sec = n / sampling_rate
    beat_count = int(len(peaks))
    if beat_count >= 2:
        rr = np.diff(peaks) / sampling_rate
        mean_rr = float(np.mean(rr))
        med_rr = float(np.median(rr))
        est_bpm = float(60.0 / max(mean_rr, 1e-6))
        rr_cv = float(np.std(rr) / max(mean_rr, 1e-6))
        outliers = (rr < 0.28) | (rr > 2.0) | (np.abs(rr - med_rr) > 0.4 * max(med_rr, 1e-6))
        rr_outlier_ratio = float(np.mean(outliers))

        # Beat template morphology correlation
        pre = int(round(0.15 * sampling_rate))
        post = int(round(0.25 * sampling_rate))
        beat_windows = [
            filt[pk - pre : pk + post]
            for pk in peaks
            if pk - pre >= 0 and pk + post <= n
        ]
        if len(beat_windows) >= 2:
            mat = np.vstack(beat_windows)
            template = np.median(mat, axis=0)
            t_std = float(np.std(template))
            corrs: list[float] = []
            for row in mat:
                r_std = float(np.std(row))
                if t_std > 1e-9 and r_std > 1e-9:
                    c = float(np.corrcoef(row, template)[0, 1])
                    if np.isfinite(c):
                        corrs.append(c)
            template_corr = float(np.median(corrs)) if corrs else 0.0
        else:
            template_corr = 0.0
    else:
        est_bpm = float(beat_count * (60.0 / max(duration_sec, 1e-6)))
        rr_cv = 1.0
        rr_outlier_ratio = 1.0
        template_corr = 0.0

    # Baseline wander relative swing metric (for clear evidence reporting)
    smooth_win = max(5, int(round(0.8 * sampling_rate)))
    if smooth_win % 2 == 0:
        smooth_win += 1
    if n > smooth_win:
        # Downsample lightly for fast rolling baseline estimate
        step = max(1, int(round(sampling_rate / 25.0)))
        sub_raw = raw[::step]
        sub_win = max(5, int(round(0.8 * (sampling_rate / step))))
        baseline_est = signal.medfilt(sub_raw, kernel_size=sub_win if sub_win % 2 == 1 else sub_win + 1)
        baseline_swing = float(np.ptp(baseline_est))
    else:
        baseline_swing = 0.0
    filt_iqr_amp = max(float(np.percentile(filt, 98) - np.percentile(filt, 2)), 1e-6)
    baseline_swing_ratio = float(baseline_swing / filt_iqr_amp)

    return {
        "rms": round(rms, 6),
        "std": round(std, 6),
        "peak_to_peak": round(ptp, 6),
        "kurtosis": round(kurt, 4),
        "skewness": round(skew, 4),
        "flatline_ratio": round(flatline_ratio, 4),
        "clipping_ratio": round(clipping_ratio, 4),
        "derivative_spike_ratio": round(derivative_spike_ratio, 5),
        "max_z_amplitude": round(max_z_amplitude, 3),
        "low_freq_power_ratio": round(low_freq_power_ratio, 4),
        "qrs_band_power_ratio": round(qrs_band_power_ratio, 4),
        "high_freq_power_ratio": round(high_freq_power_ratio, 4),
        "powerline_power_ratio": round(powerline_ratio, 3),
        "spectral_entropy": round(spec_entropy, 4),
        "zero_crossing_rate": round(zcr, 4),
        "detected_beat_count": beat_count,
        "estimated_bpm": round(est_bpm, 1),
        "rr_interval_cv": round(rr_cv, 4),
        "rr_outlier_ratio": round(rr_outlier_ratio, 4),
        "beat_template_corr": round(template_corr, 4),
        "baseline_swing_ratio": round(baseline_swing_ratio, 4),
    }


def features_dict_to_vector(features: dict[str, Any], include_groups: set[str] | None = None) -> np.ndarray:
    """Convert feature dict to fixed-order float vector, supporting feature ablation."""
    if include_groups is None:
        names = ALL_FEATURE_NAMES
    else:
        names = []
        if "amplitude" in include_groups:
            names.extend(AMPLITUDE_FEATURES)
        if "frequency" in include_groups:
            names.extend(FREQUENCY_FEATURES)
        if "beat" in include_groups:
            names.extend(BEAT_FEATURES)
    return np.asarray([float(features.get(name, 0.0)) for name in names], dtype=np.float64)
