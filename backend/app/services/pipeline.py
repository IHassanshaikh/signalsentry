from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np
from sqlalchemy.orm import Session

from app.core.config import DEFAULT_ANALYSIS_CONFIG, PIPELINE_STAGES, PROCESSED_DIR
from app.core.database import SessionLocal
from app.models.analysis import Analysis
from app.models.artifact import Artifact
from app.models.segment import Segment
from app.services.features import extract_segment_features
from app.services.ingestion import parse_signal_file
from app.services.preprocessing import preprocess_ecg
from app.services.quality_model import predict_segment_quality_ml
from app.services.quality_rules import ARTIFACT_LABELS, evaluate_segment_rules
from app.services.scoring import compute_segment_score
from app.services.segmentation import aggregate_timeline, create_segments


def initial_stage_progress() -> list[dict[str, Any]]:
    return [
        {
            "key": key,
            "label": label,
            "status": "pending",
            "detail": None,
            "completed_at": None,
        }
        for key, label in PIPELINE_STAGES
    ]


def _update_stage(
    db: Session,
    analysis: Analysis,
    stage_key: str,
    status: str,
    detail: str | None = None,
) -> None:
    stages = [dict(item) for item in (analysis.stage_progress_json or initial_stage_progress())]
    now_iso = datetime.now(timezone.utc).isoformat()
    for item in stages:
        if item["key"] == stage_key:
            item["status"] = status
            if detail is not None:
                item["detail"] = detail
            if status in ("completed", "failed"):
                item["completed_at"] = now_iso
    analysis.current_stage = stage_key
    analysis.stage_progress_json = stages
    db.commit()


