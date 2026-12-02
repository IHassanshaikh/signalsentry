from __future__ import annotations

from pathlib import Path
import shutil
import uuid

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
import numpy as np

from app.core.config import UPLOADS_DIR
from app.schemas.analysis import SignalPreviewRequest, SignalPreviewResponse, SignalUploadResponse
from app.services.ingestion import downsample_waveform_arrays, parse_signal_file

router = APIRouter(prefix="/signals", tags=["signals"])


@router.post("/upload", response_model=SignalUploadResponse)
async def upload_signal(
    file: UploadFile = File(...),
    secondary_file: UploadFile | None = File(default=None),
    reference_file: UploadFile | None = File(default=None),
    sampling_rate: float | None = Form(default=None),
    channel_name: str | None = Form(default=None),
) -> SignalUploadResponse:
    if not file.filename:
        raise HTTPException(status_code=400, detail="Uploaded file must have a filename.")

    suffix = Path(file.filename).suffix.lower()
    if suffix not in (".csv", ".txt", ".tsv", ".hea", ".dat", ".zip"):
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type '{suffix}'. Please upload .csv, .txt, .hea+.dat, or .zip.",
        )

    batch_dir = UPLOADS_DIR / str(uuid.uuid4())
    batch_dir.mkdir(parents=True, exist_ok=True)
    safe_name = Path(file.filename).name
    primary_path = batch_dir / safe_name

    with primary_path.open("wb") as out:
        shutil.copyfileobj(file.file, out)

    # Support paired WFDB .hea + .dat upload
    if secondary_file and secondary_file.filename:
        sec_path = batch_dir / Path(secondary_file.filename).name
        with sec_path.open("wb") as out:
            shutil.copyfileobj(secondary_file.file, out)
        if sec_path.suffix.lower() == ".hea":
            primary_path = sec_path

    if primary_path.suffix.lower() == ".dat" and not primary_path.with_suffix(".hea").exists():
        raise HTTPException(
            status_code=400,
            detail="WFDB .dat file requires its matching .hea header file (upload both or a .zip archive).",
        )

    ref_path_str: str | None = None
    if reference_file and reference_file.filename:
        ref_path = batch_dir / f"ref_{Path(reference_file.filename).name}"
        with ref_path.open("wb") as out:
            shutil.copyfileobj(reference_file.file, out)
        ref_path_str = str(ref_path)

    try:
        parsed = parse_signal_file(primary_path, sampling_rate=sampling_rate, channel_name=channel_name)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to parse signal file: {exc}") from exc

    return SignalUploadResponse(
        file_path=str(primary_path),
        original_filename=safe_name,
        detected_channels=parsed.detected_channels,
        selected_channel=parsed.selected_channel,
        inferred_sampling_rate=parsed.sampling_rate,
        needs_sampling_rate=parsed.needs_sampling_rate,
        sample_count=parsed.sample_count,
        duration_seconds=round(parsed.duration_seconds, 3) if parsed.duration_seconds else None,
        format=parsed.file_format,
        validation_notes=parsed.validation_notes,
        reference_file_path=ref_path_str,
    )


@router.post("/preview", response_model=SignalPreviewResponse)
def preview_signal(payload: SignalPreviewRequest) -> SignalPreviewResponse:
    path = Path(payload.file_path)
    if not path.exists():
        raise HTTPException(status_code=404, detail="Uploaded signal file no longer exists on disk.")

    try:
        parsed = parse_signal_file(
            path,
            sampling_rate=payload.sampling_rate,
            channel_name=payload.channel_name,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Unable to preview signal: {exc}") from exc

    fs = parsed.sampling_rate
    times = parsed.times if parsed.times is not None else np.arange(len(parsed.values), dtype=np.float64)
    # Limit initial preview span to 60s max for fast clarity, or full signal if <= 60s
    if fs is not None and len(parsed.values) > int(60 * fs):
        cap = int(60 * fs)
        t_sub = times[:cap]
        v_sub = parsed.values[:cap]
    else:
        t_sub = times
        v_sub = parsed.values

    t_ds, v_ds, _, _, _ = downsample_waveform_arrays(t_sub, v_sub, max_points=payload.max_points)

    return SignalPreviewResponse(
        original_filename=path.name,
        file_path=str(path),
        detected_channels=parsed.detected_channels,
        selected_channel=parsed.selected_channel,
        sampling_rate=fs,
        needs_sampling_rate=parsed.needs_sampling_rate,
        sample_count=parsed.sample_count,
        duration_seconds=round(parsed.duration_seconds, 3) if parsed.duration_seconds else None,
        times=[round(float(x), 4) for x in t_ds],
        values=[round(float(y), 5) for y in v_ds],
        min_value=round(float(np.min(parsed.values)), 5),
        max_value=round(float(np.max(parsed.values)), 5),
        validation_notes=parsed.validation_notes,
    )
