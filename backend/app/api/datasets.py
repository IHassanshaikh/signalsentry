from __future__ import annotations

from pathlib import Path
import shutil

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy.orm import Session

from app.core.config import CUSTOM_DATASETS_DIR, DEFAULT_ANALYSIS_CONFIG
from app.core.database import get_db
from app.models.analysis import Analysis
from app.schemas.analysis import AnalysisOut
from app.schemas.evaluation import DatasetRecordAnalyzeRequest
from app.services.datasets import (
    download_physionet_subset,
    list_datasets,
    preview_dataset_record,
    resolve_dataset_record_path,
)
from app.services.ingestion import parse_signal_file
from app.services.pipeline import execute_analysis_pipeline, initial_stage_progress

router = APIRouter(prefix="/datasets", tags=["datasets"])


@router.get("")
def get_datasets() -> list[dict]:
    return list_datasets()


@router.post("/{dataset_key}/download")
def download_dataset(dataset_key: str, records: list[str] | None = None) -> dict:
    try:
        return download_physionet_subset(dataset_key, records=records)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"PhysioNet download failed: {exc}") from exc


@router.post("/import")
async def import_local_dataset_file(
    file: UploadFile = File(...),
    secondary_file: UploadFile | None = File(default=None),
) -> dict:
    if not file.filename:
        raise HTTPException(status_code=400, detail="Missing filename.")
    CUSTOM_DATASETS_DIR.mkdir(parents=True, exist_ok=True)
    dest = CUSTOM_DATASETS_DIR / Path(file.filename).name
    with dest.open("wb") as out:
        shutil.copyfileobj(file.file, out)
    if secondary_file and secondary_file.filename:
        sec_dest = CUSTOM_DATASETS_DIR / Path(secondary_file.filename).name
        with sec_dest.open("wb") as out:
            shutil.copyfileobj(secondary_file.file, out)
    return {"status": "imported", "filename": dest.name, "path": str(dest)}


@router.get("/{dataset_key}/records/{record_id}/preview")
def get_record_preview(dataset_key: str, record_id: str) -> dict:
    try:
        return preview_dataset_record(dataset_key, record_id)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Preview failed: {exc}") from exc


@router.post("/{dataset_key}/records/{record_id}/analyze", response_model=AnalysisOut)
def analyze_dataset_record(
    dataset_key: str,
    record_id: str,
    payload: DatasetRecordAnalyzeRequest | None = None,
    db: Session = Depends(get_db),
) -> AnalysisOut:
    try:
        path = resolve_dataset_record_path(dataset_key, record_id)
        parsed = parse_signal_file(path, sampling_rate=250.0 if path.suffix.lower() in (".csv", ".txt") else None)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Unable to read dataset record: {exc}") from exc

    dataset_title = {
        "sample_ecg": "Built-in Calibrated ECG Fixtures",
        "mitdb": "MIT-BIH Arrhythmia Database",
        "nstdb": "MIT-BIH Noise Stress Test Database",
        "custom": "Local Imported Records",
    }.get(dataset_key, dataset_key)

    cfg = {**DEFAULT_ANALYSIS_CONFIG, **(payload.config if payload else {})}
    analysis = Analysis(
        name=(payload.name if payload and payload.name else f"{dataset_key.upper()} — Record {record_id}"),
        original_filename=path.name,
        file_path=str(path),
        channel_name=parsed.selected_channel,
        dataset_name=dataset_title,
        sampling_rate=float(parsed.sampling_rate or 250.0),
        status="queued",
        current_stage="reading_signal",
        stage_progress_json=initial_stage_progress(),
        config_json=cfg,
        summary_json={},
    )
    db.add(analysis)
    db.commit()
    db.refresh(analysis)

    execute_analysis_pipeline(analysis.id)
    db.refresh(analysis)

    return AnalysisOut(
        id=analysis.id,
        name=analysis.name,
        original_filename=analysis.original_filename,
        file_path=analysis.file_path,
        channel_name=analysis.channel_name,
        dataset_name=analysis.dataset_name,
        sampling_rate=analysis.sampling_rate,
        duration_seconds=analysis.duration_seconds,
        sample_count=analysis.sample_count,
        overall_score=analysis.overall_score,
        overall_status=analysis.overall_status,
        clean_pct=analysis.clean_pct,
        degraded_pct=analysis.degraded_pct,
        unreliable_pct=analysis.unreliable_pct,
        status=analysis.status,
        current_stage=analysis.current_stage,
        stage_progress_json=analysis.stage_progress_json or [],
        error_message=analysis.error_message,
        config_json=analysis.config_json or {},
        summary_json=analysis.summary_json or {},
        created_at=analysis.created_at,
        artifact_count=len(analysis.artifacts),
        segment_count=len(analysis.segments),
    )