def execute_analysis_pipeline(analysis_id: str) -> None:
    """
    Execute the 7-stage signal quality analysis pipeline for an existing Analysis record.
    Updates stage progress in SQLite after every step so SSE/polling reflects real work.
    """
    with SessionLocal() as db:
        analysis = db.get(Analysis, analysis_id)
        if analysis is None:
            return

        config = {**DEFAULT_ANALYSIS_CONFIG, **(analysis.config_json or {})}
        analysis.status = "processing"
        analysis.error_message = None
        analysis.stage_progress_json = initial_stage_progress()
        db.commit()

        try:
            # Stage 1: Reading signal
            _update_stage(db, analysis, "reading_signal", "in_progress", f"Loading {analysis.original_filename}")
            parsed = parse_signal_file(
                analysis.file_path,
                sampling_rate=analysis.sampling_rate,
                channel_name=analysis.channel_name,
            )
            raw_signal = parsed.values
            fs = float(parsed.sampling_rate or analysis.sampling_rate)
            _update_stage(
                db,
                analysis,
                "reading_signal",
                "completed",
                f"Read {len(raw_signal):,} samples on channel {parsed.selected_channel} at {fs:g} Hz",
            )

            # Stage 2: Validating data & creating separate filtered copy
            _update_stage(db, analysis, "validating_data", "in_progress", "Checking finite bounds and preprocessing")
            duration_seconds = round(len(raw_signal) / fs, 3)
            analysis.sample_count = int(len(raw_signal))
            analysis.duration_seconds = duration_seconds
            analysis.sampling_rate = fs
            analysis.channel_name = parsed.selected_channel

            filtered_signal = (
                preprocess_ecg(
                    raw_signal,
                    sampling_rate=fs,
                    bandpass_low_hz=float(config.get("bandpass_low_hz", 0.5)),
                    bandpass_high_hz=float(config.get("bandpass_high_hz", 40.0)),
                    notch_freq_hz=config.get("notch_freq_hz"),
                )
                if config.get("apply_filter", True)
                else raw_signal.copy()
            )

            raw_path = PROCESSED_DIR / f"{analysis.id}_raw.npy"
            filt_path = PROCESSED_DIR / f"{analysis.id}_filtered.npy"
            np.save(raw_path, raw_signal.astype(np.float32))
            np.save(filt_path, filtered_signal.astype(np.float32))
            analysis.raw_data_path = str(raw_path)
            analysis.filtered_data_path = str(filt_path)

            notes_detail = "; ".join(parsed.validation_notes) if parsed.validation_notes else "All samples finite and monotonic"
            _update_stage(db, analysis, "validating_data", "completed", notes_detail)

            # Stage 3: Segmenting waveform
            _update_stage(db, analysis, "segmenting_waveform", "in_progress", "Slicing sliding analysis windows")
            win_sec = float(config.get("window_seconds", 5.0))
            overlap_pct = float(config.get("overlap_pct", 50.0))
            windows = create_segments(raw_signal, filtered_signal, fs, window_seconds=win_sec, overlap_pct=overlap_pct)
            _update_stage(
                db,
                analysis,
                "segmenting_waveform",
                "completed",
                f"Created {len(windows)} windows ({win_sec:g}s window, {overlap_pct:g}% overlap)",
            )

            # Stage 4: Extracting features
            _update_stage(db, analysis, "extracting_features", "in_progress", f"Computing 20 time/spectral/beat features")
            rec_bounds = (float(np.min(raw_signal)), float(np.max(raw_signal)))
            rec_iqr = float(np.percentile(raw_signal, 75) - np.percentile(raw_signal, 25))
            extracted_list = [
                extract_segment_features(
                    w.raw_slice,
                    w.filtered_slice,
                    fs,
                    recording_bounds=rec_bounds,
                    recording_iqr=rec_iqr,
                )
                for w in windows
            ]
            _update_stage(
                db,
                analysis,
                "extracting_features",
                "completed",
                f"Extracted 20 features across {len(windows)} segments",
            )

            # Stage 5: Detecting artifacts
            _update_stage(db, analysis, "detecting_artifacts", "in_progress", "Running rule-based detectors")
            artifact_enabled = bool(config.get("artifact_detection_enabled", True))
            ml_enabled = bool(config.get("ml_classifier_enabled", True))
            clean_thresh = float(config.get("clean_threshold", 80.0))
            degraded_thresh = float(config.get("degraded_threshold", 50.0))

            per_window_findings = []
            per_window_penalties = []
            total_events = 0
            for w, feats in zip(windows, extracted_list):
                if artifact_enabled:
                    findings, penalties = evaluate_segment_rules(feats, fs, w.end_time - w.start_time)
                else:
                    findings, penalties = [], {}
                per_window_findings.append(findings)
                per_window_penalties.append(penalties)
                total_events += len(findings)
            _update_stage(
                db,
                analysis,
                "detecting_artifacts",
                "completed",
                f"Flagged {total_events} window-level artifact finding(s)",
            )

            # Stage 6: Computing reliability score
            _update_stage(db, analysis, "computing_score", "in_progress", "Scoring segments and applying ML classifier")
            # Clear prior segments/artifacts if re-run
            db.query(Artifact).filter(Artifact.analysis_id == analysis.id).delete()
            db.query(Segment).filter(Segment.analysis_id == analysis.id).delete()
            db.flush()

            segment_records: list[dict[str, Any]] = []
            created_segments: list[Segment] = []

            for w, feats, findings, penalties in zip(windows, extracted_list, per_window_findings, per_window_penalties):
                ml_pred = predict_segment_quality_ml(feats) if ml_enabled else None
                score_out = compute_segment_score(
                    features=feats,
                    findings=findings,
                    penalties=penalties,
                    ml_prediction=ml_pred,
                    ml_enabled=ml_enabled,
                    clean_threshold=clean_thresh,
                    degraded_threshold=degraded_thresh,
                )
                enriched_features = {
                    **feats,
                    "rule_score": score_out["rule_score"],
                    "penalties": score_out["penalties"],
                    "ml_prediction": score_out["ml_prediction"],
                }
                seg_model = Segment(
                    analysis_id=analysis.id,
                    segment_index=w.segment_index,
                    start_time=w.start_time,
                    end_time=w.end_time,
                    start_sample=w.start_sample,
                    end_sample=w.end_sample,
                    quality_score=score_out["quality_score"],
                    quality_status=score_out["quality_status"],
                    main_finding=score_out["main_finding"],
                    feature_json=enriched_features,
                    rejection_reason=score_out["rejection_reason"],
                )
                db.add(seg_model)
                created_segments.append(seg_model)
                segment_records.append(
                    {
                        "segment_index": w.segment_index,
                        "start_time": w.start_time,
                        "end_time": w.end_time,
                        "quality_score": score_out["quality_score"],
                        "quality_status": score_out["quality_status"],
                        "main_finding": score_out["main_finding"],
                    }
                )

            db.flush()

            # Persist artifact events (store segment-linked artifact events + merge metadata in summary)
            for seg_model, findings in zip(created_segments, per_window_findings):
                for f in findings:
                    db.add(
                        Artifact(
                            analysis_id=analysis.id,
                            segment_id=seg_model.id,
                            artifact_type=f.artifact_type,
                            severity=f.severity,
                            start_time=seg_model.start_time,
                            end_time=seg_model.end_time,
                            evidence_json={
                                **f.evidence,
                                "summary": f.summary,
                                "penalty": f.penalty,
                            },
                        )
                    )

            timeline_summary = aggregate_timeline(
                duration_seconds=duration_seconds,
                segments_data=segment_records,
                clean_threshold=clean_thresh,
                degraded_threshold=degraded_thresh,
            )

            _update_stage(
                db,
                analysis,
                "computing_score",
                "completed",
                f"Overall score {timeline_summary['overall_score']}/100 ({timeline_summary['overall_status']})",
            )

            # Stage 7: Preparing results (artifact card rollup, gate summary, optional ref SNR)
            _update_stage(db, analysis, "preparing_results", "in_progress", "Finalizing reliability gate and artifact rollups")
            artifact_rollup = _build_artifact_rollup(created_segments, per_window_findings, duration_seconds, fs)
            gate_summary = _build_gate_summary(timeline_summary, created_segments)
            ref_metrics = _compute_reference_comparison(analysis.reference_file_path, raw_signal, filtered_signal, fs)

            analysis.overall_score = timeline_summary["overall_score"]
            analysis.overall_status = timeline_summary["overall_status"]
            analysis.clean_pct = timeline_summary["clean_pct"]
            analysis.degraded_pct = timeline_summary["degraded_pct"]
            analysis.unreliable_pct = timeline_summary["unreliable_pct"]
            analysis.summary_json = {
                "timeline_blocks": timeline_summary["timeline_blocks"],
                "artifact_rollup": artifact_rollup,
                "reliability_gate": gate_summary,
                "validation_notes": parsed.validation_notes,
                "reference_metrics": ref_metrics,
                "mean_bpm": round(
                    float(
                        np.median(
                            [
                                s.feature_json.get("estimated_bpm", 0.0)
                                for s in created_segments
                                if s.feature_json.get("detected_beat_count", 0) >= 2
                            ]
                            or [0.0]
                        )
                    ),
                    1,
                ),
            }
            analysis.status = "completed"
            _update_stage(
                db,
                analysis,
                "preparing_results",
                "completed",
                "Results persisted and ready for exploration",
            )
            db.commit()

        except Exception as exc:
            db.rollback()
            failed = db.get(Analysis, analysis_id)
            if failed is not None:
                failed.status = "failed"
                failed.error_message = str(exc)
                _update_stage(db, failed, failed.current_stage, "failed", str(exc))
                db.commit()
            raise


