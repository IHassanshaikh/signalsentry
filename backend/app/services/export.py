from __future__ import annotations

import csv
import io
import json
from pathlib import Path
from typing import Any

import numpy as np
from reportlab.graphics.charts.lineplots import LinePlot
from reportlab.graphics.shapes import Drawing, Rect, String
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from app.core.config import APP_NAME, APP_VERSION, ENGINE_VERSION
from app.models.analysis import Analysis
from app.models.artifact import Artifact
from app.models.evaluation import Evaluation
from app.models.segment import Segment


def build_analysis_csv(analysis: Analysis, segments: list[Segment], artifacts: list[Artifact]) -> str:
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["# SignalSentry Analysis Export", f"version={APP_VERSION}", f"analysis_id={analysis.id}"])
    writer.writerow(["# Recording", analysis.name, "File", analysis.original_filename, "SamplingRateHz", analysis.sampling_rate])
    writer.writerow(["# OverallScore", analysis.overall_score, "Status", analysis.overall_status, "CleanPct", analysis.clean_pct, "DegradedPct", analysis.degraded_pct, "UnreliablePct", analysis.unreliable_pct])
    writer.writerow([])
    writer.writerow(
        [
            "segment_index",
            "start_time_s",
            "end_time_s",
            "quality_score",
            "quality_status",
            "main_finding",
            "rejection_reason",
            "rms",
            "low_freq_power_ratio",
            "high_freq_power_ratio",
            "powerline_power_ratio",
            "flatline_ratio",
            "clipping_ratio",
            "estimated_bpm",
            "beat_template_corr",
        ]
    )
    for seg in segments:
        f = seg.feature_json or {}
        writer.writerow(
            [
                seg.segment_index,
                seg.start_time,
                seg.end_time,
                seg.quality_score,
                seg.quality_status,
                seg.main_finding,
                seg.rejection_reason or "",
                f.get("rms", ""),
                f.get("low_freq_power_ratio", ""),
                f.get("high_freq_power_ratio", ""),
                f.get("powerline_power_ratio", ""),
                f.get("flatline_ratio", ""),
                f.get("clipping_ratio", ""),
                f.get("estimated_bpm", ""),
                f.get("beat_template_corr", ""),
            ]
        )

    writer.writerow([])
    writer.writerow(["# Detected Artifact Events"])
    writer.writerow(["artifact_type", "severity", "start_time_s", "end_time_s", "evidence_summary"])
    for art in artifacts:
        writer.writerow([art.artifact_type, art.severity, art.start_time, art.end_time, (art.evidence_json or {}).get("summary", "")])

    return buf.getvalue()


def build_analysis_json_dict(analysis: Analysis, segments: list[Segment], artifacts: list[Artifact]) -> dict[str, Any]:
    return {
        "metadata": {
            "platform": APP_NAME,
            "app_version": APP_VERSION,
            "engine_version": ENGINE_VERSION,
            "non_diagnostic_notice": "SignalSentry evaluates physiological signal quality only; it does not diagnose medical conditions.",
            "analysis_id": analysis.id,
            "created_at": analysis.created_at.isoformat() if analysis.created_at else None,
        },
        "input_details": {
            "name": analysis.name,
            "original_filename": analysis.original_filename,
            "channel_name": analysis.channel_name,
            "dataset_name": analysis.dataset_name,
            "sampling_rate_hz": analysis.sampling_rate,
            "duration_seconds": analysis.duration_seconds,
            "sample_count": analysis.sample_count,
            "config": analysis.config_json,
        },
        "overall_metrics": {
            "overall_score": analysis.overall_score,
            "overall_status": analysis.overall_status,
            "clean_pct": analysis.clean_pct,
            "degraded_pct": analysis.degraded_pct,
            "unreliable_pct": analysis.unreliable_pct,
        },
        "summary": analysis.summary_json,
        "segments": [
            {
                "segment_index": s.segment_index,
                "start_time": s.start_time,
                "end_time": s.end_time,
                "quality_score": s.quality_score,
                "quality_status": s.quality_status,
                "main_finding": s.main_finding,
                "rejection_reason": s.rejection_reason,
                "features": s.feature_json,
            }
            for s in segments
        ],
        "artifacts": [
            {
                "artifact_type": a.artifact_type,
                "severity": a.severity,
                "start_time": a.start_time,
                "end_time": a.end_time,
                "evidence": a.evidence_json,
            }
            for a in artifacts
        ],
    }


