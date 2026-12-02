from __future__ import annotations

from fastapi import APIRouter

from app.core.config import APP_NAME, APP_VERSION, DB_PATH, ENGINE_VERSION

router = APIRouter(tags=["health"])


@router.get("/health")
def health_check() -> dict[str, str]:
    return {
        "status": "ok",
        "service": APP_NAME,
        "version": APP_VERSION,
        "engine_version": ENGINE_VERSION,
        "database": str(DB_PATH),
    }