def _build_artifact_rollup(
    segments: list[Segment],
    per_window_findings: list[list[Any]],
    duration_seconds: float,
    sampling_rate: float,
) -> dict[str, dict[str, Any]]:
    """Aggregate each of the 6 artifact classes into recording-level cards without double-counting overlap."""
    severity_rank = {"None": 0, "Low": 1, "Moderate": 2, "High": 3}
    rollup: dict[str, dict[str, Any]] = {}

    for key, label in ARTIFACT_LABELS.items():
        intervals: list[tuple[float, float]] = []
        max_sev = "None"
        evidences: list[str] = []
        max_penalty = 0.0

        for seg, findings in zip(segments, per_window_findings):
            for f in findings:
                if f.artifact_type == key:
                    intervals.append((seg.start_time, seg.end_time))
                    if severity_rank.get(f.severity, 0) > severity_rank.get(max_sev, 0):
                        max_sev = f.severity
                    if f.penalty > max_penalty:
                        max_penalty = f.penalty
                    evidences.append(f.evidence.get("explanation") or f.summary)

        # Merge overlapping intervals for accurate affected_duration_seconds
        merged_sec = 0.0
        merged_intervals: list[list[float]] = []
        if intervals:
            intervals.sort()
            cur_s, cur_e = intervals[0]
            for s, e in intervals[1:]:
                if s <= cur_e:
                    cur_e = max(cur_e, e)
                else:
                    merged_intervals.append([round(cur_s, 2), round(cur_e, 2)])
                    merged_sec += cur_e - cur_s
                    cur_s, cur_e = s, e
            merged_intervals.append([round(cur_s, 2), round(cur_e, 2)])
            merged_sec += cur_e - cur_s

        note = None
        if key == "powerline_interference" and sampling_rate < 110.0:
            note = f"Not evaluable below 110 Hz (recording fs={sampling_rate:g} Hz)"

        rollup[key] = {
            "artifact_type": key,
            "label": label,
            "detected": len(intervals) > 0,
            "severity": max_sev,
            "affected_duration_seconds": round(min(duration_seconds, merged_sec), 2),
            "intervals": merged_intervals,
            "evidence": evidences[0] if evidences else (note or "Measured metrics remained within nominal thresholds."),
            "event_count": len(intervals),
        }

    return rollup


