from __future__ import annotations

import numpy as np
from scipy import signal


def preprocess_ecg(
    raw_signal: np.ndarray,
    sampling_rate: float,
    bandpass_low_hz: float = 0.5,
    bandpass_high_hz: float = 40.0,
    notch_freq_hz: float | None = None,
) -> np.ndarray:
    """
    Compute a separately stored filtered ECG signal copy without modifying raw_signal.

    Applies linear detrending, zero-phase Butterworth bandpass filtering,
    and an optional 50/60 Hz IIR notch filter when below Nyquist.
    """
    working = np.asarray(raw_signal, dtype=np.float64).copy()
    if len(working) < 16:
        return working

    working = signal.detrend(working, type="linear")

    nyquist = 0.5 * float(sampling_rate)
    low = max(0.05, min(float(bandpass_low_hz), 0.4 * nyquist))
    high = min(float(bandpass_high_hz), 0.9 * nyquist)

    if high > low * 1.25 and len(working) > 24:
        sos = signal.butter(4, [low, high], btype="bandpass", fs=sampling_rate, output="sos")
        working = signal.sosfiltfilt(sos, working)
    elif len(working) > 24 and low < 0.8 * nyquist:
        sos = signal.butter(4, low, btype="highpass", fs=sampling_rate, output="sos")
        working = signal.sosfiltfilt(sos, working)

    if notch_freq_hz is not None and 10.0 <= float(notch_freq_hz) < 0.92 * nyquist and len(working) > 24:
        b_notch, a_notch = signal.iirnotch(w0=float(notch_freq_hz), Q=30.0, fs=sampling_rate)
        working = signal.filtfilt(b_notch, a_notch, working)

    return working
