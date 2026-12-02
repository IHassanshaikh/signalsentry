from __future__ import annotations

from dataclasses import dataclass
from typing import Any


ARTIFACT_LABELS: dict[str, str] = {
    "baseline_wander": "Baseline wander",
    "high_freq_noise": "High-frequency noise",
    "powerline_interference": "Powerline interference",
    "clipping": "Clipping",
    "flatline": "Flatline",
    "transient_artifact": "Transient artifacts",
}


@dataclass
class DetectorFinding:
    artifact_type: str
    severity: str  # Low | Moderate | High
    penalty: float
    summary: str
    evidence: dict[str, Any]


def _severity_from_ratio(val: float, mod_thresh: float, high_thresh: float) -> str:
    if val >= high_thresh:
        return "High"
    if val >= mod_thresh:
        return "Moderate"
    return "Low"


def evaluate_segment_rules(
    features: dict[str, Any],
    sampling_rate: float,
    window_seconds: float,
) -> tuple[list[DetectorFinding], dict[str, float]]:
    """
    Evaluate all 6 documented artifact detectors plus beat-extraction stability.

    Returns:
      - list of detected artifact findings with algorithmic evidence
      - penalty breakdown dictionary summing into the rule-based quality score
    """
    findings: list[DetectorFinding] = []
    penalties: dict[str, float] = {
        "flatline": 0.0,
        "clipping": 0.0,
        "baseline_wander": 0.0,
        "high_freq_noise": 0.0,
        "powerline_interference": 0.0,
        "transient_artifact": 0.0,
        "beat_instability": 0.0,
    }

    flat_ratio = float(features.get("flatline_ratio", 0.0))
    clip_ratio = float(features.get("clipping_ratio", 0.0))
    lf_ratio = float(features.get("low_freq_power_ratio", 0.0))
    swing_ratio = float(features.get("baseline_swing_ratio", 0.0))
    hf_ratio = float(features.get("high_freq_power_ratio", 0.0))
    qrs_ratio = float(features.get("qrs_band_power_ratio", 0.0))
    pl_ratio = float(features.get("powerline_power_ratio", 0.0))
    spike_ratio = float(features.get("derivative_spike_ratio", 0.0))
    max_z = float(features.get("max_z_amplitude", 0.0))
    zcr = float(features.get("zero_crossing_rate", 0.0))
    beat_count = int(features.get("detected_beat_count", 0))
    rr_cv = float(features.get("rr_interval_cv", 1.0))
    rr_outlier = float(features.get("rr_outlier_ratio", 1.0))
    template_corr = float(features.get("beat_template_corr", 0.0))

    # 1. Flatline detector (up to 65 pts)
    if flat_ratio >= 0.10:
        sev = _severity_from_ratio(flat_ratio, 0.25, 0.55)
        pen = min(65.0, 22.0 + 55.0 * flat_ratio)
        penalties["flatline"] = round(pen, 2)
        findings.append(
            DetectorFinding(
                artifact_type="flatline",
                severity=sev,
                penalty=round(pen, 2),
                summary=f"Rolling sub-window variance dropped below floor across {flat_ratio * 100:.0f}% of segment",
                evidence={
                    "metric": "flatline_ratio",
                    "measured_value": round(flat_ratio, 4),
                    "threshold": 0.10,
                    "unit": "fraction_of_window",
                    "explanation": "Rolling 0.25s amplitude variation fell near zero, indicating sensor disconnect or lead-off.",
                },
            )
        )

    # 2. Clipping / saturation detector (up to 50 pts)
    if clip_ratio >= 0.015:
        sev = _severity_from_ratio(clip_ratio, 0.04, 0.15)
        pen = min(50.0, 18.0 + 180.0 * clip_ratio)
        penalties["clipping"] = round(pen, 2)
        findings.append(
            DetectorFinding(
                artifact_type="clipping",
                severity=sev,
                penalty=round(pen, 2),
                summary=f"{clip_ratio * 100:.1f}% of samples pinned at min/max amplitude rails",
                evidence={
                    "metric": "clipping_ratio",
                    "measured_value": round(clip_ratio, 4),
                    "threshold": 0.015,
                    "unit": "fraction_of_samples",
                    "explanation": "Consecutive samples held near recording extrema with near-zero slope (ADC saturation).",
                },
            )
        )

    # 3. Baseline wander detector (up to 30 pts)
    # Skip if segment is almost completely flatlined
    if flat_ratio < 0.85 and (lf_ratio >= 0.28 or swing_ratio >= 0.45):
        score_driver = max(lf_ratio / 0.28, swing_ratio / 0.45)
        sev = _severity_from_ratio(score_driver, 1.35, 2.0)
        pen = min(30.0, 10.0 + 14.0 * max(0.0, score_driver - 0.85))
        penalties["baseline_wander"] = round(pen, 2)
        findings.append(
            DetectorFinding(
                artifact_type="baseline_wander",
                severity=sev,
                penalty=round(pen, 2),
                summary=f"Low-frequency (<0.55 Hz) drift power ratio {lf_ratio:.2f} / swing {swing_ratio:.2f}x",
                evidence={
                    "metric": "baseline_swing_ratio",
                    "measured_value": round(swing_ratio, 3),
                    "threshold": 0.45,
                    "low_freq_power_ratio": round(lf_ratio, 4),
                    "unit": "qrs_amplitude_multiple",
                    "explanation": "Sub-0.55 Hz spectral energy or median baseline excursion exceeds nominal ECG drift tolerance.",
                },
            )
        )

    # 4. High-frequency noise detector (up to 35 pts)
    if flat_ratio < 0.85 and (hf_ratio >= 0.16 or (zcr >= 0.22 and qrs_ratio < 0.35)):
        driver = max(hf_ratio / 0.16, zcr / 0.22)
        sev = _severity_from_ratio(driver, 1.4, 2.2)
        pen = min(35.0, 12.0 + 16.0 * max(0.0, driver - 0.85))
        penalties["high_freq_noise"] = round(pen, 2)
        findings.append(
            DetectorFinding(
                artifact_type="high_freq_noise",
                severity=sev,
                penalty=round(pen, 2),
                summary=f"High-frequency spectral energy ratio {hf_ratio:.2f} (ZCR {zcr:.2f})",
                evidence={
                    "metric": "high_freq_power_ratio",
                    "measured_value": round(hf_ratio, 4),
                    "threshold": 0.16,
                    "zero_crossing_rate": round(zcr, 4),
                    "qrs_band_power_ratio": round(qrs_ratio, 4),
                    "unit": "spectral_ratio",
                    "explanation": "Elevated power above 40 Hz and rapid polarity fluctuations indicate broadband EMG or thermal noise.",
                },
            )
        )

    # 5. Powerline interference detector (up to 25 pts, valid when fs >= 110 Hz)
    if sampling_rate >= 110.0 and flat_ratio < 0.85 and pl_ratio >= 3.2:
        sev = _severity_from_ratio(pl_ratio, 6.0, 14.0)
        pen = min(25.0, 8.0 + 1.4 * min(pl_ratio - 2.5, 12.0))
        penalties["powerline_interference"] = round(pen, 2)
        findings.append(
            DetectorFinding(
                artifact_type="powerline_interference",
                severity=sev,
                penalty=round(pen, 2),
                summary=f"Narrowband 50/60 Hz peak {pl_ratio:.1f}x above flanking spectrum",
                evidence={
                    "metric": "powerline_power_ratio",
                    "measured_value": round(pl_ratio, 3),
                    "threshold": 3.2,
                    "unit": "line_to_flank_ratio",
                    "explanation": "Sharp spectral spike detected at 50 Hz or 60 Hz relative to neighboring frequency bands.",
                },
            )
        )

    # 6. Transient artifact detector (up to 40 pts)
    if flat_ratio < 0.85 and clip_ratio < 0.1 and (max_z >= 2.0 or spike_ratio >= 0.002):
        driver = max(max_z / 2.0, spike_ratio / 0.002)
        sev = _severity_from_ratio(driver, 1.3, 1.8)
        pen = min(40.0, 16.0 + 18.0 * max(0.0, driver - 0.85))
        penalties["transient_artifact"] = round(pen, 2)
        findings.append(
            DetectorFinding(
                artifact_type="transient_artifact",
                severity=sev,
                penalty=round(pen, 2),
                summary=f"Abrupt impulse excursion ({max_z:.2f}x P97 amplitude, {spike_ratio * 100:.2f}% slope spikes)",
                evidence={
                    "metric": "max_z_amplitude",
                    "measured_value": round(max_z, 3),
                    "threshold": 2.0,
                    "derivative_spike_ratio": round(spike_ratio, 5),
                    "unit": "p97_envelope_multiple",
                    "explanation": "Sudden high-derivative amplitude jump exceeding typical QRS morphology envelope.",
                },
            )
        )

    # 7. Beat extraction stability penalty (non-diagnostic signal extractability check, up to 25 pts)
    if flat_ratio < 0.5:
        expected_min_beats = max(2, int(round(0.45 * window_seconds)))
        beat_pen = 0.0
        if beat_count < expected_min_beats:
            beat_pen += 14.0
        if rr_outlier >= 0.45:
            beat_pen += 8.0
        if template_corr < 0.45 and beat_count >= 2:
            beat_pen += min(12.0, 20.0 * (0.45 - max(0.0, template_corr)))
        if rr_cv > 0.45 and beat_count >= 3:
            beat_pen += 6.0
        penalties["beat_instability"] = round(min(25.0, beat_pen), 2)

    return findings, penalties
