from __future__ import annotations

from typing import TYPE_CHECKING, Any
import uuid

from sqlalchemy import Float, ForeignKey, JSON, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base

if TYPE_CHECKING:
    from app.models.analysis import Analysis
    from app.models.segment import Segment


class Artifact(Base):
    """Stores a localized signal artifact event detected during analysis."""

    __tablename__ = "artifacts"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    analysis_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("analyses.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    segment_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey("segments.id", ondelete="CASCADE"),
        index=True,
        nullable=True,
    )
    artifact_type: Mapped[str] = mapped_column(String(64), nullable=False)
    severity: Mapped[str] = mapped_column(String(32), nullable=False)
    start_time: Mapped[float] = mapped_column(Float, nullable=False)
    end_time: Mapped[float] = mapped_column(Float, nullable=False)
    evidence_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)

    analysis: Mapped[Analysis] = relationship("Analysis", back_populates="artifacts")
    segment: Mapped[Segment | None] = relationship("Segment", back_populates="artifacts")
