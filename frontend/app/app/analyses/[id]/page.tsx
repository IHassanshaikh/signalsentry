"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { PageContainer, WorkspaceHeader } from "@/components/layout/WorkspaceHeader";
import { ArtifactCard } from "@/components/signals/ArtifactCard";
import { ArtifactPopoverBar, ECGWaveform } from "@/components/signals/ECGWaveform";
import { QualityScoreCard } from "@/components/signals/QualityScoreCard";
import { ReliabilityGate } from "@/components/signals/ReliabilityGate";
import { SegmentTable } from "@/components/signals/SegmentTable";
import { SegmentTimeline } from "@/components/signals/SegmentTimeline";
import { SignalRangeSelector } from "@/components/signals/SignalRangeSelector";
import { WaveformToolbar } from "@/components/signals/WaveformToolbar";
import { Card } from "@/components/ui/Card";
import { ExportMenu } from "@/components/ui/ExportMenu";
import { ErrorState, LoadingState } from "@/components/ui/States";
import { HelpTip, Tooltip } from "@/components/ui/Tooltip";
import { api } from "@/lib/api";
import type {
  AnalysisItem,
  ArtifactEvent,
  SegmentItem,
  WaveformData,
} from "@/lib/types";
import { formatDuration, formatRelativeDate } from "@/lib/utils";

