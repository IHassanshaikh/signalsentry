"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ArtifactEvent, SegmentItem, WaveformData } from "@/lib/types";
import { QualityStatusBadge } from "./QualityStatusBadge";

interface ECGWaveformProps {
  waveform: WaveformData;
  segments?: SegmentItem[];
  artifacts?: ArtifactEvent[];
  viewStart: number;
  viewEnd: number;
  onViewportChange?: (start: number, end: number) => void;
  onArtifactClick?: (artifact: ArtifactEvent) => void;
  showRaw?: boolean;
  showFiltered?: boolean;
  showReference?: boolean;
  showOverlays?: boolean;
  showGrid?: boolean;
  interactionMode?: "select" | "pan";
  height?: number;
  selectedArtifactId?: string | null;
}

const ARTIFACT_FRIENDLY: Record<string, string> = {
  baseline_wander: "Baseline wander",
  high_freq_noise: "High-frequency noise",
  powerline_interference: "Powerline interference",
  clipping: "Clipping",
  flatline: "Flatline",
  transient_artifact: "Transient artifact",
};

export function ECGWaveform({
  waveform,
  segments = [],
  artifacts = [],
  viewStart,
  viewEnd,
  onViewportChange,
  onArtifactClick,
  showRaw = true,
  showFiltered = true,
  showReference = false,
  showOverlays = true,
  showGrid = true,
  interactionMode = "select",
  height = 360,
  selectedArtifactId = null,
}: ECGWaveformProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(800);
  const [hoverInfo, setHoverInfo] = useState<{
    time: number;
    rawVal?: number;
    filtVal?: number;
    seg?: SegmentItem;
  } | null>(null);
  const [dragState, setDragState] = useState<{
    active: boolean;
    startX: number;
    currX: number;
    initialViewStart: number;
    initialViewEnd: number;
  } | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 100) {
          setWidth(Math.floor(entry.contentRect.width));
        }
      }
    });
    ro.observe(el);
    setWidth(Math.floor(el.clientWidth || 800));
    return () => ro.disconnect();
  }, []);

  const pad = useMemo(() => ({ left: 52, right: 16, top: 20, bottom: 30 }), []);

  // Compute y-bounds strictly from visible samples so zoomed regions render cleanly
  const yBounds = useMemo(() => {
    const { times, raw, filtered, reference } = waveform;
    let ymin = Infinity;
    let ymax = -Infinity;
    for (let i = 0; i < times.length; i++) {
      const t = times[i];
      if (t < viewStart || t > viewEnd) continue;
      if (showRaw && i < raw.length) {
        if (raw[i] < ymin) ymin = raw[i];
        if (raw[i] > ymax) ymax = raw[i];
      }
      if (showFiltered && filtered && i < filtered.length) {
        if (filtered[i] < ymin) ymin = filtered[i];
        if (filtered[i] > ymax) ymax = filtered[i];
      }
      if (showReference && reference && i < reference.length) {
        if (reference[i] < ymin) ymin = reference[i];
        if (reference[i] > ymax) ymax = reference[i];
      }
    }
    if (!Number.isFinite(ymin) || !Number.isFinite(ymax)) {
      ymin = -1.0;
      ymax = 1.5;
    }
    if (Math.abs(ymax - ymin) < 0.05) {
      const mid = 0.5 * (ymax + ymin);
      ymin = mid - 0.25;
      ymax = mid + 0.25;
    }
    const margin = 0.12 * (ymax - ymin);
    return { ymin: ymin - margin, ymax: ymax + margin };
  }, [waveform, viewStart, viewEnd, showRaw, showFiltered, showReference]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);

    const plotW = Math.max(40, width - pad.left - pad.right);
    const plotH = Math.max(40, height - pad.top - pad.bottom);
    const spanT = Math.max(0.1, viewEnd - viewStart);
    const spanY = Math.max(1e-6, yBounds.ymax - yBounds.ymin);

    const xOf = (t: number) => pad.left + ((t - viewStart) / spanT) * plotW;
    const yOf = (v: number) => pad.top + (1 - (v - yBounds.ymin) / spanY) * plotH;

    // Surface background
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, width, height);

    // Subtle clinical ECG background grid
    if (showGrid) {
      const minorCols = 25;
      const minorRows = 10;
      ctx.lineWidth = 0.6;
      for (let c = 0; c <= minorCols; c++) {
        const x = pad.left + (c / minorCols) * plotW;
        ctx.strokeStyle = c % 5 === 0 ? "#E3EAE5" : "#F2F5F3";
        ctx.beginPath();
        ctx.moveTo(x, pad.top);
        ctx.lineTo(x, pad.top + plotH);
        ctx.stroke();
      }
      for (let r = 0; r <= minorRows; r++) {
        const y = pad.top + (r / minorRows) * plotH;
        ctx.strokeStyle = r % 2 === 0 ? "#E3EAE5" : "#F2F5F3";
        ctx.beginPath();
        ctx.moveTo(pad.left, y);
        ctx.lineTo(pad.left + plotW, y);
        ctx.stroke();
      }
    }

    // Clip drawing inside plot rect
    ctx.save();
    ctx.beginPath();
    ctx.rect(pad.left, pad.top, plotW, plotH);
    ctx.clip();

    // Segment quality background overlays & top strip
    if (showOverlays && segments.length > 0) {
      for (const seg of segments) {
        if (seg.end_time < viewStart || seg.start_time > viewEnd) continue;
        const x0 = Math.max(pad.left, xOf(seg.start_time));
        const x1 = Math.min(pad.left + plotW, xOf(seg.end_time));
        if (x1 <= x0) continue;

        if (seg.quality_status === "Unreliable") {
          ctx.fillStyle = "rgba(215, 91, 89, 0.13)";
          ctx.fillRect(x0, pad.top, x1 - x0, plotH);
          ctx.fillStyle = "#D75B59";
          ctx.fillRect(x0, pad.top, x1 - x0, 3);
        } else if (seg.quality_status === "Degraded") {
          ctx.fillStyle = "rgba(217, 138, 55, 0.11)";
          ctx.fillRect(x0, pad.top, x1 - x0, plotH);
          ctx.fillStyle = "#D98A37";
          ctx.fillRect(x0, pad.top, x1 - x0, 3);
        } else {
          ctx.fillStyle = "rgba(39, 138, 106, 0.035)";
          ctx.fillRect(x0, pad.top, x1 - x0, plotH);
          ctx.fillStyle = "rgba(39, 138, 106, 0.65)";
          ctx.fillRect(x0, pad.top, x1 - x0, 2);
        }
      }
    }

    // Selected artifact highlight border
    if (showOverlays && selectedArtifactId) {
      const sel = artifacts.find((a) => a.id === selectedArtifactId);
      if (sel && sel.end_time >= viewStart && sel.start_time <= viewEnd) {
        const x0 = xOf(sel.start_time);
        const x1 = xOf(sel.end_time);
        ctx.strokeStyle = "#187C69";
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(x0, pad.top + 3, Math.max(4, x1 - x0), plotH - 4);
        ctx.setLineDash([]);
      }
    }

    // Zero baseline line
    if (yBounds.ymin < 0 && yBounds.ymax > 0) {
      const zy = yOf(0);
      ctx.strokeStyle = "#D6DFD8";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pad.left, zy);
      ctx.lineTo(pad.left + plotW, zy);
      ctx.stroke();
    }

    const drawSeries = (values: number[], color: string, lineWidth: number, dashed = false) => {
      const { times } = waveform;
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.lineJoin = "round";
      ctx.setLineDash(dashed ? [5, 4] : []);
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < times.length; i++) {
        const t = times[i];
        if (t < viewStart - 0.5 || t > viewEnd + 0.5) continue;
        const x = xOf(t);
        const y = yOf(values[i]);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
      ctx.setLineDash([]);
    };

    if (showReference && waveform.reference) {
      drawSeries(waveform.reference, "#627D98", 1.2, true);
    }
    if (showRaw) {
      drawSeries(waveform.raw, showFiltered && waveform.filtered ? "rgba(28, 41, 37, 0.72)" : "#1C2925", 1.35);
    }
    if (showFiltered && waveform.filtered) {
      drawSeries(waveform.filtered, "#187C69", 1.6);
    }

    // Drag selection overlay
    if (dragState?.active && interactionMode === "select") {
      const xA = Math.max(pad.left, Math.min(dragState.startX, dragState.currX));
      const xB = Math.min(pad.left + plotW, Math.max(dragState.startX, dragState.currX));
      ctx.fillStyle = "rgba(24, 124, 105, 0.14)";
      ctx.fillRect(xA, pad.top, xB - xA, plotH);
      ctx.strokeStyle = "#187C69";
      ctx.lineWidth = 1;
      ctx.strokeRect(xA, pad.top, xB - xA, plotH);
    }

    // Hover crosshair
    if (hoverInfo) {
      const hx = xOf(hoverInfo.time);
      if (hx >= pad.left && hx <= pad.left + plotW) {
        ctx.strokeStyle = "rgba(28, 41, 37, 0.35)";
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(hx, pad.top);
        ctx.lineTo(hx, pad.top + plotH);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    ctx.restore(); // end plot clip

    // Axes border
    ctx.strokeStyle = "#D6DFD8";
    ctx.lineWidth = 1;
    ctx.strokeRect(pad.left, pad.top, plotW, plotH);

    // Y-axis tick labels
    ctx.fillStyle = "#77827C";
    ctx.font = "11px ui-monospace, SFMono-Regular, monospace";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    const yTicks = 4;
    for (let i = 0; i <= yTicks; i++) {
      const v = yBounds.ymin + (i / yTicks) * spanY;
      const py = yOf(v);
      ctx.fillText(v.toFixed(2), pad.left - 7, py);
    }

    // X-axis tick labels
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    const xTicks = Math.min(8, Math.max(4, Math.floor(plotW / 95)));
    for (let i = 0; i <= xTicks; i++) {
      const t = viewStart + (i / xTicks) * spanT;
      const px = xOf(t);
      ctx.fillText(`${t.toFixed(1)}s`, px, pad.top + plotH + 8);
    }

    ctx.restore();
  }, [
    waveform,
    segments,
    artifacts,
    viewStart,
    viewEnd,
    width,
    height,
    pad,
    yBounds,
    showRaw,
    showFiltered,
    showReference,
    showOverlays,
    showGrid,
    hoverInfo,
    dragState,
    interactionMode,
    selectedArtifactId,
  ]);

  function clientXToTime(clientX: number): number {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return viewStart;
    const plotW = Math.max(40, width - pad.left - pad.right);
    const relX = Math.max(0, Math.min(plotW, clientX - rect.left - pad.left));
    return viewStart + (relX / plotW) * (viewEnd - viewStart);
  }

  function findNearestSample(targetTime: number) {
    const { times, raw, filtered } = waveform;
    if (!times.length) return null;
    let lo = 0;
    let hi = times.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (times[mid] < targetTime) lo = mid + 1;
      else hi = mid;
    }
    const idx = Math.max(0, Math.min(times.length - 1, lo));
    const seg = segments.find((s) => targetTime >= s.start_time && targetTime <= s.end_time);
    return {
      time: times[idx],
      rawVal: raw[idx],
      filtVal: filtered?.[idx],
      seg,
    };
  }

  function handleMouseDown(e: React.MouseEvent<HTMLCanvasElement>) {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = e.clientX - rect.left;
    setDragState({
      active: true,
      startX: x,
      currX: x,
      initialViewStart: viewStart,
      initialViewEnd: viewEnd,
    });
  }

  function handleMouseMove(e: React.MouseEvent<HTMLCanvasElement>) {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const t = clientXToTime(e.clientX);
    setHoverInfo(findNearestSample(t));

    if (!dragState?.active) return;
    const currX = e.clientX - rect.left;
    setDragState((prev) => (prev ? { ...prev, currX } : null));

    if (interactionMode === "pan" && onViewportChange) {
      const plotW = Math.max(40, width - pad.left - pad.right);
      const span = dragState.initialViewEnd - dragState.initialViewStart;
      const dt = -((currX - dragState.startX) / plotW) * span;
      let nextStart = dragState.initialViewStart + dt;
      let nextEnd = dragState.initialViewEnd + dt;
      if (nextStart < 0) {
        nextEnd -= nextStart;
        nextStart = 0;
      }
      if (nextEnd > waveform.duration_seconds) {
        const overflow = nextEnd - waveform.duration_seconds;
        nextStart = Math.max(0, nextStart - overflow);
        nextEnd = waveform.duration_seconds;
      }
      onViewportChange(Number(nextStart.toFixed(3)), Number(nextEnd.toFixed(3)));
    }
  }

  function handleMouseUp(e: React.MouseEvent<HTMLCanvasElement>) {
    if (!dragState?.active) return;
    const deltaPx = Math.abs(dragState.currX - dragState.startX);

    if (interactionMode === "select" && deltaPx >= 14 && onViewportChange) {
      const tA = clientXToTime((canvasRef.current?.getBoundingClientRect().left || 0) + dragState.startX);
      const tB = clientXToTime(e.clientX);
      const nextS = Math.max(0, Math.min(tA, tB));
      const nextE = Math.min(waveform.duration_seconds, Math.max(tA, tB));
      if (nextE - nextS >= 0.4) {
        onViewportChange(Number(nextS.toFixed(2)), Number(nextE.toFixed(2)));
      }
    } else if (deltaPx < 6 && onArtifactClick) {
      const clickT = clientXToTime(e.clientX);
      const hit = artifacts.find((a) => clickT >= a.start_time && clickT <= a.end_time);
      if (hit) onArtifactClick(hit);
    }

    setDragState(null);
  }

  function handleWheel(e: React.WheelEvent<HTMLCanvasElement>) {
    if (!onViewportChange) return;
    e.preventDefault();
    const span = viewEnd - viewStart;
    const factor = e.deltaY > 0 ? 1.25 : 0.78;
    const nextSpan = Math.min(waveform.duration_seconds, Math.max(1.5, span * factor));
    const cursorT = clientXToTime(e.clientX);
    const ratio = (cursorT - viewStart) / Math.max(0.1, span);
    let nextStart = cursorT - ratio * nextSpan;
    let nextEnd = nextStart + nextSpan;
    if (nextStart < 0) {
      nextEnd -= nextStart;
      nextStart = 0;
    }
    if (nextEnd > waveform.duration_seconds) {
      nextStart = Math.max(0, waveform.duration_seconds - nextSpan);
      nextEnd = waveform.duration_seconds;
    }
    onViewportChange(Number(nextStart.toFixed(2)), Number(nextEnd.toFixed(2)));
  }

  return (
    <div ref={containerRef} className="w-full">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3 text-[#77827C]">
          {showRaw && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-3.5 bg-[#1C2925]" />
              <span>Raw signal</span>
            </span>
          )}
          {showFiltered && waveform.filtered && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-3.5 bg-[#187C69]" />
              <span>Filtered (0.5–40 Hz)</span>
            </span>
          )}
          {showReference && waveform.reference && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-3.5 border-t border-dashed border-[#627D98]" />
              <span>Reference clean</span>
            </span>
          )}
          {showOverlays && (
            <span className="inline-flex items-center gap-2 border-l border-[#E5EAE6] pl-3">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-sm bg-[#278A6A]" /> Clean
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-sm bg-[#D98A37]" /> Degraded
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-sm bg-[#D75B59]" /> Unreliable
              </span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums text-[#54615B]">
          {hoverInfo ? (
            <>
              <span>t={hoverInfo.time.toFixed(2)}s</span>
              {showRaw && hoverInfo.rawVal !== undefined && (
                <span>Raw:{hoverInfo.rawVal.toFixed(3)}</span>
              )}
              {showFiltered && hoverInfo.filtVal !== undefined && (
                <span className="text-[#187C69]">Filt:{hoverInfo.filtVal.toFixed(3)}</span>
              )}
              {hoverInfo.seg && <QualityStatusBadge status={hoverInfo.seg.quality_status} />}
            </>
          ) : (
            <span>
              Window {viewStart.toFixed(1)}s–{viewEnd.toFixed(1)}s ({waveform.returned_points} pts
              {waveform.downsampled ? ", min-max envelope" : ""})
            </span>
          )}
        </div>
      </div>

      <canvas
        ref={canvasRef}
        style={{ width: "100%", height }}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={() => {
          setHoverInfo(null);
          setDragState(null);
        }}
        onWheel={handleWheel}
        className={`block rounded-xl border border-[#E5EAE6] bg-white ${
          interactionMode === "pan" ? "cursor-grab active:cursor-grabbing" : "cursor-crosshair"
        }`}
      />
      <p className="mt-1.5 text-[11px] text-[#77827C]">
        {interactionMode === "select"
          ? "Drag horizontally to zoom into a region, scroll wheel to zoom at cursor, or click a shaded segment to inspect artifact evidence."
          : "Drag horizontally to pan across the recording, or scroll wheel to zoom."}
        {artifacts.length > 0 && ` (${artifacts.length} flagged events; click shaded zones for details)`}
      </p>
    </div>
  );
}

export function ArtifactPopoverBar({
  artifact,
  onClear,
}: {
  artifact: ArtifactEvent | null;
  onClear: () => void;
}) {
  if (!artifact) return null;
  const label = ARTIFACT_FRIENDLY[artifact.artifact_type] || artifact.artifact_type;
  const ev = artifact.evidence_json || {};
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E5EAE6] bg-[#F6F8F6] px-4 py-2.5 text-xs">
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="rounded-md bg-white px-2 py-0.5 font-mono text-[11px] font-medium text-[#1C2925] border border-[#E5EAE6] tabular-nums">
          {artifact.start_time.toFixed(1)}s–{artifact.end_time.toFixed(1)}s
        </span>
        <span className="font-semibold text-[#1C2925]">{label}</span>
        <span className="text-[#77827C]">Severity: {artifact.severity}</span>
        <span className="text-[#54615B]">— {String(ev.summary || ev.explanation || "Threshold exceeded")}</span>
      </div>
      <button
        type="button"
        onClick={onClear}
        className="text-[11px] font-medium text-[#187C69] hover:underline"
      >
        Dismiss
      </button>
    </div>
  );
}
