from __future__ import annotations

import asyncio
from datetime import datetime
import json
from pathlib import Path
import threading
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response, StreamingResponse
import numpy as np
from sqlalchemy import desc, func
from sqlalchemy.orm import Session

from app.core.config import DEFAULT_ANALYSIS_CONFIG, SAMPLE_ECG_DIR
from app.core.database import SessionLocal, get_db
from app.models.analysis import Analysis
from app.models.artifact import Artifact
from app.models.segment import Segment
from app.models.user import User
from app.services.auth import get_optional_user
from app.schemas.analysis import (
    AnalysisCompareRequest,
    AnalysisCreateRequest,
    AnalysisOut,
    ArtifactOut,
    GateExportRequest,
    RerunAnalysisRequest,
    SegmentOut,
    WaveformResponse,
)
from app.services.export import build_gate_export_csv
from app.services.ingestion import downsample_waveform_arrays, parse_signal_file
from app.services.pipeline import execute_analysis_pipeline, initial_stage_progress

router = APIRouter(prefix="/analyses", tags=["analyses"])


def _to_analysis_out(db: Session, a: Analysis) -> AnalysisOut:
    seg_cnt = db.query(func.count(Segment.id)).filter(Segment.analysis_id == a.id).scalar() or 0
    art_cnt = db.query(func.count(Artifact.id)).filter(Artifact.analysis_id == a.id).scalar() or 0
    return AnalysisOut(
        id=a.id,
        name=a.name,
        original_filename=a.original_filename,
        file_path=a.file_path,
        channel_name=a.channel_name,
        dataset_name=a.dataset_name,
        sampling_rate=a.sampling_rate,
        duration_seconds=a.duration_seconds,
        sample_count=a.sample_count,
        overall_score=a.overall_score,
        overall_status=a.overall_status,
        clean_pct=a.clean_pct,
        degraded_pct=a.degraded_pct,
        unreliable_pct=a.unreliable_pct,
        status=a.status,
        current_stage=a.current_stage,
        stage_progress_json=a.stage_progress_json or [],
        error_message=a.error_message,
        config_json=a.config_json or {},
        summary_json=a.summary_json or {},
        created_at=a.created_at,
        artifact_count=int(art_cnt),
        segment_count=int(seg_cnt),
    )


@router.post("", response_model=AnalysisOut)
def create_analysis(
    payload: AnalysisCreateRequest,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
) -> AnalysisOut:
    path = Path(payload.file_path)
    if not path.exists():
        raise HTTPException(status_code=404, detail="Signal file not found on disk.")

    analysis = Analysis(
        name=payload.name.strip(),
        original_filename=payload.original_filename,
        file_path=str(path),
        reference_file_path=payload.reference_file_path,
        channel_name=payload.channel_name,
        dataset_name=payload.dataset_name,
        user_id=current_user.id if current_user else None,
        sampling_rate=payload.sampling_rate,
        status="queued",
        current_stage="reading_signal",
        stage_progress_json=initial_stage_progress(),
        config_json=payload.config.model_dump(),
        summary_json={},
    )
    db.add(analysis)
    db.commit()
    db.refresh(analysis)

    if payload.run_sync:
        execute_analysis_pipeline(analysis.id)
        db.refresh(analysis)
    else:
        threading.Thread(target=execute_analysis_pipeline, args=(analysis.id,), daemon=True).start()

    return _to_analysis_out(db, analysis)


@router.post("/demo", response_model=AnalysisOut)
def run_demo_analysis(
    sample_name: str = Query(default="demo_mixed_ecg.csv"),
    run_sync: bool = Query(default=True),
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
) -> AnalysisOut:
    demo_path = SAMPLE_ECG_DIR / Path(sample_name).name
    if not demo_path.exists():
        raise HTTPException(status_code=404, detail=f"Sample demo file '{sample_name}' not found.")

    parsed = parse_signal_file(demo_path, sampling_rate=250.0)
    analysis = Analysis(
        name=f"Sample — {demo_path.stem.replace('_', ' ').title()}",
        original_filename=demo_path.name,
        file_path=str(demo_path),
        channel_name=parsed.selected_channel,
        dataset_name="Built-in Calibrated ECG Fixtures",
        user_id=current_user.id if current_user else None,
        sampling_rate=float(parsed.sampling_rate or 250.0),
        status="queued",
        current_stage="reading_signal",
        stage_progress_json=initial_stage_progress(),
        config_json=dict(DEFAULT_ANALYSIS_CONFIG),
        summary_json={},
    )
    db.add(analysis)
    db.commit()
    db.refresh(analysis)

    if run_sync:
        execute_analysis_pipeline(analysis.id)
        db.refresh(analysis)
    else:
        threading.Thread(target=execute_analysis_pipeline, args=(analysis.id,), daemon=True).start()

    return _to_analysis_out(db, analysis)


