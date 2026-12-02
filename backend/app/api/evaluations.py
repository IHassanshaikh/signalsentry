from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import desc
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.models.evaluation import Evaluation, EvaluationMetric
from app.models.user import User
from app.services.auth import get_optional_user
from app.schemas.evaluation import (
    EvaluationCompareRequest,
    EvaluationMetricOut,
    EvaluationOut,
    EvaluationRunRequest,
)
from app.services.evaluation import run_evaluation_experiment

router = APIRouter(prefix="/evaluations", tags=["evaluations"])


@router.post("/run", response_model=EvaluationOut)
def run_evaluation(
    payload: EvaluationRunRequest,
    db: Session = Depends(get_db),
    current_user: User | None = Depends(get_optional_user),
) -> EvaluationOut:
    cfg = payload.model_dump()
    result = run_evaluation_experiment(cfg)

    evaluation = Evaluation(
        experiment_name=payload.experiment_name,
        preset_type=payload.preset_type,
        dataset_name=result["dataset_name"],
        dataset_version=result["dataset_version"],
        user_id=current_user.id if current_user else None,
        model_name=payload.model_name,
        config_json=cfg,
        summary_json=result["summary"],
        random_seed=payload.random_seed,
        duration_seconds=result["duration_seconds"],
        status="completed",
    )
    db.add(evaluation)
    db.flush()

    for m in result["metrics"]:
        db.add(
            EvaluationMetric(
                evaluation_id=evaluation.id,
                metric_name=m["metric_name"],
                metric_value=m["metric_value"],
                class_name=m.get("class_name"),
                slice_label=m.get("slice_label"),
            )
        )

    db.commit()
    db.refresh(evaluation)
    return EvaluationOut.model_validate(evaluation)


@router.get("", response_model=list[EvaluationOut])
def list_evaluations(db: Session = Depends(get_db)) -> list[EvaluationOut]:
    rows = db.query(Evaluation).order_by(desc(Evaluation.created_at)).limit(100).all()
    return [EvaluationOut.model_validate(row) for row in rows]


@router.get("/{evaluation_id}", response_model=EvaluationOut)
def get_evaluation(evaluation_id: str, db: Session = Depends(get_db)) -> EvaluationOut:
    ev = db.get(Evaluation, evaluation_id)
    if ev is None:
        raise HTTPException(status_code=404, detail="Evaluation experiment not found.")
    return EvaluationOut.model_validate(ev)


@router.get("/{evaluation_id}/metrics", response_model=list[EvaluationMetricOut])
def get_evaluation_metrics(evaluation_id: str, db: Session = Depends(get_db)) -> list[EvaluationMetricOut]:
    ev = db.get(Evaluation, evaluation_id)
    if ev is None:
        raise HTTPException(status_code=404, detail="Evaluation experiment not found.")
    return [EvaluationMetricOut.model_validate(m) for m in ev.metrics]


@router.post("/compare")
def compare_evaluations(payload: EvaluationCompareRequest, db: Session = Depends(get_db)) -> dict[str, Any]:
    ev_a = db.get(Evaluation, payload.evaluation_a_id)
    ev_b = db.get(Evaluation, payload.evaluation_b_id)
    if ev_a is None or ev_b is None:
        raise HTTPException(status_code=404, detail="One or both evaluation experiments not found.")

    pm_a = (ev_a.summary_json or {}).get("primary_metrics", {})
    pm_b = (ev_b.summary_json or {}).get("primary_metrics", {})

    metric_keys = sorted(set(pm_a.keys()) | set(pm_b.keys()))
    deltas: dict[str, float | None] = {}
    for k in metric_keys:
        va = pm_a.get(k)
        vb = pm_b.get(k)
        if isinstance(va, (int, float)) and isinstance(vb, (int, float)):
            deltas[k] = round(float(vb) - float(va), 4)
        else:
            deltas[k] = None

    return {
        "evaluation_a": EvaluationOut.model_validate(ev_a).model_dump(),
        "evaluation_b": EvaluationOut.model_validate(ev_b).model_dump(),
        "primary_deltas": deltas,
    }


@router.delete("/{evaluation_id}")
def delete_evaluation(evaluation_id: str, db: Session = Depends(get_db)) -> dict[str, str]:
    ev = db.get(Evaluation, evaluation_id)
    if ev is None:
        raise HTTPException(status_code=404, detail="Evaluation experiment not found.")
    db.delete(ev)
    db.commit()
    return {"status": "deleted", "id": evaluation_id}
