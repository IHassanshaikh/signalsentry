from __future__ import annotations

from datetime import datetime, timezone
from typing import TYPE_CHECKING, Any
import uuid

from sqlalchemy import DateTime, Float, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

if TYPE_CHECKING:
    from app.models.artifact import Artifact
    from app.models.segment import Segment


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Analysis(Base):
    """Represents one physiological signal quality analysis run."""

    __tablename__ = "analyses"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    original_filename: Mapped[str] = mapped_column(String(255), nullable=False)
    file_path: Mapped[str] = mapped_column(Text, nullable=False)
    raw_data_path: Mapped[str | None] = mapped_column(Text, nullable=True)
    filtered_data_path: Mapped[str | None] = mapped_column(Text, nullable=True)
    reference_file_path: Mapped[str | None] = mapped_column(Text, nullable=True)
    channel_name: Mapped[str] = mapped_column(String(100), nullable=False, default="ECG")
    dataset_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    user_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    sampling_rate: Mapped[float] = mapped_column(Float, nullable=False)
    duration_seconds: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    sample_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    overall_score: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    overall_status: Mapped[str] = mapped_column(String(32), nullable=False, default="Pending")
    clean_pct: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    degraded_pct: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    unreliable_pct: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="queued")
    current_stage: Mapped[str] = mapped_column(String(64), nullable=False, default="reading_signal")
    stage_progress_json: Mapped[list[dict[str, Any]]] = mapped_column(JSON, nullable=False, default=list)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    config_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    summary_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utc_now, nullable=False)

    segments: Mapped[list[Segment]] = relationship(
        "Segment",
        back_populates="analysis",
        cascade="all, delete-orphan",
        order_by="Segment.segment_index",
    )
    artifacts: Mapped[list[Artifact]] = relationship(
        "Artifact",
        back_populates="analysis",
        cascade="all, delete-orphan",
        order_by="Artifact.start_time",
    )