@router.get("", response_model=list[AnalysisOut])
def list_analyses(
    search: str | None = Query(default=None),
    status: str | None = Query(default=None),
    dataset: str | None = Query(default=None),
    min_score: float | None = Query(default=None),
    max_score: float | None = Query(default=None),
    date_from: str | None = Query(default=None),
    date_to: str | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db),
) -> list[AnalysisOut]:
    query = db.query(Analysis)
    if search:
        pattern = f"%{search.strip()}%"
        query = query.filter((Analysis.name.ilike(pattern)) | (Analysis.original_filename.ilike(pattern)))
    if status and status.lower() != "all":
        query = query.filter(Analysis.overall_status == status)
    if dataset and dataset.lower() != "all":
        query = query.filter(Analysis.dataset_name == dataset)
    if min_score is not None:
        query = query.filter(Analysis.overall_score >= min_score)
    if max_score is not None:
        query = query.filter(Analysis.overall_score <= max_score)
    if date_from:
        try:
            dt_from = datetime.fromisoformat(date_from)
            query = query.filter(Analysis.created_at >= dt_from)
        except ValueError:
            pass
    if date_to:
        try:
            dt_to = datetime.fromisoformat(date_to)
            query = query.filter(Analysis.created_at <= dt_to)
        except ValueError:
            pass

    items = query.order_by(desc(Analysis.created_at)).limit(limit).all()
    return [_to_analysis_out(db, a) for a in items]


@router.post("/compare")
def compare_analyses(payload: AnalysisCompareRequest, db: Session = Depends(get_db)) -> dict[str, Any]:
    a = db.get(Analysis, payload.analysis_a_id)
    b = db.get(Analysis, payload.analysis_b_id)
    if a is None or b is None:
        raise HTTPException(status_code=404, detail="One or both analyses not found.")

    segs_a = db.query(Segment).filter(Segment.analysis_id == a.id).order_by(Segment.segment_index).all()
    segs_b = db.query(Segment).filter(Segment.analysis_id == b.id).order_by(Segment.segment_index).all()

    def _artifact_counts(analysis: Analysis) -> dict[str, int]:
        rollup = (analysis.summary_json or {}).get("artifact_rollup", {})
        return {k: int(v.get("event_count", 0)) for k, v in rollup.items()}

    def _mean_noise_metrics(segs: list[Segment]) -> dict[str, float]:
        if not segs:
            return {"low_freq_power_ratio": 0.0, "high_freq_power_ratio": 0.0, "qrs_band_power_ratio": 0.0, "rms": 0.0}
        return {
            "low_freq_power_ratio": round(float(np.mean([s.feature_json.get("low_freq_power_ratio", 0.0) for s in segs])), 4),
            "high_freq_power_ratio": round(float(np.mean([s.feature_json.get("high_freq_power_ratio", 0.0) for s in segs])), 4),
            "qrs_band_power_ratio": round(float(np.mean([s.feature_json.get("qrs_band_power_ratio", 0.0) for s in segs])), 4),
            "rms": round(float(np.mean([s.feature_json.get("rms", 0.0) for s in segs])), 4),
        }

    return {
        "analysis_a": _to_analysis_out(db, a).model_dump(),
        "analysis_b": _to_analysis_out(db, b).model_dump(),
        "deltas": {
            "score_diff": round(b.overall_score - a.overall_score, 1),
            "clean_pct_diff": round(b.clean_pct - a.clean_pct, 1),
            "rejected_pct_diff": round(b.unreliable_pct - a.unreliable_pct, 1),
        },
        "artifact_counts_a": _artifact_counts(a),
        "artifact_counts_b": _artifact_counts(b),
        "noise_metrics_a": _mean_noise_metrics(segs_a),
        "noise_metrics_b": _mean_noise_metrics(segs_b),
    }


