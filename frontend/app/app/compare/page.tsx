"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { PageContainer, WorkspaceHeader } from "@/components/layout/WorkspaceHeader";
import { MetricCard } from "@/components/evaluation/MetricCard";
import { ECGWaveform } from "@/components/signals/ECGWaveform";
import { QualityStatusBadge } from "@/components/signals/QualityStatusBadge";
import { Card, CardHeader } from "@/components/ui/Card";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/States";
import { api } from "@/lib/api";
import type { AnalysisItem, WaveformData } from "@/lib/types";

function CompareAnalysesContent() {
  const searchParams = useSearchParams();
  const paramA = searchParams.get("a") || "";
  const paramB = searchParams.get("b") || "";

  const [list, setList] = useState<AnalysisItem[]>([]);
  const [idA, setIdA] = useState(paramA);
  const [idB, setIdB] = useState(paramB);
  const [comparison, setComparison] = useState<Awaited<
    ReturnType<typeof api.compareAnalyses>
  > | null>(null);
  const [wfA, setWfA] = useState<WaveformData | null>(null);
  const [wfB, setWfB] = useState<WaveformData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .listAnalyses()
      .then((items) => {
        const done = items.filter((i) => i.status === "completed");
        setList(done);
        if (!paramA && done.length >= 1) setIdA(done[0].id);
        if (!paramB && done.length >= 2) setIdB(done[1].id);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load list"))
      .finally(() => setLoading(false));
  }, [paramA, paramB]);

  useEffect(() => {
    if (!idA || !idB) return;
    setError(null);
    Promise.all([
      api.compareAnalyses(idA, idB),
      api.getWaveform(idA, { max_points: 1800, include_filtered: true }),
      api.getWaveform(idB, { max_points: 1800, include_filtered: true }),
    ])
      .then(([cmp, wA, wB]) => {
        setComparison(cmp);
        setWfA(wA);
        setWfB(wB);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Comparison failed"));
  }, [idA, idB]);

  if (loading) {
    return (
      <PageContainer>
        <LoadingState label="Loading analyses for comparison…" />
      </PageContainer>
    );
  }

  if (list.length < 2) {
    return (
      <PageContainer>
        <WorkspaceHeader
          breadcrumbs={[{ label: "Overview", href: "/app" }, { label: "Compare" }]}
          title="Compare analyses"
          description="Select two analyzed recordings to inspect signal quality, artifact shift, and noise metrics."
        />
        <EmptyState
          title="At least two completed analyses are required"
          description="Analyze two recordings (e.g., clean reference vs. noisy recording, or filtered vs. unfiltered configuration) to run a side-by-side comparison."
        />
      </PageContainer>
    );
  }

  const artifactBarData = comparison
    ? Object.keys({
        ...comparison.artifact_counts_a,
        ...comparison.artifact_counts_b,
      }).map((k) => ({
        artifact: k.replace(/_/g, " "),
        A: comparison.artifact_counts_a[k] || 0,
        B: comparison.artifact_counts_b[k] || 0,
      }))
    : [];

  return (
    <PageContainer className="space-y-6">
      <WorkspaceHeader
        breadcrumbs={[{ label: "Overview", href: "/app" }, { label: "Compare" }]}
        title="Compare analyses"
        description="Evaluate quality score, clean acceptance, artifact distributions, and spectral noise levels side by side."
      />

      <Card className="p-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="compare-a" className="mb-1 block text-xs font-medium text-[#55625B]">
              Recording A (Baseline)
            </label>
            <select
              id="compare-a"
              value={idA}
              onChange={(e) => setIdA(e.target.value)}
              className="h-9 w-full rounded-xl border border-[#E5EAE6] bg-white px-3 text-xs text-[#1C2925]"
            >
              {list.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({Math.round(a.overall_score)}/100 · {a.overall_status})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="compare-b" className="mb-1 block text-xs font-medium text-[#55625B]">
              Recording B (Comparison)
            </label>
            <select
              id="compare-b"
              value={idB}
              onChange={(e) => setIdB(e.target.value)}
              className="h-9 w-full rounded-xl border border-[#E5EAE6] bg-white px-3 text-xs text-[#1C2925]"
            >
              {list.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({Math.round(a.overall_score)}/100 · {a.overall_status})
                </option>
              ))}
            </select>
          </div>
        </div>
      </Card>

      {error && <ErrorState message={error} />}

      {comparison && (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <MetricCard
              label="Quality score delta (B − A)"
              value={`${comparison.deltas.score_diff >= 0 ? "+" : ""}${comparison.deltas.score_diff}`}
              hint={`A: ${comparison.analysis_a.overall_score} vs B: ${comparison.analysis_b.overall_score}`}
              tone={comparison.deltas.score_diff >= 0 ? "primary" : "danger"}
            />
            <MetricCard
              label="Clean coverage delta"
              value={`${comparison.deltas.clean_pct_diff >= 0 ? "+" : ""}${comparison.deltas.clean_pct_diff}%`}
              hint={`A: ${comparison.analysis_a.clean_pct}% vs B: ${comparison.analysis_b.clean_pct}%`}
            />
            <MetricCard
              label="Rejected fraction delta"
              value={`${comparison.deltas.rejected_pct_diff >= 0 ? "+" : ""}${comparison.deltas.rejected_pct_diff}%`}
              hint={`A: ${comparison.analysis_a.unreliable_pct}% vs B: ${comparison.analysis_b.unreliable_pct}%`}
              tone={comparison.deltas.rejected_pct_diff > 0 ? "warning" : "primary"}
            />
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader
                title="Artifact events comparison"
                subtitle="Window-level artifact detections per category"
              />
              <div className="h-72 p-4">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={artifactBarData}>
                    <CartesianGrid stroke="#E5EAE6" strokeDasharray="3 3" />
                    <XAxis dataKey="artifact" tick={{ fontSize: 10, fill: "#77827C" }} />
                    <YAxis tick={{ fontSize: 11, fill: "#77827C" }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="A" name={comparison.analysis_a.name} fill="#1C2925" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="B" name={comparison.analysis_b.name} fill="#187C69" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card>
              <CardHeader
                title="Spectral & amplitude noise metrics"
                subtitle="Mean window feature comparison across recordings"
              />
              <div className="p-5">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E5EAE6] text-[11px] uppercase text-[#77827C]">
                      <th className="pb-2">Feature</th>
                      <th className="pb-2 text-right">Recording A</th>
                      <th className="pb-2 text-right">Recording B</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EEF2EF]">
                    {[
                      ["Low-freq drift ratio", "low_freq_power_ratio"],
                      ["High-freq noise ratio", "high_freq_power_ratio"],
                      ["QRS band power ratio", "qrs_band_power_ratio"],
                      ["Mean RMS amplitude", "rms"],
                    ].map(([label, key]) => (
                      <tr key={key}>
                        <td className="py-3 font-medium text-[#1C2925]">{label}</td>
                        <td className="py-3 text-right font-mono tabular-nums text-[#54615B]">
                          {comparison.noise_metrics_a[key]?.toFixed(4)}
                        </td>
                        <td className="py-3 text-right font-mono tabular-nums text-[#187C69]">
                          {comparison.noise_metrics_b[key]?.toFixed(4)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>

          {wfA && wfB && (
            <div className="grid gap-6 lg:grid-cols-2">
              <Card className="p-5">
                <div className="mb-3 flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-[#1C2925]">
                      A: {comparison.analysis_a.name}
                    </h3>
                    <p className="text-xs text-[#77827C]">
                      Score {comparison.analysis_a.overall_score}/100
                    </p>
                  </div>
                  <QualityStatusBadge status={comparison.analysis_a.overall_status} />
                </div>
                <ECGWaveform
                  waveform={wfA}
                  viewStart={0}
                  viewEnd={wfA.duration_seconds}
                  showOverlays={false}
                  height={220}
                />
              </Card>

              <Card className="p-5">
                <div className="mb-3 flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-[#1C2925]">
                      B: {comparison.analysis_b.name}
                    </h3>
                    <p className="text-xs text-[#77827C]">
                      Score {comparison.analysis_b.overall_score}/100
                    </p>
                  </div>
                  <QualityStatusBadge status={comparison.analysis_b.overall_status} />
                </div>
                <ECGWaveform
                  waveform={wfB}
                  viewStart={0}
                  viewEnd={wfB.duration_seconds}
                  showOverlays={false}
                  height={220}
                />
              </Card>
            </div>
          )}
        </>
      )}
    </PageContainer>
  );
}

export default function CompareAnalysesPage() {
  return (
    <Suspense fallback={<PageContainer><LoadingState label="Loading comparison view…" /></PageContainer>}>
      <CompareAnalysesContent />
    </Suspense>
  );
}
