"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Check, Copy, GitCompareArrows, RefreshCw } from "lucide-react";
import { PageContainer, WorkspaceHeader } from "@/components/layout/WorkspaceHeader";
import {
  CoveragePerformanceChart,
  NoiseRobustnessChart,
} from "@/components/evaluation/Charts";
import { ConfusionMatrix } from "@/components/evaluation/ConfusionMatrix";
import { MetricCard } from "@/components/evaluation/MetricCard";
import { MetricsTable } from "@/components/evaluation/MetricsTable";
import { Card, CardHeader } from "@/components/ui/Card";
import { ExportMenu } from "@/components/ui/ExportMenu";
import { ErrorState, LoadingState } from "@/components/ui/States";
import { api } from "@/lib/api";
import type { EvaluationItem } from "@/lib/types";
import { formatRelativeDate } from "@/lib/utils";

export default function ExperimentDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const evalId = params?.id;

  const [ev, setEv] = useState<EvaluationItem | null>(null);
  const [allEvals, setAllEvals] = useState<EvaluationItem[]>([]);
  const [compareId, setCompareId] = useState<string>("");
  const [compareResult, setCompareResult] = useState<Awaited<
    ReturnType<typeof api.compareEvaluations>
  > | null>(null);

  const [copied, setCopied] = useState(false);
  const [rerunning, setRerunning] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!evalId) return;
    setLoading(true);
    Promise.all([api.getEvaluation(evalId), api.listEvaluations()])
      .then(([item, list]) => {
        setEv(item);
        const others = list.filter((x) => x.id !== item.id);
        setAllEvals(others);
        if (others.length > 0) setCompareId(others[0].id);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load experiment"))
      .finally(() => setLoading(false));
  }, [evalId]);

  async function handleRerun() {
    if (!ev) return;
    try {
      setRerunning(true);
      const cfg = ev.config_json || {};
      const next = await api.runEvaluation({
        experiment_name: `${ev.experiment_name} (Re-run)`,
        preset_type: ev.preset_type,
        dataset_name: String(cfg.dataset_name || "auto"),
        noise_type: String(cfg.noise_type || "mixed"),
        noise_intensity_db: Number(cfg.noise_intensity_db ?? 6),
        window_seconds: Number(cfg.window_seconds ?? 5),
        model_name: ev.model_name,
        random_seed: ev.random_seed,
      });
      router.push(`/app/evaluations/${next.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Re-run failed");
      setRerunning(false);
    }
  }

  async function handleCompare() {
    if (!ev || !compareId) return;
    try {
      const res = await api.compareEvaluations(ev.id, compareId);
      setCompareResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Comparison failed");
    }
  }

  if (loading) {
    return (
      <PageContainer>
        <LoadingState label="Loading immutable experiment record…" />
      </PageContainer>
    );
  }

  if (error || !ev) {
    return (
      <PageContainer>
        <ErrorState message={error || "Experiment not found."} />
      </PageContainer>
    );
  }

  const s = ev.summary_json || {};
  const pm = s.primary_metrics || {};
  const cmd = s.reproduction_command || "";

  return (
    <PageContainer className="space-y-6">
      <WorkspaceHeader
        breadcrumbs={[
          { label: "Overview", href: "/app" },
          { label: "Evaluations", href: "/app/evaluations" },
          { label: ev.experiment_name },
        ]}
        title={ev.experiment_name}
        description={`Experiment ID: ${ev.id} · ${ev.dataset_name} (${ev.dataset_version}) · ${formatRelativeDate(ev.created_at)}`}
        actions={
          <>
            <button
              type="button"
              disabled={rerunning}
              onClick={handleRerun}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5EAE6] bg-white px-3.5 py-2 text-xs font-medium text-[#1C2925] hover:bg-[#F6F8F6]"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-[#187C69] ${rerunning ? "animate-spin" : ""}`} />
              <span>Re-run configuration</span>
            </button>
            <ExportMenu targetId={ev.id} kind="evaluation" label="Export results" />
          </>
        }
      />

      {/* Immutable Configuration Metadata */}
      <div className="grid gap-3 rounded-2xl border border-[#E5EAE6] bg-white p-5 text-xs sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <span className="text-[#77827C]">Dataset & version</span>
          <p className="mt-1 font-semibold text-[#1C2925]">
            {ev.dataset_name} ({ev.dataset_version})
          </p>
        </div>
        <div>
          <span className="text-[#77827C]">Train/test split strategy</span>
          <p className="mt-1 font-medium text-[#1C2925]">
            {s.split_strategy || "GroupShuffleSplit"}
          </p>
        </div>
        <div>
          <span className="text-[#77827C]">Model & noise settings</span>
          <p className="mt-1 font-mono font-medium text-[#1C2925]">
            {ev.model_name} · noise={String(ev.config_json?.noise_type || "mixed")} · SNR={String(ev.config_json?.noise_intensity_db ?? 6)} dB
          </p>
        </div>
        <div>
          <span className="text-[#77827C]">Random seed & runtime</span>
          <p className="mt-1 font-mono font-semibold text-[#187C69]">
            seed={ev.random_seed} · {ev.duration_seconds}s
          </p>
        </div>
      </div>

      {/* Reproduction CLI command */}
      {cmd && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#CBE3D8] bg-[#E5F3ED]/60 px-4 py-3">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#187C69]">
              CLI Reproduction Command
            </p>
            <code className="mt-0.5 block truncate font-mono text-xs text-[#1C2925]">
              {cmd}
            </code>
          </div>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(cmd);
              setCopied(true);
              setTimeout(() => setCopied(false), 1800);
            }}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#E5EAE6] bg-white px-3 py-1.5 text-xs font-medium text-[#1C2925] hover:bg-[#F6F8F6]"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-[#278A6A]" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copied ? "Copied" : "Copy command"}</span>
          </button>
        </div>
      )}

      {/* Primary KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Object.entries(pm)
          .filter(([, val]) => typeof val === "number")
          .slice(0, 8)
          .map(([k, val]) => (
            <MetricCard
              key={k}
              label={k.replace(/_/g, " ").toUpperCase()}
              value={Number(val).toFixed(4)}
              tone="primary"
            />
          ))}
      </div>

      {/* Charts & Confusion Matrix */}
      <div className="grid gap-6 lg:grid-cols-2">
        {s.confusion_matrix && (
          <Card>
            <CardHeader title="Confusion matrix" subtitle={`Test cohort size: ${s.test_count ?? "N/A"}`} />
            <div className="p-5">
              <ConfusionMatrix labels={s.confusion_matrix.labels} matrix={s.confusion_matrix.matrix} />
            </div>
          </Card>
        )}
        {s.coverage_tradeoff && (
          <Card>
            <CardHeader title="Coverage vs downstream performance" />
            <div className="p-5">
              <CoveragePerformanceChart data={s.coverage_tradeoff} />
            </div>
          </Card>
        )}
        {s.noise_robustness_curve && (
          <Card>
            <CardHeader title="Noise robustness curve" />
            <div className="p-5">
              <NoiseRobustnessChart data={s.noise_robustness_curve} />
            </div>
          </Card>
        )}
      </div>

      {/* Failed samples */}
      {Array.isArray(s.failed_samples) && s.failed_samples.length > 0 && (
        <Card>
          <CardHeader
            title={`Misclassified / failed samples (${s.failed_samples.length})`}
            subtitle="Held-out test windows where prediction differed from reference label"
          />
          <div className="overflow-x-auto p-4">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E5EAE6] text-[11px] uppercase text-[#77827C]">
                  <th className="pb-2">Sample ID</th>
                  <th className="pb-2">True label</th>
                  <th className="pb-2">Predicted</th>
                  <th className="pb-2">Artifact class</th>
                  <th className="pb-2 text-right">Rule score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2EF]">
                {s.failed_samples.map((fs) => (
                  <tr key={String(fs.sample_id)}>
                    <td className="py-2 font-mono text-[#1C2925]">{String(fs.sample_id)}</td>
                    <td className="py-2 font-medium text-[#278A6A]">{String(fs.true_label)}</td>
                    <td className="py-2 font-medium text-[#B94341]">{String(fs.predicted_label)}</td>
                    <td className="py-2 text-[#54615B]">{String(fs.artifact_type)}</td>
                    <td className="py-2 text-right font-mono">{String(fs.rule_score)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Compare against another experiment */}
      {allEvals.length > 0 && (
        <Card className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#1C2925]">
                Compare against another saved experiment
              </h3>
              <p className="text-xs text-[#77827C]">
                Compute metric deltas across models, noise intensities, or seeds
              </p>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={compareId}
                onChange={(e) => setCompareId(e.target.value)}
                className="h-9 rounded-xl border border-[#E5EAE6] bg-white px-3 text-xs"
              >
                {allEvals.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.experiment_name} ({o.model_name}, seed={o.random_seed})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleCompare}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#187C69] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#136455]"
              >
                <GitCompareArrows className="h-3.5 w-3.5" />
                <span>Compare</span>
              </button>
            </div>
          </div>

          {compareResult && (
            <div className="mt-4 overflow-x-auto border-t border-[#E5EAE6] pt-4">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E5EAE6] text-[11px] uppercase text-[#77827C]">
                    <th className="pb-2">Metric</th>
                    <th className="pb-2 text-right">Current ({compareResult.evaluation_a.model_name})</th>
                    <th className="pb-2 text-right">Target ({compareResult.evaluation_b.model_name})</th>
                    <th className="pb-2 text-right">Delta (B − A)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2EF]">
                  {Object.entries(compareResult.primary_deltas).map(([k, d]) => {
                    const va = compareResult.evaluation_a.summary_json?.primary_metrics?.[k];
                    const vb = compareResult.evaluation_b.summary_json?.primary_metrics?.[k];
                    if (typeof va !== "number" && typeof vb !== "number") return null;
                    return (
                      <tr key={k}>
                        <td className="py-2 font-medium text-[#1C2925]">{k}</td>
                        <td className="py-2 text-right font-mono">{typeof va === "number" ? va.toFixed(4) : "—"}</td>
                        <td className="py-2 text-right font-mono">{typeof vb === "number" ? vb.toFixed(4) : "—"}</td>
                        <td className="py-2 text-right font-mono font-semibold text-[#187C69]">
                          {d !== null ? `${d >= 0 ? "+" : ""}${d.toFixed(4)}` : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {/* Full Metrics Table */}
      <section>
        <h2 className="mb-3 text-base font-semibold text-[#1C2925]">
          Recorded metric rows ({ev.metrics.length})
        </h2>
        <MetricsTable metrics={ev.metrics} />
      </section>
    </PageContainer>
  );
}