def build_gate_export_csv(
    analysis: Analysis,
    segments: list[Segment],
    mode: str = "clean_only",
    use_filtered: bool = False,
) -> tuple[str, dict[str, Any]]:
    """Export accepted time intervals from the Reliability Gate as CSV + quality mask summary."""
    accepted_statuses = {"Clean"} if mode == "clean_only" else {"Clean", "Degraded"}
    data_path = analysis.filtered_data_path if (use_filtered and analysis.filtered_data_path) else analysis.raw_data_path
    if not data_path or not Path(data_path).exists():
        raise FileNotFoundError("Processed signal array not found on disk.")

    sig = np.load(data_path)
    n = len(sig)
    fs = float(analysis.sampling_rate)

    # Mark each sample accepted using best covering segment status
    sample_status: list[str] = ["Unreliable"] * n
    sample_score = np.zeros(n, dtype=np.float32)
    rank = {"Unreliable": 0, "Degraded": 1, "Clean": 2}

    for seg in segments:
        lo = max(0, seg.start_sample)
        hi = min(n, seg.end_sample)
        for idx in range(lo, hi):
            if rank.get(seg.quality_status, 0) > rank.get(sample_status[idx], 0):
                sample_status[idx] = seg.quality_status
                sample_score[idx] = float(seg.quality_score)

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["time_s", "amplitude", "quality_status", "quality_score"])
    kept = 0
    for i in range(n):
        if sample_status[i] in accepted_statuses:
            writer.writerow([round(i / fs, 5), round(float(sig[i]), 6), sample_status[i], round(float(sample_score[i]), 1)])
            kept += 1

    metadata = {
        "analysis_id": analysis.id,
        "mode": mode,
        "use_filtered": use_filtered,
        "total_samples": n,
        "accepted_samples": kept,
        "retained_pct": round((kept / max(1, n)) * 100.0, 2),
        "rejected_samples": n - kept,
    }
    return buf.getvalue(), metadata


