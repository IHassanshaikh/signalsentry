from __future__ import annotations

from dataclasses import dataclass
from typing import Any

import numpy as np


@dataclass
class SegmentWindow:
    segment_index: int
    start_sample: int
    end_sample: int
    start_time: float
    end_time: float
    raw_slice: np.ndarray
    filtered_slice: np.ndarray


def create_segments(
    raw_signal: np.ndarray,
    filtered_signal: np.ndarray,
    sampling_rate: float,
    window_seconds: float = 5.0,
    overlap_pct: float = 50.0,
) -> list[SegmentWindow]:
    """Slice raw and filtered arrays into sliding windows with trailing coverage."""
    n = len(raw_signal)
    win_samples = max(int(round(window_seconds * sampling_rate)), 32)
    step_ratio = max(0.1, min(1.0, 1.0 - (overlap_pct / 100.0)))
    step_samples = max(int(round(win_samples * step_ratio)), 16)

    if n <= win_samples:
        return [
            SegmentWindow(
                segment_index=0,
                start_sample=0,
                end_sample=n,
                start_time=0.0,
                end_time=round(n / sampling_rate, 3),
                raw_slice=raw_signal,
                filtered_slice=filtered_signal,
            )
        ]

    windows: list[SegmentWindow] = []
    start = 0
    idx = 0
    while start + win_samples <= n:
        end = start + win_samples
        windows.append(
            SegmentWindow(
                segment_index=idx,
                start_sample=start,
                end_sample=end,
                start_time=round(start / sampling_rate, 3),
                end_time=round(end / sampling_rate, 3),
                raw_slice=raw_signal[start:end],
                filtered_slice=filtered_signal[start:end],
            )
        )
        idx += 1
        start += step_samples

    # Cover trailing signal >= 2.0s (or >= 40% of window) so end artifacts are never dropped
    last_end = windows[-1].end_sample if windows else 0
    min_tail = max(int(round(2.0 * sampling_rate)), int(0.4 * win_samples))
    if n - last_end >= min_tail:
        tail_start = max(0, n - win_samples)
        if tail_start > (windows[-1].start_sample if windows else -1):
            windows.append(
                SegmentWindow(
                    segment_index=idx,
                    start_sample=tail_start,
                    end_sample=n,
                    start_time=round(tail_start / sampling_rate, 3),
                    end_time=round(n / sampling_rate, 3),
                    raw_slice=raw_signal[tail_start:n],
                    filtered_slice=filtered_signal[tail_start:n],
                )
            )

    return windows


def aggregate_timeline(
    duration_seconds: float,
    segments_data: list[dict[str, Any]],
    clean_threshold: float = 80.0,
    degraded_threshold: float = 50.0,
    bin_seconds: float = 0.5,
) -> dict[str, Any]:
    """
    Project overlapping window scores onto non-overlapping time bins so
    Clean / Degraded / Unreliable percentages always sum to 100.0%.
    """
    if duration_seconds <= 0 or not segments_data:
        return {
            "clean_pct": 0.0,
            "degraded_pct": 0.0,
            "unreliable_pct": 100.0,
            "timeline_blocks": [],
            "overall_score": 0.0,
            "overall_status": "Unreliable",
        }

    num_bins = max(1, int(np.ceil(duration_seconds / bin_seconds)))
    bin_scores: list[list[float]] = [[] for _ in range(num_bins)]
    bin_findings: list[list[str]] = [[] for _ in range(num_bins)]

    for seg in segments_data:
        b_start = max(0, int(np.floor(seg["start_time"] / bin_seconds)))
        b_end = min(num_bins, int(np.ceil(seg["end_time"] / bin_seconds)))
        score = float(seg["quality_score"])
        finding = str(seg.get("main_finding", "None"))
        for b in range(b_start, b_end):
            bin_scores[b].append(score)
            if finding and finding != "None":
                bin_findings[b].append(finding)

    # Conservative aggregation across overlapping windows: 0.65 * min + 0.35 * mean
    resolved_scores: list[float] = []
    resolved_statuses: list[str] = []
    resolved_labels: list[str] = []

    for b in range(num_bins):
        if bin_scores[b]:
            min_s = min(bin_scores[b])
            mean_s = float(np.mean(bin_scores[b]))
            b_score = 0.65 * min_s + 0.35 * mean_s
        else:
            b_score = float(np.mean([s["quality_score"] for s in segments_data]))
        resolved_scores.append(b_score)

        if b_score >= clean_threshold:
            status = "Clean"
            label = "CLEAN"
        elif b_score >= degraded_threshold:
            status = "Degraded"
            label = bin_findings[b][0].upper() if bin_findings[b] else "DEGRADED"
        else:
            status = "Unreliable"
            label = bin_findings[b][0].upper() if bin_findings[b] else "UNRELIABLE"
        resolved_statuses.append(status)
        resolved_labels.append(label)

    clean_bins = sum(1 for s in resolved_statuses if s == "Clean")
    degraded_bins = sum(1 for s in resolved_statuses if s == "Degraded")
    unreliable_bins = num_bins - clean_bins - degraded_bins

    clean_pct = round((clean_bins / num_bins) * 100.0, 1)
    degraded_pct = round((degraded_bins / num_bins) * 100.0, 1)
    unreliable_pct = round(max(0.0, 100.0 - clean_pct - degraded_pct), 1)

    overall_score = round(float(np.mean(resolved_scores)), 1)
    if unreliable_pct >= 50.0:
        overall_score = min(overall_score, degraded_threshold - 1.0)
    if overall_score >= clean_threshold:
        overall_status = "Clean"
    elif overall_score >= degraded_threshold:
        overall_status = "Degraded"
    else:
        overall_status = "Unreliable"

    # Merge contiguous equal-(status, label) bins into clean timeline blocks
    blocks: list[dict[str, Any]] = []
    for b in range(num_bins):
        t0 = round(b * bin_seconds, 2)
        t1 = round(min(duration_seconds, (b + 1) * bin_seconds), 2)
        status = resolved_statuses[b]
        label = resolved_labels[b]
        if blocks and blocks[-1]["status"] == status and blocks[-1]["label"] == label:
            blocks[-1]["end_time"] = t1
            blocks[-1]["_scores"].append(resolved_scores[b])
        else:
            blocks.append(
                {
                    "start_time": t0,
                    "end_time": t1,
                    "status": status,
                    "label": label,
                    "_scores": [resolved_scores[b]],
                }
            )

    for block in blocks:
        block["mean_score"] = round(float(np.mean(block.pop("_scores"))), 1)

    return {
        "clean_pct": clean_pct,
        "degraded_pct": degraded_pct,
        "unreliable_pct": unreliable_pct,
        "timeline_blocks": blocks,
        "overall_score": overall_score,
        "overall_status": overall_status,
    }