export default function AnalysisResultsPage() {
  const params = useParams<{ id: string }>();
  const analysisId = params?.id;

  const [analysis, setAnalysis] = useState<AnalysisItem | null>(null);
  const [segments, setSegments] = useState<SegmentItem[]>([]);
  const [artifacts, setArtifacts] = useState<ArtifactEvent[]>([]);
  const [waveform, setWaveform] = useState<WaveformData | null>(null);

  const [viewStart, setViewStart] = useState(0);
  const [viewEnd, setViewEnd] = useState(10);
  const [showRaw, setShowRaw] = useState(true);
  const [showFiltered, setShowFiltered] = useState(true);
  const [showOverlays, setShowOverlays] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [interactionMode, setInteractionMode] = useState<"select" | "pan">("select");

  const [selectedArtifact, setSelectedArtifact] = useState<ArtifactEvent | null>(null);
  const [activeSegmentId, setActiveSegmentId] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [rerunning, setRerunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    if (!analysisId) return;
    try {
      setLoading(true);
      setError(null);
      const [a, segs, arts, wf] = await Promise.all([
        api.getAnalysis(analysisId),
        api.getSegments(analysisId),
        api.getArtifacts(analysisId),
        api.getWaveform(analysisId, { max_points: 3200, include_filtered: true, include_reference: true }),
      ]);
      setAnalysis(a);
      setSegments(segs);
      setArtifacts(arts);
      setWaveform(wf);
      setViewStart(0);
      setViewEnd(wf.duration_seconds);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load analysis");
    } finally {
      setLoading(false);
    }
  }, [analysisId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const wfDuration = waveform?.duration_seconds;
  const wfDownsampled = waveform?.downsampled;
  const wfStart = waveform?.start_time ?? 0;
  const wfEnd = waveform?.end_time ?? 0;

  // Refetch higher-resolution slice when zoomed closely into long recordings
  useEffect(() => {
    if (!analysisId || wfDuration === undefined) return;
    if (!wfDownsampled && viewStart >= wfStart && viewEnd <= wfEnd) {
      return;
    }
    const timer = setTimeout(() => {
      api
        .getWaveform(analysisId, {
          start: Math.max(0, viewStart - 1),
          end: Math.min(wfDuration, viewEnd + 1),
          max_points: 3600,
          include_filtered: true,
          include_reference: true,
        })
        .then(setWaveform)
        .catch(() => {});
    }, 180);
    return () => clearTimeout(timer);
  }, [analysisId, viewStart, viewEnd, wfDuration, wfDownsampled, wfStart, wfEnd]);

  async function handleRerun() {
    if (!analysis) return;
    try {
      setRerunning(true);
      await api.rerunAnalysis(analysis.id, analysis.config_json);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Re-run failed");
    } finally {
      setRerunning(false);
    }
  }

  function focusRange(start: number, end: number) {
    if (!analysis) return;
    const clampedS = Math.max(0, start);
    const clampedE = Math.min(analysis.duration_seconds, Math.max(clampedS + 1.5, end));
    setViewStart(Number(clampedS.toFixed(2)));
    setViewEnd(Number(clampedE.toFixed(2)));
  }

  function handleZoomIn() {
    const span = viewEnd - viewStart;
    const nextSpan = Math.max(1.5, span * 0.65);
    const center = 0.5 * (viewStart + viewEnd);
    focusRange(center - 0.5 * nextSpan, center + 0.5 * nextSpan);
  }

  function handleZoomOut() {
    if (!analysis) return;
    const span = viewEnd - viewStart;
    const nextSpan = Math.min(analysis.duration_seconds, span * 1.5);
    const center = 0.5 * (viewStart + viewEnd);
    let s = center - 0.5 * nextSpan;
    let e = center + 0.5 * nextSpan;
    if (s < 0) {
      e = Math.min(analysis.duration_seconds, e - s);
      s = 0;
    }
    if (e > analysis.duration_seconds) {
      s = Math.max(0, s - (e - analysis.duration_seconds));
      e = analysis.duration_seconds;
    }
    focusRange(s, e);
  }

  if (loading) {
    return (
      <PageContainer>
        <LoadingState label="Loading waveform, segment scores, and artifact evidence…" />
      </PageContainer>
    );
  }

  if (error || !analysis || !waveform) {
    return (
      <PageContainer>
        <ErrorState message={error || "Analysis record unavailable."} onRetry={loadAll} />
      </PageContainer>
    );
  }

  const rollup = analysis.summary_json?.artifact_rollup || {};
  const artifactCards = Object.values(rollup);
  const timelineBlocks = analysis.summary_json?.timeline_blocks || [];
  const refMetrics = analysis.summary_json?.reference_metrics;

  return (
    <PageContainer className="space-y-6">
      {/* A. Header */}
      <WorkspaceHeader
        breadcrumbs={[
          { label: "Overview", href: "/app" },
          { label: "Analyses", href: "/app/analyses" },
          { label: analysis.name },
        ]}
        title={analysis.name}
        description={`${analysis.original_filename} · Channel ${analysis.channel_name} · ${analysis.sampling_rate} Hz · ${formatDuration(analysis.duration_seconds)} (${analysis.sample_count.toLocaleString()} samples) · ${formatRelativeDate(analysis.created_at)}`}
        actions={
          <>
            <Tooltip content="Re-compute quality scores using current configuration" side="bottom">
              <button
                type="button"
                disabled={rerunning}
                onClick={handleRerun}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5EAE6] bg-white px-3.5 py-2 text-xs font-medium text-[#1C2925] transition hover:bg-[#F6F8F6] disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 text-[#187C69] ${rerunning ? "animate-spin" : ""}`} aria-hidden="true" />
                <span>{rerunning ? "Re-running…" : "Re-run analysis"}</span>
              </button>
            </Tooltip>
            <ExportMenu targetId={analysis.id} kind="analysis" label="Download report" />
          </>
        }
      />

      {/* B. Overall reliability score */}
      <QualityScoreCard analysis={analysis} />

      {refMetrics?.available && (
        <div className="grid gap-3 rounded-2xl border border-[#CBE3D8] bg-[#E5F3ED]/50 p-4 text-xs sm:grid-cols-4">
          <div>
            <span className="text-[#77827C]">Reference SNR (Raw)</span>
            <p className="mt-0.5 font-mono font-semibold text-[#1C2925]">
              {refMetrics.raw_snr_db} dB
            </p>
          </div>
          <div>
            <span className="text-[#77827C]">Reference SNR (Filtered)</span>
            <p className="mt-0.5 font-mono font-semibold text-[#187C69]">
              {refMetrics.filtered_snr_db} dB
            </p>
          </div>
          <div>
            <span className="text-[#77827C]">Raw vs Clean Correlation</span>
            <p className="mt-0.5 font-mono font-semibold text-[#1C2925]">
              {refMetrics.raw_correlation}
            </p>
          </div>
          <div>
            <span className="text-[#77827C]">Filtered vs Clean Correlation</span>
            <p className="mt-0.5 font-mono font-semibold text-[#187C69]">
              {refMetrics.filtered_correlation}
            </p>
          </div>
        </div>
      )}

      {/* C. Interactive Waveform Explorer & D. Artifact Timeline */}
      <Card className="p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-[#1C2925]">
              ECG waveform explorer
            </h2>
            <HelpTip
              label="Waveform explorer usage"
              text="Raw signal is kept intact alongside the filtered trace. Drag to zoom, scroll wheel at cursor, or click shaded spans to inspect artifact evidence."
            />
          </div>
          {analysis.summary_json?.mean_bpm ? (
            <Tooltip content="Median heart rate across segments with >= 2 detected QRS beats" side="bottom" align="right">
              <span className="rounded-xl border border-[#E5EAE6] bg-[#F6F8F6] px-3 py-1 font-mono text-xs font-medium text-[#1C2925]">
                Median rate: {analysis.summary_json.mean_bpm} bpm
              </span>
            </Tooltip>
          ) : null}
        </div>

        <WaveformToolbar
          duration={analysis.duration_seconds}
          viewStart={viewStart}
          viewEnd={viewEnd}
          showRaw={showRaw}
          onToggleRaw={() => setShowRaw((v) => !v)}
          showFiltered={showFiltered}
          onToggleFiltered={() => setShowFiltered((v) => !v)}
          hasFiltered={Boolean(waveform.filtered)}
          showOverlays={showOverlays}
          onToggleOverlays={() => setShowOverlays((v) => !v)}
          showGrid={showGrid}
          onToggleGrid={() => setShowGrid((v) => !v)}
          interactionMode={interactionMode}
          onChangeMode={setInteractionMode}
          onZoomIn={handleZoomIn}
          onZoomOut={handleZoomOut}
          onResetZoom={() => focusRange(0, analysis.duration_seconds)}
          onPresetWindow={(sec) => focusRange(viewStart, viewStart + sec)}
        />

        <ECGWaveform
          waveform={waveform}
          segments={segments}
          artifacts={artifacts}
          viewStart={viewStart}
          viewEnd={viewEnd}
          onViewportChange={(s, e) => focusRange(s, e)}
          onArtifactClick={(art) => {
            setSelectedArtifact(art);
            focusRange(Math.max(0, art.start_time - 0.5), art.end_time + 0.5);
          }}
          showRaw={showRaw}
          showFiltered={showFiltered}
          showReference={Boolean(waveform.reference)}
          showOverlays={showOverlays}
          showGrid={showGrid}
          interactionMode={interactionMode}
          selectedArtifactId={selectedArtifact?.id}
          height={370}
        />

        <ArtifactPopoverBar
          artifact={selectedArtifact}
          onClear={() => setSelectedArtifact(null)}
        />

        <SignalRangeSelector
          duration={analysis.duration_seconds}
          viewStart={viewStart}
          viewEnd={viewEnd}
          onChange={(s, e) => focusRange(s, e)}
        />

        <div className="mt-5 border-t border-[#E5EAE6] pt-4">
          <SegmentTimeline
            duration={analysis.duration_seconds}
            blocks={timelineBlocks}
            viewStart={viewStart}
            viewEnd={viewEnd}
            onSelectRange={(s, e) => focusRange(s, e)}
          />
        </div>
      </Card>

      {/* E. Detected artifact cards */}
      <section>
        <div className="mb-3 flex items-center gap-2">
          <h2 className="text-base font-semibold text-[#1C2925]">
            Detected artifacts
          </h2>
          <HelpTip
            label="Artifact cards explanation"
            text="Algorithmic evidence across all six artifact types. Click any time pill to jump directly to that event on the waveform."
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {artifactCards.map((card) => (
            <ArtifactCard
              key={card.artifact_type}
              item={card}
              onJumpToInterval={(s, e) => focusRange(s, e)}
            />
          ))}
        </div>
      </section>

      {/* G. Downstream Reliability Gate */}
      <ReliabilityGate
        analysis={analysis}
        segments={segments}
        onFocusSegment={(s, e) => focusRange(s, e)}
      />

      {/* F. Segment breakdown table */}
      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[#1C2925]">
              Segment breakdown ({segments.length} windows)
            </h2>
            <p className="text-xs text-[#77827C]">
              Click any window row to focus the waveform viewport on that interval.
            </p>
          </div>
        </div>
        <SegmentTable
          segments={segments}
          activeSegmentId={activeSegmentId}
          onSelectSegment={(seg) => {
            setActiveSegmentId(seg.id);
            focusRange(seg.start_time, seg.end_time);
          }}
        />
      </section>
    </PageContainer>
  );
}
