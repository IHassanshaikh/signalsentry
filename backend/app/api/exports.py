from __future__ import annotations

import json

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import JSONResponse, Response
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.analysis import Analysis
from app.models.artifact import Artifact
from app.models.evaluation import Evaluation
from app.models.segment import Segment
from app.services.export import (
    build_analysis_csv,
    build_analysis_json_dict,
    build_analysis_pdf,
    build_evaluation_csv,
    build_evaluation_json,
    build_evaluation_pdf,
)

router = APIRouter(prefix="/exports", tags=["exports"])


def _safe_slug(name: str) -> str:
    return "".join(c if c.isalnum() or c in "-_" else "_" for c in name).strip("_")[:48] or "export"


@router.get("/{analysis_id}/csv")
def export_analysis_csv(analysis_id: str, db: Session = Depends(get_db)) -> Response:
    analysis = db.get(Analysis, analysis_id)
    if analysis is None:
        raise HTTPException(status_code=404, detail="Analysis not found.")
    segs = db.query(Segment).filter(Segment.analysis_id == analysis_id).order_by(Segment.segment_index).all()
    arts = db.query(Artifact).filter(Artifact.analysis_id == analysis_id).order_by(Artifact.start_time).all()
    csv_text = build_analysis_csv(analysis, segs, arts)
    slug = _safe_slug(analysis.name)
    return Response(
        content=csv_text,
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{slug}_signalsentry.csv"'},
    )


@router.get("/{analysis_id}/json")
def export_analysis_json(analysis_id: str, db: Session = Depends(get_db)) -> Response:
    analysis = db.get(Analysis, analysis_id)
    if analysis is None:
        raise HTTPException(status_code=404, detail="Analysis not found.")
    segs = db.query(Segment).filter(Segment.analysis_id == analysis_id).order_by(Segment.segment_index).all()
    arts = db.query(Artifact).filter(Artifact.analysis_id == analysis_id).order_by(Artifact.start_time).all()
    data = build_analysis_json_dict(analysis, segs, arts)
    slug = _safe_slug(analysis.name)
    return Response(
        content=json.dumps(data, indent=2),
        media_type="application/json",
        headers={"Content-Disposition": f'attachment; filename="{slug}_signalsentry.json"'},
    )


@router.get("/{analysis_id}/pdf")
def export_analysis_pdf(analysis_id: str, db: Session = Depends(get_db)) -> Response:
    analysis = db.get(Analysis, analysis_id)
    if analysis is None:
        raise HTTPException(status_code=404, detail="Analysis not found.")
    segs = db.query(Segment).filter(Segment.analysis_id == analysis_id).order_by(Segment.segment_index).all()
    arts = db.query(Artifact).filter(Artifact.analysis_id == analysis_id).order_by(Artifact.start_time).all()
    pdf_bytes = build_analysis_pdf(analysis, segs, arts)
    slug = _safe_slug(analysis.name)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{slug}_report.pdf"'},
    )


@router.get("/evaluations/{evaluation_id}/csv")
def export_evaluation_csv(evaluation_id: str, db: Session = Depends(get_db)) -> Response:
    ev = db.get(Evaluation, evaluation_id)
    if ev is None:
        raise HTTPException(status_code=404, detail="Evaluation not found.")
    slug = _safe_slug(ev.experiment_name)
    return Response(
        content=build_evaluation_csv(ev),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{slug}_evaluation.csv"'},
    )


@router.get("/evaluations/{evaluation_id}/json")
def export_evaluation_json(evaluation_id: str, db: Session = Depends(get_db)) -> JSONResponse:
    ev = db.get(Evaluation, evaluation_id)
    if ev is None:
        raise HTTPException(status_code=404, detail="Evaluation not found.")
    slug = _safe_slug(ev.experiment_name)
    return JSONResponse(
        content=build_evaluation_json(ev),
        headers={"Content-Disposition": f'attachment; filename="{slug}_evaluation.json"'},
    )


@router.get("/evaluations/{evaluation_id}/pdf")
def export_evaluation_pdf(evaluation_id: str, db: Session = Depends(get_db)) -> Response:
    ev = db.get(Evaluation, evaluation_id)
    if ev is None:
        raise HTTPException(status_code=404, detail="Evaluation not found.")
    slug = _safe_slug(ev.experiment_name)
    return Response(
        content=build_evaluation_pdf(ev),
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{slug}_evaluation.pdf"'},
    )
