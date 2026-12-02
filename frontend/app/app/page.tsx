"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BarChart2,
  Play,
  PlusCircle,
  ShieldAlert,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthContext";
import { MetricCard } from "@/components/evaluation/MetricCard";
import { PageContainer, WorkspaceHeader } from "@/components/layout/WorkspaceHeader";
import { QualityStatusBadge } from "@/components/signals/QualityStatusBadge";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/States";
import { Tooltip } from "@/components/ui/Tooltip";
import { api } from "@/lib/api";
import type { AnalysisItem } from "@/lib/types";
import { formatDuration, formatRelativeDate } from "@/lib/utils";

export default function WorkspaceOverviewPage() {
  const router = useRouter();
  const { user } = useAuth();
  const [analyses, setAnalyses] = useState<AnalysisItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [runningSample, setRunningSample] = useState(false);

  async function loadData() {
    try {
      setLoading(true);
      setError(null);
      const list = await api.listAnalyses();
      setAnalyses(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load analyses");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  async function handleQuickSample() {
    try {
      setRunningSample(true);
      const created = await api.runDemoAnalysis("demo_mixed_ecg.csv", true);
      router.push(`/app/analyses/${created.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to analyze sample signal");
      setRunningSample(false);
    }
  }

  const completed = analyses.filter((a) => a.status === "completed");
  const avgQuality = completed.length
    ? (completed.reduce((sum, a) => sum + a.overall_score, 0) / completed.length).toFixed(1)
    : "—";
  const unreliableSegmentsCount = completed.reduce(
    (sum, a) => sum + (a.summary_json?.reliability_gate?.rejected_segment_count ?? 0),
    0
  );
  const meanRejectionRate = completed.length
    ? (completed.reduce((sum, a) => sum + a.unreliable_pct, 0) / completed.length).toFixed(1)
    : "0.0";

  const firstName = user?.full_name ? user.full_name.split(" ")[0] : "Researcher";

  return (
    <PageContainer>
      <WorkspaceHeader
        title={`Welcome, ${firstName}`}
        description="Local ECG reliability workspace."
        actions={
          <>
            <Tooltip content="Run the 45s multi-artifact sample recording and inspect results" side="bottom">
              <button
                type="button"
                disabled={runningSample}
                onClick={handleQuickSample}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBE3D8] bg-[#E5F3ED] px-4 py-2 text-xs font-medium text-[#187C69] transition hover:bg-[#D5EDE4] disabled:opacity-60"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{runningSample ? "Running sample…" : "Try sample recording"}</span>
              </button>
            </Tooltip>
            <Tooltip content="Upload a custom .csv, .txt, or WFDB signal" side="bottom" align="right">
              <Link
                href="/app/analyze"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#187C69] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#136455]"
              >
                <PlusCircle className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Analyze signal</span>
              </Link>
            </Tooltip>
          </>
        }
      />

      {error && <ErrorState message={error} onRetry={loadData} className="mb-6" />}

      {/* Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Analyses completed"
          value={completed.length}
          hint="Local SQLite records"
          tip="Total completed signal quality runs saved locally."
          icon={<Activity className="h-4 w-4" />}
        />
        <MetricCard
          label="Average quality"
          value={avgQuality === "—" ? "—" : `${avgQuality} / 100`}
          hint="Mean reliability score"
          tip="Average overall quality score (0–100) across all completed recordings."
          tone="primary"
          icon={<BarChart2 className="h-4 w-4" />}
        />
        <MetricCard
          label="Unreliable segments"
          value={unreliableSegmentsCount}
          hint="Windows scoring < 50"
          tip="Count of 5-second windows rejected by the quality gate across recordings."
          tone={unreliableSegmentsCount > 0 ? "danger" : "default"}
          icon={<AlertTriangle className="h-4 w-4" />}
        />
        <MetricCard
          label="Signal rejection rate"
          value={`${meanRejectionRate}%`}
          hint="Mean excluded share"
          tip="Average percentage of recording duration classified as Unreliable."
          tone={Number(meanRejectionRate) > 15 ? "warning" : "default"}
          icon={<ShieldAlert className="h-4 w-4" />}
        />
      </div>

      {/* Recent analyses */}
      <section className="mt-8" aria-labelledby="recent-analyses-heading">
        <div className="mb-3 flex items-center justify-between">
          <h2 id="recent-analyses-heading" className="text-base font-semibold text-[#1C2925]">
            Recent analyses
          </h2>
          {analyses.length > 0 && (
            <Link
              href="/app/analyses"
              className="inline-flex items-center gap-1 text-xs font-medium text-[#187C69] hover:underline"
            >
              <span>View all ({analyses.length})</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          )}
        </div>

        {loading ? (
          <LoadingState label="Loading workspace history…" />
        ) : analyses.length === 0 ? (
          <EmptyState
            title="No ECG analyses recorded yet"
            description="Upload an ECG file or run the built-in mixed-artifact fixture."
            action={
              <div className="flex flex-wrap items-center justify-center gap-3">
                <Link
                  href="/app/analyze"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#187C69] px-4 py-2 text-xs font-medium text-white hover:bg-[#136455]"
                >
                  <PlusCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Analyze signal</span>
                </Link>
                <button
                  type="button"
                  onClick={handleQuickSample}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5EAE6] bg-white px-4 py-2 text-xs font-medium text-[#1C2925] hover:bg-[#F6F8F6]"
                >
                  <Play className="h-3.5 w-3.5 text-[#187C69]" aria-hidden="true" />
                  <span>Run sample ECG</span>
                </button>
              </div>
            }
          />
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-[#E5EAE6] bg-white">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E5EAE6] bg-[#F6F8F6] text-[11px] font-semibold uppercase tracking-wider text-[#55625B]">
                  <th className="px-5 py-3">Recording</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Score</th>
                  <th className="px-4 py-3">Artifacts</th>
                  <th className="px-4 py-3">Duration</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2EF]">
                {analyses.slice(0, 10).map((item) => (
                  <tr
                    key={item.id}
                    tabIndex={0}
                    role="link"
                    aria-label={`Open analysis ${item.name}, score ${Math.round(item.overall_score)} out of 100`}
                    onClick={() => router.push(`/app/analyses/${item.id}`)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        router.push(`/app/analyses/${item.id}`);
                      }
                    }}
                    className="cursor-pointer transition hover:bg-[#F6F8F6]"
                  >
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-[#1C2925]">{item.name}</p>
                      <p className="text-[11px] text-[#55625B]">
                        {item.original_filename} · {item.sampling_rate} Hz
                      </p>
                    </td>
                    <td className="px-4 py-3.5">
                      <QualityStatusBadge status={item.overall_status} />
                    </td>
                    <td className="px-4 py-3.5 font-mono font-semibold tabular-nums text-[#1C2925]">
                      {Math.round(item.overall_score)} / 100
                    </td>
                    <td className="px-4 py-3.5 font-mono tabular-nums text-[#3B4942]">
                      {item.artifact_count}
                    </td>
                    <td className="px-4 py-3.5 font-mono tabular-nums text-[#3B4942]">
                      {formatDuration(item.duration_seconds)}
                    </td>
                    <td className="px-4 py-3.5 text-[#55625B]">
                      {formatRelativeDate(item.created_at)}
                    </td>
                    <td className="px-5 py-3.5 text-right font-medium text-[#187C69]">
                      View →
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </PageContainer>
  );
}