@router.get("/{analysis_id}", response_model=AnalysisOut)
def get_analysis(analysis_id: str, db: Session = Depends(get_db)) -> AnalysisOut:
    analysis = db.get(Analysis, analysis_id)
    if analysis is None:
        raise HTTPException(status_code=404, detail="Analysis not found.")
    return _to_analysis_out(db, analysis)


@router.get("/{analysis_id}/events")
async def stream_analysis_events(analysis_id: str) -> StreamingResponse:
    """Stream genuine pipeline stage updates via Server-Sent Events (SSE)."""

    async def _event_generator():
        last_payload = None
        for _ in range(300):  # up to ~90s timeout
            with SessionLocal() as db:
                analysis = db.get(Analysis, analysis_id)
                if analysis is None:
                    yield f"event: error\ndata: {json.dumps({'detail': 'Analysis not found'})}\n\n"
                    return
                payload = {
                    "id": analysis.id,
                    "status": analysis.status,
                    "current_stage": analysis.current_stage,
                    "stages": analysis.stage_progress_json or [],
                    "overall_score": analysis.overall_score,
                    "overall_status": analysis.overall_status,
                    "error_message": analysis.error_message,
                }
            encoded = json.dumps(payload)
            if encoded != last_payload:
                yield f"data: {encoded}\n\n"
                last_payload = encoded
            if payload["status"] in ("completed", "failed"):
                return
            await asyncio.sleep(0.25)

    return StreamingResponse(_event_generator(), media_type="text/event-stream")


@router.get("/{analysis_id}/waveform", response_model=WaveformResponse)
def get_analysis_waveform(
    analysis_id: str,
    start: float = Query(default=0.0, ge=0.0),
    end: float | None = Query(default=None, ge=0.0),
    max_points: int = Query(default=2400, ge=100, le=12000),
    include_filtered: bool = Query(default=True),
    include_reference: bool = Query(default=False),
    db: Session = Depends(get_db),
) -> WaveformResponse:
    analysis = db.get(Analysis, analysis_id)
    if analysis is None:
        raise HTTPException(status_code=404, detail="Analysis not found.")
    if not analysis.raw_data_path or not Path(analysis.raw_data_path).exists():
        raise HTTPException(status_code=404, detail="Raw waveform cache not found.")

    raw = np.load(analysis.raw_data_path)
    n = len(raw)
    fs = float(analysis.sampling_rate)
    duration = n / fs

    end_time = min(duration, end) if end is not None else duration
    start_time = min(start, max(0.0, end_time - 0.1))

    lo = max(0, int(np.floor(start_time * fs)))
    hi = min(n, max(lo + 2, int(np.ceil(end_time * fs))))

    raw_slice = raw[lo:hi].astype(np.float64)
    times_slice = np.arange(lo, hi, dtype=np.float64) / fs

    filt_slice: np.ndarray | None = None
    if include_filtered and analysis.filtered_data_path and Path(analysis.filtered_data_path).exists():
        filt_arr = np.load(analysis.filtered_data_path)
        filt_slice = filt_arr[lo:hi].astype(np.float64)

    ref_slice: np.ndarray | None = None
    if include_reference and analysis.reference_file_path and Path(analysis.reference_file_path).exists():
        try:
            ref_parsed = parse_signal_file(analysis.reference_file_path, sampling_rate=fs)
            if len(ref_parsed.values) >= hi:
                ref_slice = ref_parsed.values[lo:hi]
        except Exception:
            ref_slice = None

    t_ds, raw_ds, filt_ds, ref_ds, downsampled = downsample_waveform_arrays(
        times_slice,
        raw_slice,
        filtered=filt_slice,
        reference=ref_slice,
        max_points=max_points,
    )

    return WaveformResponse(
        analysis_id=analysis.id,
        sampling_rate=fs,
        duration_seconds=round(duration, 3),
        total_samples=n,
        start_time=round(float(t_ds[0]) if len(t_ds) else start_time, 4),
        end_time=round(float(t_ds[-1]) if len(t_ds) else end_time, 4),
        downsampled=downsampled,
        returned_points=len(t_ds),
        times=[round(float(x), 4) for x in t_ds],
        raw=[round(float(y), 5) for y in raw_ds],
        filtered=[round(float(y), 5) for y in filt_ds] if filt_ds is not None else None,
        reference=[round(float(y), 5) for y in ref_ds] if ref_ds is not None else None,
    )


