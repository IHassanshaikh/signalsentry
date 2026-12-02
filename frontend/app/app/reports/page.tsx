"use client";

import { useEffect, useState } from "react";
import { FileSpreadsheet, FileJson, FileText } from "lucide-react";
import { PageContainer, WorkspaceHeader } from "@/components/layout/WorkspaceHeader";
import { ECGWaveform } from "@/components/signals/ECGWaveform";
import { QualityStatusBadge } from "@/components/signals/QualityStatusBadge";
import { Card } from "@/components/ui/Card";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/States";
import { API_BASE_URL, api } from "@/lib/api";
import type {
  AnalysisItem,
  EvaluationItem,
  SegmentItem,
  WaveformData,
} from "@/lib/types";
import { formatDuration, formatRelativeDate } from "@/lib/utils";

export default function ReportsPage() {
  const [analyses, setAnalyses] = useState<AnalysisItem[]>([]);
  const [evaluations, setEvaluations] = useState<EvaluationItem[]>([]);
  const [mode, setMode] = useState<"analysis" | "evaluation">("analysis");
  const [selectedId, setSelectedId] = useState("");
  const [segments, setSegments] = useState<SegmentItem[]>([]);
  const [waveform, setWaveform] = useState<WaveformData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([api.listAnalyses(), api.listEvaluations()])
      .then(([aList, eList]) => {
        const doneA = aList.filter((a) => a.status === "completed");
        setAnalyses(doneA);
        setEvaluations(eList);
        if (doneA.length > 0) {
          setMode("analysis");
          setSelectedId(doneA[0].id);
        } else if (eList.length > 0) {
          setMode("evaluation");
          setSelectedId(eList[0].id);
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load report sources"))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (mode !== "analysis" || !selectedId) return;
    Promise.all([
      api.getSegments(selectedId),
      api.getWaveform(selectedId, { max_points: 1600, include_filtered: true }),
    ])
      .then(([segs, wf]) => {
        setSegments(segs);
        setWaveform(wf);
      })
      .catch(() => {});
  }, [mode, selectedId]);

  const activeAnalysis = mode === "analysis" ? analyses.find((a) => a.id === selectedId) : null;
  const activeEval = mode === "evaluation" ? evaluations.find((e) => e.id === selectedId) : null;

  const exportPrefix =
    mode === "analysis"
      ? `${API_BASE_URL}/exports/${selectedId}`
      : `${API_BASE_URL}/exports/evaluations/${selectedId}`;

  return (
    <PageContainer className="space-y-6">
      <WorkspaceHeader
        breadcrumbs={[{ label: "Overview", href: "/app" }, { label: "Reports" }]}
        title="Research reports & exports"
        description="Generate structured 10-section reliability or evaluation reports in CSV, JSON, or PDF format."
      />

      {error && <ErrorState message={error} />}

      {loading ? (
        <LoadingState label="Loading saved analyses and evaluations…" />
      ) : analyses.length === 0 && evaluations.length === 0 ? (
        <EmptyState
          title="No completed analyses or experiments available"
          description="Complete at least one signal analysis or Evaluation Lab benchmark to generate downloadable research reports."
        />
      ) : (
        <>
          <Card className="p-4">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <div>
                  <label htmlFor="report-source-type" className="mb-1 block text-xs font-medium text-[#55625B]">
                    Report source type
                  </label>
                  <select
                    id="report-source-type"
                    value={mode}
                    onChange={(e) => {
                      const nextMode = e.target.value as "analysis" | "evaluation";
                      setMode(nextMode);
                      setSelectedId(
                        nextMode === "analysis" ? analyses[0]?.id || "" : evaluations[0]?.id || ""
                      );
                    }}
                    className="h-9 rounded-xl border border-[#E5EAE6] bg-white px-3 text-xs"
                  >
                    <option value="analysis">Signal Reliability Analysis ({analyses.length})</option>
                    <option value="evaluation">Evaluation Experiment ({evaluations.length})</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="report-record-select" className="mb-1 block text-xs font-medium text-[#55625B]">
                    Select record
                  </label>
                  <select
                    id="report-record-select"
                    value={selectedId}
                    onChange={(e) => setSelectedId(e.target.value)}
                    className="h-9 min-w-[260px] rounded-xl border border-[#E5EAE6] bg-white px-3 text-xs"
                  >
                    {mode === "analysis"
                      ? analyses.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name} ({Math.round(a.overall_score)}/100)
                          </option>
                        ))
                      : evaluations.map((ev) => (
                          <option key={ev.id} value={ev.id}>
                            {ev.experiment_name} ({ev.preset_type})
                          </option>
                        ))}
                  </select>
                </div>
              </div>

              {selectedId && (
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={`${exportPrefix}/csv`}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5EAE6] bg-white px-3.5 py-2 text-xs font-medium text-[#1C2925] hover:bg-[#F6F8F6]"
                  >
                    <FileSpreadsheet className="h-3.5 w-3.5 text-[#187C69]" />
                    <span>CSV</span>
                  </a>
                  <a
                    href={`${exportPrefix}/json`}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5EAE6] bg-white px-3.5 py-2 text-xs font-medium text-[#1C2925] hover:bg-[#F6F8F6]"
                  >
                    <FileJson className="h-3.5 w-3.5 text-[#187C69]" />
                    <span>JSON</span>
                  </a>
                  <a
                    href={`${exportPrefix}/pdf`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#187C69] px-4 py-2 text-xs font-medium text-white hover:bg-[#136455]"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    <span>Download PDF Report</span>
                  </a>
                </div>
              )}
            </div>
          </Card>

          {activeAnalysis && (
            <Card className="space-y-6 p-6 sm:p-8">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E5EAE6] pb-4">
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#187C69]">
                    10-Section SignalSentry Report Preview
                  </span>
                  <h2 className="mt-1 text-xl font-semibold text-[#1C2925]">
                    {activeAnalysis.name}
                  </h2>
                  <p className="text-xs text-[#77827C]">
                    Generated from SQLite record {activeAnalysis.id} · {formatRelativeDate(activeAnalysis.created_at)}
                  </p>
                </div>
                <QualityStatusBadge status={activeAnalysis.overall_status} size="md" />
              </div>

              <div className="grid gap-5 text-xs sm:grid-cols-2">
                <div>
                  <h3 className="font-semibold text-[#1C2925]">1. Summary & 2. Input Details</h3>
                  <p className="mt-1.5 leading-relaxed text-[#54615B]">
                    File <code className="font-mono">{activeAnalysis.original_filename}</code> (Channel{" "}
                    {activeAnalysis.channel_name}) sampled at{" "}
                    <span className="font-mono">{activeAnalysis.sampling_rate} Hz</span> for{" "}
                    <span className="font-mono">{formatDuration(activeAnalysis.duration_seconds)}</span> (
                    {activeAnalysis.sample_count.toLocaleString()} samples).
                  </p>
                </div>
                <div>
                  <h3 className="font-semibold text-[#1C2925]">3. Signal Quality Methodology</h3>
                  <p className="mt-1.5 leading-relaxed text-[#54615B]">
                    Raw signal preserved separately while a 0.5–40 Hz zero-phase Butterworth copy supported QRS extraction.{" "}
                    {activeAnalysis.config_json?.window_seconds}s windows ({activeAnalysis.config_json?.overlap_pct}% overlap) evaluated 20 time/spectral/beat features.
                  </p>
                </div>
                <div>
                  <h3 className="font-semibold text-[#1C2925]">4. Overall Metrics</h3>
                  <p className="mt-1.5 font-mono text-[#1C2925]">
                    Score: {activeAnalysis.overall_score}/100 · Clean {activeAnalysis.clean_pct}% · Degraded {activeAnalysis.degraded_pct}% · Unreliable {activeAnalysis.unreliable_pct}%
                  </p>
                </div>
                <div>
                  <h3 className="font-semibold text-[#1C2925]">8. Rejection Decisions</h3>
                  <p className="mt-1.5 leading-relaxed text-[#54615B]">
                    Gate Decision:{" "}
                    <strong className="text-[#1C2925]">
                      {activeAnalysis.summary_json?.reliability_gate?.decision}
                    </strong>{" "}
                    — {activeAnalysis.summary_json?.reliability_gate?.recommendation}
                  </p>
                </div>
              </div>

              <div>
                <h3 className="mb-2 text-xs font-semibold text-[#1C2925]">
                  5. Artifact Breakdown
                </h3>
                <div className="grid gap-2.5 sm:grid-cols-3">
                  {Object.values(activeAnalysis.summary_json?.artifact_rollup || {}).map((r) => (
                    <div
                      key={r.artifact_type}
                      className="rounded-xl border border-[#E5EAE6] bg-[#F6F8F6] p-3 text-xs"
                    >
                      <div className="flex justify-between font-semibold text-[#1C2925]">
                        <span>{r.label}</span>
                        <span>{r.detected ? r.severity : "Clear"}</span>
                      </div>
                      <p className="mt-1 text-[11px] text-[#77827C]">
                        {r.affected_duration_seconds}s affected · {r.evidence}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {waveform && (
                <div>
                  <h3 className="mb-2 text-xs font-semibold text-[#1C2925]">
                    6. Signal Visualization
                  </h3>
                  <ECGWaveform
                    waveform={waveform}
                    segments={segments}
                    viewStart={0}
                    viewEnd={waveform.duration_seconds}
                    height={230}
                  />
                </div>
              )}

              <div>
                <h3 className="mb-2 text-xs font-semibold text-[#1C2925]">
                  7. Segment-Level Findings ({segments.length} windows)
                </h3>
                <div className="max-h-52 overflow-y-auto rounded-xl border border-[#E5EAE6]">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#F6F8F6] text-[11px] uppercase text-[#77827C]">
                      <tr>
                        <th className="px-3 py-2">Interval</th>
                        <th className="px-3 py-2">Score</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-3 py-2">Finding</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF2EF]">
                      {segments.map((s) => (
                        <tr key={s.id}>
                          <td className="px-3 py-2 font-mono">{s.start_time}–{s.end_time}s</td>
                          <td className="px-3 py-2 font-mono font-semibold">{s.quality_score}</td>
                          <td className="px-3 py-2">{s.quality_status}</td>
                          <td className="px-3 py-2 text-[#54615B]">{s.main_finding}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="grid gap-4 border-t border-[#E5EAE6] pt-4 text-xs sm:grid-cols-2">
                <div>
                  <h3 className="font-semibold text-[#1C2925]">9. Limitations</h3>
                  <p className="mt-1 leading-relaxed text-[#77827C]">
                    SignalSentry assesses acquisition quality only and does not diagnose cardiac disease.
                    Engineering quality thresholds (80 / 50) require domain validation for specific clinical workflows.
                  </p>
                </div>
                <div>
                  <h3 className="font-semibold text-[#1C2925]">10. Reproducibility Information</h3>
                  <p className="mt-1 font-mono text-[11px] text-[#77827C]">
                    Analysis ID: {activeAnalysis.id} · Local SQLite + NumPy archive
                  </p>
                </div>
              </div>
            </Card>
          )}

          {activeEval && (
            <Card className="space-y-4 p-6">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#187C69]">
                Evaluation Report Preview
              </span>
              <h2 className="text-xl font-semibold text-[#1C2925]">
                {activeEval.experiment_name}
              </h2>
              <p className="text-xs text-[#54615B]">
                Dataset: {activeEval.dataset_name} ({activeEval.dataset_version}) · Model: {activeEval.model_name} · Seed: {activeEval.random_seed}
              </p>
              <pre className="overflow-x-auto rounded-xl border border-[#E5EAE6] bg-[#F6F8F6] p-4 font-mono text-xs text-[#1C2925]">
                {JSON.stringify(activeEval.summary_json?.primary_metrics, null, 2)}
              </pre>
            </Card>
          )}
        </>
      )}
    </PageContainer>
  );
}
