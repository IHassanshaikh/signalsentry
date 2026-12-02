"use client";

import { useState } from "react";
import { CheckCircle2, Download, ShieldAlert, ShieldCheck, XCircle } from "lucide-react";
import { HelpTip, Tooltip } from "@/components/ui/Tooltip";
import { api } from "@/lib/api";
import type { AnalysisItem, SegmentItem } from "@/lib/types";
import { QualityStatusBadge } from "./QualityStatusBadge";

export function ReliabilityGate({
  analysis,
  segments,
  onFocusSegment,
}: {
  analysis: AnalysisItem;
  segments: SegmentItem[];
  onFocusSegment?: (start: number, end: number) => void;
}) {
  const gate = analysis.summary_json?.reliability_gate;
  const [policy, setPolicy] = useState<"clean_only" | "clean_and_degraded">("clean_only");
  const [useFiltered, setUseFiltered] = useState(false);
  const [showIntervals, setShowIntervals] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportNote, setExportNote] = useState<string | null>(null);

  const decision = gate?.decision || "PARTIAL ACCEPTANCE";
  const acceptedSegments = segments.filter((s) =>
    policy === "clean_only" ? s.quality_status === "Clean" : s.quality_status !== "Unreliable"
  );
  const rejectedSegments = segments.filter((s) =>
    policy === "clean_only" ? s.quality_status !== "Clean" : s.quality_status === "Unreliable"
  );

  async function handleExportAccepted() {
    try {
      setExporting(true);
      setExportNote(null);
      const { blob, metadata } = await api.downloadGateExport(analysis.id, policy, useFiltered);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${analysis.name.replace(/\s+/g, "_")}_${policy}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      if (metadata) {
        setExportNote(
          `Exported ${metadata.accepted_samples.toLocaleString()} samples (${metadata.retained_pct}% retained; ${metadata.rejected_samples.toLocaleString()} excluded).`
        );
      }
    } catch (err) {
      setExportNote(err instanceof Error ? err.message : "Gate export failed.");
    } finally {
      setExporting(false);
    }
  }

  const decisionBadge =
    decision === "ACCEPTED"
      ? "border-[#B9E2D4] bg-[#E6F4EF] text-[#1E7257]"
      : decision === "PARTIAL ACCEPTANCE"
      ? "border-[#F1D2AC] bg-[#FDF3E7] text-[#9A5B13]"
      : "border-[#F0C1C0] bg-[#FBECEB] text-[#9C3230]";

  return (
    <div className="rounded-2xl border border-[#E5EAE6] bg-white p-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E5EAE6] pb-4">
        <div>
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#55625B]">
              Downstream Analysis Gate
            </span>
            <HelpTip
              label="What the reliability gate does"
              text="Software quality filter that excludes unreliable intervals before downstream feature extraction or ML inference. Not a clinical decision."
            />
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2.5">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${decisionBadge}`}
            >
              {decision === "ACCEPTED" ? (
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>Decision: {decision}</span>
            </span>
            <span className="text-xs text-[#55625B]">Software quality gate</span>
          </div>
          <p className="mt-2.5 text-sm text-[#3B4942]">
            <strong className="font-semibold text-[#1C2925]">{analysis.clean_pct.toFixed(1)}%</strong> clean ·{" "}
            <strong className="font-semibold text-[#1C2925]">{analysis.degraded_pct.toFixed(1)}%</strong> caution ·{" "}
            <strong className="font-semibold text-[#1C2925]">{analysis.unreliable_pct.toFixed(1)}%</strong> rejected
          </p>
        </div>

        <div className="flex flex-col gap-2 sm:items-end">
          <div className="inline-flex rounded-xl border border-[#E5EAE6] bg-[#F6F8F6] p-1 text-xs">
            <Tooltip content="Strict gate: keeps only windows scoring >= 80" side="top">
              <button
                type="button"
                aria-pressed={policy === "clean_only"}
                onClick={() => setPolicy("clean_only")}
                className={`rounded-lg px-3 py-1.5 font-medium transition ${
                  policy === "clean_only"
                    ? "border border-[#E5EAE6] bg-white text-[#187C69]"
                    : "text-[#55625B] hover:text-[#1C2925]"
                }`}
              >
                Clean only ({acceptedSegments.length}/{segments.length})
              </button>
            </Tooltip>
            <Tooltip content="Permissive gate: keeps windows >= 50 and excludes only Unreliable spans" side="top" align="right">
              <button
                type="button"
                aria-pressed={policy === "clean_and_degraded"}
                onClick={() => setPolicy("clean_and_degraded")}
                className={`rounded-lg px-3 py-1.5 font-medium transition ${
                  policy === "clean_and_degraded"
                    ? "border border-[#E5EAE6] bg-white text-[#187C69]"
                    : "text-[#55625B] hover:text-[#1C2925]"
                }`}
              >
                Clean + degraded
              </button>
            </Tooltip>
          </div>
          <div className="inline-flex items-center gap-2 text-xs text-[#3B4942]">
            <input
              id="gate-filtered-checkbox"
              type="checkbox"
              checked={useFiltered}
              onChange={(e) => setUseFiltered(e.target.checked)}
              className="rounded border-[#CBD4CE] accent-[#187C69]"
            />
            <label htmlFor="gate-filtered-checkbox">Export 0.5–40 Hz filtered values</label>
            <HelpTip
              label="Raw vs filtered export"
              text="Unchecked exports original raw samples for accepted intervals; checked exports the detrended bandpass-filtered trace."
              align="right"
            />
          </div>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            aria-expanded={showIntervals}
            onClick={() => setShowIntervals((v) => !v)}
            className="rounded-xl border border-[#E5EAE6] bg-white px-4 py-2 text-xs font-medium text-[#1C2925] transition hover:bg-[#F6F8F6]"
          >
            {showIntervals ? "Hide interval details" : "View accepted segments & rejection reasons"}
          </button>

          <Tooltip content="Downloads a CSV containing only samples inside accepted time intervals plus quality metadata" side="bottom">
            <button
              type="button"
              disabled={exporting || acceptedSegments.length === 0}
              onClick={handleExportAccepted}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#187C69] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#136455] disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{exporting ? "Preparing CSV…" : "Export accepted signal"}</span>
            </button>
          </Tooltip>
        </div>

        {exportNote && (
          <p role="status" aria-live="polite" className="text-xs font-medium text-[#187C69]">
            {exportNote}
          </p>
        )}
      </div>

      {showIntervals && (
        <div className="mt-5 grid gap-4 border-t border-[#E5EAE6] pt-4 md:grid-cols-2">
          <div>
            <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[#1E7257]">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Accepted Windows ({acceptedSegments.length})</span>
            </h4>
            <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
              {acceptedSegments.length === 0 ? (
                <p className="text-xs text-[#55625B]">No windows pass the selected acceptance policy.</p>
              ) : (
                acceptedSegments.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => onFocusSegment?.(s.start_time, s.end_time)}
                    className="flex w-full items-center justify-between rounded-xl border border-[#E5EAE6] bg-[#F6F8F6] px-3 py-2 text-left text-xs transition hover:border-[#187C69]"
                  >
                    <span className="font-mono font-medium tabular-nums text-[#1C2925]">
                      {s.start_time.toFixed(1)}–{s.end_time.toFixed(1)}s
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[#3B4942]">{Math.round(s.quality_score)}/100</span>
                      <QualityStatusBadge status={s.quality_status} />
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>

          <div>
            <h4 className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[#9C3230]">
              <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Excluded Windows & Rejection Reasons ({rejectedSegments.length})</span>
            </h4>
            <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
              {rejectedSegments.length === 0 ? (
                <p className="text-xs text-[#55625B]">All windows pass the selected acceptance policy.</p>
              ) : (
                rejectedSegments.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => onFocusSegment?.(s.start_time, s.end_time)}
                    className="flex w-full flex-col gap-1 rounded-xl border border-[#F0C1C0] bg-[#FBECEB]/55 px-3 py-2 text-left text-xs transition hover:border-[#D75B59]"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-medium tabular-nums text-[#1C2925]">
                        {s.start_time.toFixed(1)}–{s.end_time.toFixed(1)}s
                      </span>
                      <span className="font-mono font-semibold text-[#9C3230]">
                        {Math.round(s.quality_score)}/100
                      </span>
                    </div>
                    <span className="text-[11px] text-[#7F3635]">
                      {s.rejection_reason || s.main_finding}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
