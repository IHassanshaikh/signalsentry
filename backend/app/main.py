from __future__ import annotations

from contextlib import asynccontextmanager
from collections.abc import AsyncIterator

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import analyses, auth, datasets, evaluations, exports, health, settings, signals
from app.core.config import APP_NAME, APP_VERSION, ensure_directories
from app.core.database import init_db


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    ensure_directories()
    init_db()
    yield


app = FastAPI(
    title=f"{APP_NAME} API",
    version=APP_VERSION,
    description="Local-first physiological signal quality & reliability analysis API.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health.router, prefix="/api")
app.include_router(auth.router, prefix="/api")
app.include_router(signals.router, prefix="/api")
app.include_router(analyses.router, prefix="/api")
app.include_router(datasets.router, prefix="/api")
app.include_router(evaluations.router, prefix="/api")
app.include_router(exports.router, prefix="/api")
app.include_router(settings.router, prefix="/api")