def _build_gate_summary(timeline_summary: dict[str, Any], segments: list[Segment]) -> dict[str, Any]:
    clean_pct = float(timeline_summary["clean_pct"])
    degraded_pct = float(timeline_summary["degraded_pct"])
    unreliable_pct = float(timeline_summary["unreliable_pct"])

    if clean_pct >= 85.0 and unreliable_pct < 5.0:
        decision = "ACCEPTED"
        recommendation = "Recording passes automated signal quality criteria for downstream analysis."
    elif clean_pct + degraded_pct >= 35.0 and clean_pct >= 15.0:
        decision = "PARTIAL ACCEPTANCE"
        recommendation = "Retain clean intervals (or cautiously include degraded regions) and exclude unreliable spans."
    else:
        decision = "REJECTED"
        recommendation = "Majority of recording failed quality thresholds; exclude or re-acquire before downstream modeling."

    rejected_segments = [
        {
            "segment_index": s.segment_index,
            "start_time": s.start_time,
            "end_time": s.end_time,
            "quality_score": s.quality_score,
            "quality_status": s.quality_status,
            "rejection_reason": s.rejection_reason,
        }
        for s in segments
        if s.quality_status == "Unreliable"
    ]
    caution_segments = [
        {
            "segment_index": s.segment_index,
            "start_time": s.start_time,
            "end_time": s.end_time,
            "quality_score": s.quality_score,
            "quality_status": s.quality_status,
            "rejection_reason": s.rejection_reason,
        }
        for s in segments
        if s.quality_status == "Degraded"
    ]

    return {
        "decision": decision,
        "recommendation": recommendation,
        "clean_pct": clean_pct,
        "degraded_pct": degraded_pct,
        "unreliable_pct": unreliable_pct,
        "rejected_segment_count": len(rejected_segments),
        "caution_segment_count": len(caution_segments),
        "rejected_segments": rejected_segments,
        "caution_segments": caution_segments,
    }


def _compute_reference_comparison(
    reference_file_path: str | None,
    raw_signal: np.ndarray,
    filtered_signal: np.ndarray,
    sampling_rate: float,
) -> dict[str, Any] | None:
    if not reference_file_path or not Path(reference_file_path).exists():
        return None
    try:
        ref_parsed = parse_signal_file(reference_file_path, sampling_rate=sampling_rate)
        n = min(len(ref_parsed.values), len(raw_signal))
        if n < 32:
            return None
        ref = ref_parsed.values[:n]
        raw = raw_signal[:n]
        filt = filtered_signal[:n]

        ref_c = ref - np.mean(ref)
        raw_err = (raw - np.mean(raw)) - ref_c
        filt_err = (filt - np.mean(filt)) - ref_c

        ref_pow = float(np.mean(np.square(ref_c))) + 1e-12
        raw_snr = 10.0 * np.log10(ref_pow / (float(np.mean(np.square(raw_err))) + 1e-12))
        filt_snr = 10.0 * np.log10(ref_pow / (float(np.mean(np.square(filt_err))) + 1e-12))
        raw_corr = float(np.corrcoef(raw[:n], ref)[0, 1]) if np.std(raw[:n]) > 0 and np.std(ref) > 0 else 0.0
        filt_corr = float(np.corrcoef(filt[:n], ref)[0, 1]) if np.std(filt[:n]) > 0 and np.std(ref) > 0 else 0.0

        return {
            "available": True,
            "raw_snr_db": round(float(raw_snr), 2),
            "filtered_snr_db": round(float(filt_snr), 2),
            "raw_correlation": round(raw_corr, 4),
            "filtered_correlation": round(filt_corr, 4),
        }
    except Exception:
        return None