def build_analysis_pdf(analysis: Analysis, segments: list[Segment], artifacts: list[Artifact]) -> bytes:
    """Render a clinical 10-section SignalSentry PDF report via ReportLab."""
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=letter,
        rightMargin=0.65 * inch,
        leftMargin=0.65 * inch,
        topMargin=0.6 * inch,
        bottomMargin=0.6 * inch,
    )
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle("SSTitle", parent=styles["Heading1"], fontSize=18, textColor=colors.HexColor("#1C2925"), spaceAfter=4)
    h2_style = ParagraphStyle("SSH2", parent=styles["Heading2"], fontSize=12, textColor=colors.HexColor("#187C69"), spaceBefore=12, spaceAfter=4)
    body_style = ParagraphStyle("SSBody", parent=styles["Normal"], fontSize=9.5, textColor=colors.HexColor("#1C2925"), leading=13)
    muted_style = ParagraphStyle("SSMuted", parent=styles["Normal"], fontSize=8.5, textColor=colors.HexColor("#77827C"), leading=11)

    story: list[Any] = [
        Paragraph("SignalSentry — Signal Reliability Report", title_style),
        Paragraph("Before you trust the signal, test it. (Research quality report — non-diagnostic)", muted_style),
        Spacer(1, 10),
    ]

    # 1. Summary & 2. Input details
    story.append(Paragraph("1. Summary & 2. Input Details", h2_style))
    meta_table = Table(
        [
            ["Recording", analysis.name, "Overall Score", f"{analysis.overall_score} / 100 ({analysis.overall_status})"],
            ["Source File", analysis.original_filename, "Channel", analysis.channel_name],
            ["Sampling Rate", f"{analysis.sampling_rate:g} Hz", "Duration", f"{analysis.duration_seconds:g} s ({analysis.sample_count:,} samples)"],
            ["Clean / Degraded / Unreliable", f"{analysis.clean_pct}% / {analysis.degraded_pct}% / {analysis.unreliable_pct}%", "Created", str(analysis.created_at)[:19]],
        ],
        colWidths=[1.5 * inch, 2.0 * inch, 1.3 * inch, 2.3 * inch],
    )
    meta_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#FFFFFF")),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#E5EAE6")),
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("FONTNAME", (2, 0), (2, -1), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                ("PADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    story.append(meta_table)

    # 3. Signal quality methodology
    story.append(Paragraph("3. Signal Quality Methodology", h2_style))
    cfg = analysis.config_json or {}
    story.append(
        Paragraph(
            f"Raw samples were preserved separately while a zero-phase Butterworth bandpass ({cfg.get('bandpass_low_hz', 0.5)}–{cfg.get('bandpass_high_hz', 40)} Hz) "
            f"filtered copy supported beat consistency extraction. Sliding windows ({cfg.get('window_seconds', 5)}s, {cfg.get('overlap_pct', 50)}% overlap) "
            "were evaluated across 20 time/spectral/beat features, 6 rule-based artifact detectors, and a calibrated Random Forest quality classifier.",
            body_style,
        )
    )

    # 4. Overall metrics & 6. Signal visualization thumbnail
    story.append(Paragraph("4. Overall Metrics & 6. Signal Visualization Preview", h2_style))
    drawing = Drawing(480, 110)
    drawing.add(Rect(0, 0, 480, 110, fillColor=colors.HexColor("#F6F8F6"), strokeColor=colors.HexColor("#E5EAE6")))
    if analysis.raw_data_path and Path(analysis.raw_data_path).exists():
        sig = np.load(analysis.raw_data_path)
        step = max(1, len(sig) // 240)
        sub = sig[::step][:240]
        fs = float(analysis.sampling_rate)
        pts = [(round((i * step) / fs, 2), float(v)) for i, v in enumerate(sub)]
        if len(pts) > 2:
            lp = LinePlot()
            lp.x = 35
            lp.y = 18
            lp.width = 430
            lp.height = 75
            lp.data = [pts]
            lp.lines[0].strokeColor = colors.HexColor("#187C69")
            lp.lines[0].strokeWidth = 1.0
            drawing.add(lp)
    else:
        drawing.add(String(20, 50, "Waveform binary unavailable", fontSize=9, fillColor=colors.HexColor("#77827C")))
    story.append(drawing)

    # 5. Artifact breakdown
    story.append(Paragraph("5. Artifact Breakdown", h2_style))
    rollup = (analysis.summary_json or {}).get("artifact_rollup", {})
    art_rows = [["Artifact Type", "Detected", "Severity", "Affected (s)", "Algorithmic Evidence"]]
    for item in rollup.values():
        art_rows.append(
            [
                item.get("label", ""),
                "Yes" if item.get("detected") else "No",
                item.get("severity", "None"),
                str(item.get("affected_duration_seconds", 0.0)),
                str(item.get("evidence", ""))[:80],
            ]
        )
    art_table = Table(art_rows, colWidths=[1.35 * inch, 0.7 * inch, 0.8 * inch, 0.85 * inch, 3.4 * inch])
    art_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#E5F3ED")),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#E5EAE6")),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("PADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    story.append(art_table)

    # 7. Segment-level findings (first 24 windows for concise PDF)
    story.append(Paragraph("7. Segment-Level Findings", h2_style))
    seg_rows = [["Segment", "Score", "Status", "Main Finding"]]
    for s in segments[:24]:
        seg_rows.append([f"{s.start_time:g}–{s.end_time:g}s", f"{s.quality_score:.1f}", s.quality_status, s.main_finding])
    seg_table = Table(seg_rows, colWidths=[1.2 * inch, 0.8 * inch, 1.0 * inch, 4.1 * inch])
    seg_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#E5F3ED")),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#E5EAE6")),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("PADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    story.append(seg_table)

    # 8. Rejection decisions, 9. Limitations, 10. Reproducibility
    gate = (analysis.summary_json or {}).get("reliability_gate", {})
    story.append(Paragraph("8. Downstream Rejection Decision", h2_style))
    story.append(Paragraph(f"Decision: <b>{gate.get('decision', 'N/A')}</b> — {gate.get('recommendation', '')}", body_style))

    story.append(Paragraph("9. Limitations", h2_style))
    story.append(
        Paragraph(
            "SignalSentry evaluates signal acquisition quality and noise contamination only. Quality thresholds (80/50) are engineering baselines "
            "and do not constitute clinical diagnostic validation. Irregular physiological rhythms without recording artifacts may lower beat-consistency subscores.",
            body_style,
        )
    )

    story.append(Paragraph("10. Reproducibility Information", h2_style))
    story.append(
        Paragraph(
            f"SignalSentry v{APP_VERSION} | Engine v{ENGINE_VERSION} | Analysis ID: {analysis.id} | Local SQLite & NumPy archive.",
            muted_style,
        )
    )

    doc.build(story)
    return buf.getvalue()


def build_evaluation_csv(evaluation: Evaluation) -> str:
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["# SignalSentry Evaluation Export", f"evaluation_id={evaluation.id}", f"preset={evaluation.preset_type}"])
    writer.writerow(["# Dataset", evaluation.dataset_name, evaluation.dataset_version, "Model", evaluation.model_name, "Seed", evaluation.random_seed])
    writer.writerow([])
    writer.writerow(["metric_name", "metric_value", "class_name", "slice_label"])
    for m in evaluation.metrics:
        writer.writerow([m.metric_name, m.metric_value, m.class_name or "", m.slice_label or ""])
    return buf.getvalue()


def build_evaluation_json(evaluation: Evaluation) -> dict[str, Any]:
    return {
        "evaluation_id": evaluation.id,
        "experiment_name": evaluation.experiment_name,
        "preset_type": evaluation.preset_type,
        "dataset_name": evaluation.dataset_name,
        "dataset_version": evaluation.dataset_version,
        "model_name": evaluation.model_name,
        "random_seed": evaluation.random_seed,
        "duration_seconds": evaluation.duration_seconds,
        "created_at": evaluation.created_at.isoformat() if evaluation.created_at else None,
        "config": evaluation.config_json,
        "summary": evaluation.summary_json,
        "metrics": [
            {
                "metric_name": m.metric_name,
                "metric_value": m.metric_value,
                "class_name": m.class_name,
                "slice_label": m.slice_label,
            }
            for m in evaluation.metrics
        ],
    }


def build_evaluation_pdf(evaluation: Evaluation) -> bytes:
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=letter, rightMargin=0.65 * inch, leftMargin=0.65 * inch, topMargin=0.6 * inch, bottomMargin=0.6 * inch)
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle("EVTitle", parent=styles["Heading1"], fontSize=17, textColor=colors.HexColor("#1C2925"))
    h2_style = ParagraphStyle("EVH2", parent=styles["Heading2"], fontSize=12, textColor=colors.HexColor("#187C69"), spaceBefore=10)
    body_style = ParagraphStyle("EVBody", parent=styles["Normal"], fontSize=9.5, textColor=colors.HexColor("#1C2925"), leading=13)

    summary = evaluation.summary_json or {}
    story: list[Any] = [
        Paragraph(f"SignalSentry Evaluation Report — {evaluation.experiment_name}", title_style),
        Paragraph(f"Experiment ID: {evaluation.id} | Preset: {evaluation.preset_type} | Seed: {evaluation.random_seed}", body_style),
        Spacer(1, 8),
        Paragraph("Configuration & Dataset", h2_style),
        Paragraph(
            f"Dataset: {evaluation.dataset_name} ({evaluation.dataset_version}) | Model: {evaluation.model_name} | "
            f"Duration: {evaluation.duration_seconds}s | Split: {summary.get('split_strategy', 'N/A')}",
            body_style,
        ),
        Paragraph("Metrics", h2_style),
    ]
    rows = [["Metric", "Value", "Class", "Slice"]]
    for m in evaluation.metrics[:40]:
        rows.append([m.metric_name, str(m.metric_value), m.class_name or "-", m.slice_label or "-"])
    tbl = Table(rows, colWidths=[2.2 * inch, 1.1 * inch, 1.5 * inch, 2.2 * inch])
    tbl.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#E5F3ED")),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#E5EAE6")),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("PADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    story.append(tbl)
    story.append(Paragraph("Reproducibility Command", h2_style))
    story.append(Paragraph(str(summary.get("reproduction_command", "")), body_style))
    doc.build(story)
    return buf.getvalue()