@router.get("/{analysis_id}/segments", response_model=list[SegmentOut])
def get_analysis_segments(analysis_id: str, db: Session = Depends(get_db)) -> list[SegmentOut]:
    analysis = db.get(Analysis, analysis_id)
    if analysis is None:
        raise HTTPException(status_code=404, detail="Analysis not found.")
    segs = db.query(Segment).filter(Segment.analysis_id == analysis_id).order_by(Segment.segment_index).all()
    return [SegmentOut.model_validate(s) for s in segs]


@router.get("/{analysis_id}/artifacts", response_model=list[ArtifactOut])
def get_analysis_artifacts(analysis_id: str, db: Session = Depends(get_db)) -> list[ArtifactOut]:
    analysis = db.get(Analysis, analysis_id)
    if analysis is None:
        raise HTTPException(status_code=404, detail="Analysis not found.")
    arts = db.query(Artifact).filter(Artifact.analysis_id == analysis_id).order_by(Artifact.start_time).all()
    return [ArtifactOut.model_validate(a) for a in arts]


@router.post("/{analysis_id}/rerun", response_model=AnalysisOut)
def rerun_analysis(
    analysis_id: str,
    payload: RerunAnalysisRequest | None = None,
    run_sync: bool = Query(default=True),
    db: Session = Depends(get_db),
) -> AnalysisOut:
    analysis = db.get(Analysis, analysis_id)
    if analysis is None:
        raise HTTPException(status_code=404, detail="Analysis not found.")

    if payload is not None:
        analysis.config_json = payload.config.model_dump()
        if payload.sampling_rate is not None:
            analysis.sampling_rate = payload.sampling_rate

    analysis.status = "queued"
    analysis.current_stage = "reading_signal"
    analysis.stage_progress_json = initial_stage_progress()
    db.commit()

    if run_sync:
        execute_analysis_pipeline(analysis.id)
        db.refresh(analysis)
    else:
        threading.Thread(target=execute_analysis_pipeline, args=(analysis.id,), daemon=True).start()

    return _to_analysis_out(db, analysis)


@router.post("/{analysis_id}/gate-export")
def export_gate_signal(analysis_id: str, payload: GateExportRequest, db: Session = Depends(get_db)) -> Response:
    analysis = db.get(Analysis, analysis_id)
    if analysis is None:
        raise HTTPException(status_code=404, detail="Analysis not found.")
    segs = db.query(Segment).filter(Segment.analysis_id == analysis_id).order_by(Segment.segment_index).all()
    try:
        csv_text, meta = build_gate_export_csv(analysis, segs, mode=payload.mode, use_filtered=payload.use_filtered)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    safe_slug = "".join(c if c.isalnum() or c in "-_" else "_" for c in analysis.name)[:40]
    return Response(
        content=csv_text,
        media_type="text/csv",
        headers={
            "Content-Disposition": f'attachment; filename="{safe_slug}_{payload.mode}.csv"',
            "X-Gate-Metadata": json.dumps(meta),
        },
    )


@router.delete("/{analysis_id}")
def delete_analysis(analysis_id: str, db: Session = Depends(get_db)) -> dict[str, str]:
    analysis = db.get(Analysis, analysis_id)
    if analysis is None:
        raise HTTPException(status_code=404, detail="Analysis not found.")
    for p_str in (analysis.raw_data_path, analysis.filtered_data_path):
        if p_str:
            p = Path(p_str)
            if p.exists():
                p.unlink(missing_ok=True)
    db.delete(analysis)
    db.commit()
    return {"status": "deleted", "id": analysis_id}
