from __future__ import annotations

from pathlib import Path
import shutil
from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.config import (
    APP_VERSION,
    DATA_DIR,
    DB_PATH,
    DEFAULT_SETTINGS,
    ENGINE_VERSION,
    EXPORTS_DIR,
    GITHUB_URL,
    PROCESSED_DIR,
    UPLOADS_DIR,
)
from app.core.database import get_db
from app.models.analysis import Analysis
from app.models.evaluation import Evaluation
from app.models.setting import Setting
from app.schemas.evaluation import SettingsUpdateRequest

router = APIRouter(prefix="/settings", tags=["settings"])


def _folder_size_bytes(path: Path) -> int:
    if not path.exists():
        return 0
    return sum(p.stat().st_size for p in path.rglob("*") if p.is_file())


@router.get("")
def get_settings(db: Session = Depends(get_db)) -> dict[str, Any]:
    rows = {row.key: row.value_json for row in db.query(Setting).all()}
    analysis_defaults = rows.get("analysis_defaults", DEFAULT_SETTINGS["analysis_defaults"])
    workspace_profile = rows.get("workspace_profile", DEFAULT_SETTINGS["workspace_profile"])

    uploads_bytes = _folder_size_bytes(UPLOADS_DIR)
    processed_bytes = _folder_size_bytes(PROCESSED_DIR)
    exports_bytes = _folder_size_bytes(EXPORTS_DIR)
    db_bytes = DB_PATH.stat().st_size if DB_PATH.exists() else 0

    return {
        "analysis_defaults": analysis_defaults,
        "workspace_profile": workspace_profile,
        "storage": {
            "data_dir": str(DATA_DIR),
            "database_path": str(DB_PATH),
            "uploads_dir": str(UPLOADS_DIR),
            "uploads_bytes": uploads_bytes,
            "processed_bytes": processed_bytes,
            "exports_bytes": exports_bytes,
            "database_bytes": db_bytes,
            "total_bytes": uploads_bytes + processed_bytes + exports_bytes + db_bytes,
        },
        "about": {
            "app_version": APP_VERSION,
            "engine_version": ENGINE_VERSION,
            "github_url": GITHUB_URL,
            "dataset_attribution": [
                "MIT-BIH Arrhythmia Database (Moody & Mark, 2001, PhysioNet, ODC-BY 1.0)",
                "MIT-BIH Noise Stress Test Database (Moody, Muldrow & Mark, 1984, PhysioNet, ODC-BY 1.0)",
            ],
        },
    }


@router.put("")
def update_settings(payload: SettingsUpdateRequest, db: Session = Depends(get_db)) -> dict[str, Any]:
    if payload.analysis_defaults is not None:
        row = db.get(Setting, "analysis_defaults")
        if row is None:
            db.add(Setting(key="analysis_defaults", value_json=payload.analysis_defaults))
        else:
            row.value_json = {**row.value_json, **payload.analysis_defaults}
    if payload.workspace_profile is not None:
        row = db.get(Setting, "workspace_profile")
        if row is None:
            db.add(Setting(key="workspace_profile", value_json=payload.workspace_profile))
        else:
            row.value_json = {**row.value_json, **payload.workspace_profile}
    db.commit()
    return get_settings(db)


@router.post("/clear-data")
def clear_local_data(db: Session = Depends(get_db)) -> dict[str, str]:
    db.query(Analysis).delete()
    db.query(Evaluation).delete()
    db.commit()

    for directory in (UPLOADS_DIR, PROCESSED_DIR, EXPORTS_DIR):
        if directory.exists():
            for child in directory.iterdir():
                if child.name == ".gitkeep":
                    continue
                if child.is_dir():
                    shutil.rmtree(child, ignore_errors=True)
                else:
                    child.unlink(missing_ok=True)
    return {"status": "cleared"}
