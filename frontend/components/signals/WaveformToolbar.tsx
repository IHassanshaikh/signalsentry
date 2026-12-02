"use client";

import {
  Grid,
  Hand,
  Layers,
  MousePointer2,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Tooltip } from "@/components/ui/Tooltip";
import { cn } from "@/lib/utils";

export function WaveformToolbar({
  duration,
  viewStart,
  viewEnd,
  showRaw,
  onToggleRaw,
  showFiltered,
  onToggleFiltered,
  hasFiltered,
  showOverlays,
  onToggleOverlays,
  showGrid,
  onToggleGrid,
  interactionMode,
  onChangeMode,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  onPresetWindow,
}: {
  duration: number;
  viewStart: number;
  viewEnd: number;
  showRaw: boolean;
  onToggleRaw: () => void;
  showFiltered: boolean;
  onToggleFiltered: () => void;
  hasFiltered: boolean;
  showOverlays: boolean;
  onToggleOverlays: () => void;
  showGrid: boolean;
  onToggleGrid: () => void;
  interactionMode: "select" | "pan";
  onChangeMode: (mode: "select" | "pan") => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  onPresetWindow: (seconds: number) => void;
}) {
  const span = viewEnd - viewStart;

  return (
    <div
      role="toolbar"
      aria-label="Waveform visualization controls"
      className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[#E5EAE6] pb-3"
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <div className="inline-flex rounded-xl border border-[#E5EAE6] bg-[#F6F8F6] p-0.5">
          <Tooltip content="Drag across waveform to zoom in, or click shaded spans to inspect artifact evidence" side="bottom" align="left">
            <button
              type="button"
              aria-pressed={interactionMode === "select"}
              onClick={() => onChangeMode("select")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition",
                interactionMode === "select"
                  ? "border border-[#E5EAE6] bg-white text-[#187C69]"
                  : "text-[#55625B] hover:text-[#1C2925]"
              )}
            >
              <MousePointer2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Inspect</span>
            </button>
          </Tooltip>
          <Tooltip content="Drag horizontally to scroll through time" side="bottom">
            <button
              type="button"
              aria-pressed={interactionMode === "pan"}
              onClick={() => onChangeMode("pan")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition",
                interactionMode === "pan"
                  ? "border border-[#E5EAE6] bg-white text-[#187C69]"
                  : "text-[#55625B] hover:text-[#1C2925]"
              )}
            >
              <Hand className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Pan</span>
            </button>
          </Tooltip>
        </div>

        <Tooltip content="Zoom in (narrow time window)" side="bottom">
          <button
            type="button"
            onClick={onZoomIn}
            aria-label="Zoom in waveform"
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[#E5EAE6] bg-white text-[#3B4942] hover:bg-[#F6F8F6]"
          >
            <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </Tooltip>
        <Tooltip content="Zoom out (widen time window)" side="bottom">
          <button
            type="button"
            onClick={onZoomOut}
            aria-label="Zoom out waveform"
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[#E5EAE6] bg-white text-[#3B4942] hover:bg-[#F6F8F6]"
          >
            <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </Tooltip>
        <Tooltip content="Reset viewport to full recording duration" side="bottom">
          <button
            type="button"
            onClick={onResetZoom}
            aria-label="Reset zoom to full recording"
            className="inline-flex h-8 items-center gap-1 rounded-xl border border-[#E5EAE6] bg-white px-2.5 text-xs font-medium text-[#3B4942] hover:bg-[#F6F8F6]"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span>Full</span>
          </button>
        </Tooltip>

        <div className="hidden items-center gap-1 pl-1 sm:flex">
          {[5, 10, 20].map(
            (sec) =>
              duration > sec && (
                <Tooltip key={sec} content={`Focus ${sec}-second window`} side="bottom">
                  <button
                    type="button"
                    onClick={() => onPresetWindow(sec)}
                    className={cn(
                      "rounded-lg border px-2 py-1 font-mono text-[11px] tabular-nums transition",
                      Math.abs(span - sec) < 0.6
                        ? "border-[#187C69] bg-[#E5F3ED] text-[#187C69]"
                        : "border-[#E5EAE6] bg-white text-[#55625B] hover:text-[#1C2925]"
                    )}
                  >
                    {sec}s
                  </button>
                </Tooltip>
              )
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <Tooltip content="Toggle untouched original recording trace (ink)" side="bottom">
          <button
            type="button"
            aria-pressed={showRaw}
            onClick={onToggleRaw}
            className={cn(
              "rounded-xl border px-2.5 py-1 text-xs font-medium transition",
              showRaw
                ? "border-[#1C2925] bg-[#1C2925] text-white"
                : "border-[#E5EAE6] bg-white text-[#55625B]"
            )}
          >
            Raw
          </button>
        </Tooltip>
        {hasFiltered && (
          <Tooltip content="Toggle 0.5–40 Hz bandpass preprocessed copy (sage)" side="bottom">
            <button
              type="button"
              aria-pressed={showFiltered}
              onClick={onToggleFiltered}
              className={cn(
                "rounded-xl border px-2.5 py-1 text-xs font-medium transition",
                showFiltered
                  ? "border-[#187C69] bg-[#E5F3ED] text-[#187C69]"
                  : "border-[#E5EAE6] bg-white text-[#55625B]"
              )}
            >
              Filtered
            </button>
          </Tooltip>
        )}
        <Tooltip content="Show/hide Clean (green), Degraded (amber), Unreliable (red) shading" side="bottom">
          <button
            type="button"
            aria-pressed={showOverlays}
            onClick={onToggleOverlays}
            className={cn(
              "inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-xs font-medium transition",
              showOverlays
                ? "border-[#187C69] bg-[#E5F3ED] text-[#187C69]"
                : "border-[#E5EAE6] bg-white text-[#55625B]"
            )}
          >
            <Layers className="h-3 w-3" aria-hidden="true" />
            <span>Overlays</span>
          </button>
        </Tooltip>
        <Tooltip content="Toggle clinical ECG background grid" side="bottom" align="right">
          <button
            type="button"
            aria-pressed={showGrid}
            aria-label="Toggle ECG grid"
            onClick={onToggleGrid}
            className={cn(
              "inline-flex h-7 w-7 items-center justify-center rounded-xl border transition",
              showGrid
                ? "border-[#187C69] bg-[#E5F3ED] text-[#187C69]"
                : "border-[#E5EAE6] bg-white text-[#55625B]"
            )}
          >
            <Grid className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </Tooltip>
      </div>
    </div>
  );
}
