"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FlaskConical, Play } from "lucide-react";
import { PageContainer, WorkspaceHeader } from "@/components/layout/WorkspaceHeader";
import {
  CoveragePerformanceChart,
  NoiseRobustnessChart,
} from "@/components/evaluation/Charts";
import { ConfusionMatrix } from "@/components/evaluation/ConfusionMatrix";
import { MetricCard } from "@/components/evaluation/MetricCard";
import { Card, CardHeader } from "@/components/ui/Card";
import { ExportMenu } from "@/components/ui/ExportMenu";
import { ErrorState, LoadingState } from "@/components/ui/States";
import { HelpTip, Tooltip } from "@/components/ui/Tooltip";
import { api } from "@/lib/api";
import type { EvaluationItem } from "@/lib/types";
import { formatRelativeDate } from "@/lib/utils";

const PRESETS = [
  {
    key: "clean_vs_noisy",
    title: "Clean vs noisy classification",
    desc: "Compares Rule-Based, Logistic Regression, Random Forest, and HistGB on recording-disjoint splits.",
  },
  {
    key: "artifact_type",
    title: "Artifact type classification",
    desc: "Multi-class classification across baseline drift, HF noise, powerline, clipping, flatline, and spikes.",
  },
  {
    key: "noise_sensitivity",
    title: "Noise intensity sensitivity",
    desc: "Sweeps SNR from +24 dB to -6 dB to measure robustness under progressive corruption.",
  },
  {
    key: "rejection_tradeoff",
    title: "Signal rejection trade-off",
    desc: "Evaluates downstream QRS R-peak F1 & HR error across 100%, 90%, 75%, and 50% coverage.",
  },
  {
    key: "filtered_vs_unfiltered",
    title: "Filtered vs unfiltered downstream",
    desc: "Measures downstream beat extraction on raw vs bandpass-filtered signals across rejection levels.",
  },
  {
    key: "feature_ablation",
    title: "Feature group ablation",
    desc: "Drops frequency, amplitude, or beat feature groups under identical splits to verify feature impact.",
  },
];

export default function EvaluationLabPage() {
  const [preset, setPreset] = useState("clean_vs_noisy");
  const [experimentName, setExperimentName] = useState("Clean vs Noisy Benchmark");
  const [datasetName, setDatasetName] = useState("auto");
  const [noiseType, setNoiseType] = useState("mixed");
  const [noiseDb, setNoiseDb] = useState("6");
  const [windowSec, setWindowSec] = useState("5");
  const [modelName, setModelName] = useState("random_forest");
  const [seed, setSeed] = useState("42");

  const [history, setHistory] = useState<EvaluationItem[]>([]);
  const [activeEval, setActiveEval] = useState<EvaluationItem | null>(null);
  const [running, setRunning] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .listEvaluations()
      .then((list) => {
        if (!active) return;
        setHistory(list);
        if (list.length > 0) {
          setActiveEval((prev) => prev || list[0]);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load evaluations");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleRun(e: React.FormEvent) {
    e.preventDefault();
    try {
      setRunning(true);
      setError(null);
      const created = await api.runEvaluation({
        experiment_name: experimentName.trim() || "SignalSentry Experiment",
        preset_type: preset,
        dataset_name: datasetName,
        noise_type: noiseType,
        noise_intensity_db: Number(noiseDb) || 6,
        window_seconds: Number(windowSec) || 5,
        model_name: modelName,
        random_seed: Number(seed) || 42,
      });
      setActiveEval(created);
      setHistory((prev) => [created, ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Experiment execution failed");
    } finally {
      setRunning(false);
    }
  }

  const pm = activeEval?.summary_json?.primary_metrics || {};

  return (
    <PageContainer className="space-y-6">
      <WorkspaceHeader
        breadcrumbs={[{ label: "Overview", href: "/app" }, { label: "Evaluations" }]}
        title="Evaluation lab"
        description="Reproducible benchmarks computed live from held-out recording splits."
      />

      {error && <ErrorState message={error} />}

      {/* Preset Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {PRESETS.map((p) => {
          const selected = preset === p.key;
          return (
            <div
              key={p.key}
              className={`flex items-center justify-between gap-2 rounded-2xl border p-4 transition ${
                selected
                  ? "border-[#187C69] bg-[#E5F3ED]/60"
                  : "border-[#E5EAE6] bg-white hover:border-[#B6C2BB]"
              }`}
            >
              <button
                type="button"
                aria-pressed={selected}
                onClick={() => {
                  setPreset(p.key);
                  setExperimentName(p.title);
                }}
                className="flex flex-1 items-center gap-2 text-left text-xs font-semibold text-[#1C2925] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187C69] rounded-lg"
              >
                <FlaskConical
                  className={`h-3.5 w-3.5 shrink-0 ${
                    selected ? "text-[#187C69]" : "text-[#55625B]"
                  }`}
                  aria-hidden="true"
                />
                <span>{p.title}</span>
              </button>
              <HelpTip label={`${p.title} description`} text={p.desc} align="right" />
            </div>
          );
        })}
      </div>

      {/* Config Form */}
      <Card>
        <CardHeader
          title="Configure & run reproducible experiment"
          subtitle="Select dataset, corruption settings, windowing, model, and fixed random seed"
        />
        <form onSubmit={handleRun} className="grid gap-4 p-5 sm:grid-cols-4">
          <div className="sm:col-span-2">
            <label htmlFor="eval-name" className="mb-1 block text-xs font-medium text-[#3B4942]">
              Experiment name
            </label>
            <input
              id="eval-name"
              name="experimentName"
              type="text"
              value={experimentName}
              onChange={(e) => setExperimentName(e.target.value)}
              className="h-9 w-full rounded-xl border border-[#E5EAE6] px-3 text-xs"
            />
          </div>
          <div>
            <label htmlFor="eval-dataset" className="mb-1 block text-xs font-medium text-[#3B4942]">
              Dataset
            </label>
            <select
              id="eval-dataset"
              name="dataset"
              value={datasetName}
              onChange={(e) => setDatasetName(e.target.value)}
              className="h-9 w-full rounded-xl border border-[#E5EAE6] bg-white px-3 text-xs"
            >
              <option value="auto">Auto (MIT-BIH+NSTDB if downloaded, else Benchmark)</option>
              <option value="calibrated_benchmark">Calibrated ECG Benchmark v1</option>
              <option value="mitdb_nstdb">MIT-BIH + NSTDB (local PhysioNet)</option>
            </select>
          </div>
          <div>
            <label htmlFor="eval-model" className="mb-1 block text-xs font-medium text-[#3B4942]">
              Model
            </label>
            <select
              id="eval-model"
              name="model"
              value={modelName}
              onChange={(e) => setModelName(e.target.value)}
              className="h-9 w-full rounded-xl border border-[#E5EAE6] bg-white px-3 text-xs"
            >
              <option value="random_forest">Random Forest</option>
              <option value="logistic_regression">Logistic Regression</option>
              <option value="hist_gb">Hist Gradient Boosting</option>
              <option value="rule_based">Rule-Based Baseline</option>
            </select>
          </div>

          <div>
            <label htmlFor="eval-noise" className="mb-1 block text-xs font-medium text-[#3B4942]">
              Noise type
            </label>
            <select
              id="eval-noise"
              name="noiseType"
              value={noiseType}
              onChange={(e) => setNoiseType(e.target.value)}
              className="h-9 w-full rounded-xl border border-[#E5EAE6] bg-white px-3 text-xs"
            >
              <option value="mixed">Mixed artifacts (all 6)</option>
              <option value="bw">Baseline wander (bw)</option>
              <option value="em">Electrode motion (em)</option>
              <option value="ma">Muscle / HF noise (ma)</option>
              <option value="powerline">Powerline 50/60 Hz</option>
            </select>
          </div>
          <div>
            <label htmlFor="eval-snr" className="mb-1 block text-xs font-medium text-[#3B4942]">
              Target SNR (dB)
            </label>
            <input
              id="eval-snr"
              name="noiseDb"
              type="number"
              min={-10}
              max={30}
              step={1}
              value={noiseDb}
              onChange={(e) => setNoiseDb(e.target.value)}
              className="h-9 w-full rounded-xl border border-[#E5EAE6] px-3 font-mono text-xs"
            />
          </div>
          <div>
            <label htmlFor="eval-window" className="mb-1 block text-xs font-medium text-[#3B4942]">
              Window size (s)
            </label>
            <input
              id="eval-window"
              name="windowSec"
              type="number"
              min={2}
              max={15}
              step={1}
              value={windowSec}
              onChange={(e) => setWindowSec(e.target.value)}
              className="h-9 w-full rounded-xl border border-[#E5EAE6] px-3 font-mono text-xs"
            />
          </div>
          <div>
            <label htmlFor="eval-seed" className="mb-1 block text-xs font-medium text-[#3B4942]">
              Random seed
            </label>
            <div className="flex gap-2">
              <input
                id="eval-seed"
                name="seed"
                type="number"
                min={0}
                value={seed}
                onChange={(e) => setSeed(e.target.value)}
                className="h-9 w-full rounded-xl border border-[#E5EAE6] px-3 font-mono text-xs"
              />
              <Tooltip content="Execute experiment on held-out split and save immutable record" side="bottom" align="right">
                <button
                  type="submit"
                  disabled={running}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#187C69] px-4 text-xs font-semibold text-white hover:bg-[#136455] disabled:opacity-60"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{running ? "Running…" : "Run"}</span>
                </button>
              </Tooltip>
            </div>
          </div>
        </form>
      </Card>

      {/* Active Result */}
      {activeEval && (
        <section className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#1C2925]">
                Latest result: {activeEval.experiment_name}
              </h2>
              <p className="text-xs text-[#77827C]">
                {activeEval.dataset_name} ({activeEval.dataset_version}) · Seed {activeEval.random_seed} · {activeEval.duration_seconds}s
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Link
                href={`/app/evaluations/${activeEval.id}`}
                className="rounded-xl border border-[#E5EAE6] bg-white px-3.5 py-2 text-xs font-medium text-[#187C69] hover:bg-[#E5F3ED]"
              >
                Open immutable record →
              </Link>
              <ExportMenu targetId={activeEval.id} kind="evaluation" label="Export" />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {pm.accuracy !== undefined && pm.accuracy !== null && (
              <MetricCard
                label="Accuracy"
                value={(pm.accuracy * 100).toFixed(1) + "%"}
                tip="Share of held-out test windows correctly classified."
                tone="primary"
              />
            )}
            {pm.macro_f1 !== undefined && pm.macro_f1 !== null && (
              <MetricCard
                label="Macro F1"
                value={pm.macro_f1.toFixed(3)}
                tip="Unweighted average F1 across all classes so minority errors are weighted equally."
                tone="primary"
              />
            )}
            {pm.auroc !== undefined && pm.auroc !== null && (
              <MetricCard
                label="AUROC"
                value={pm.auroc.toFixed(3)}
                tip="Area under the ROC curve measuring Clean vs Corrupted ranking separability."
              />
            )}
            {pm.false_acceptance_rate !== undefined && pm.false_acceptance_rate !== null && (
              <MetricCard
                label="False Acceptance (FAR)"
                value={(pm.false_acceptance_rate * 100).toFixed(1) + "%"}
                tip="Corrupted windows mistakenly accepted as Clean (lower is safer)."
                tone={pm.false_acceptance_rate > 0.15 ? "danger" : "default"}
              />
            )}
            {pm.false_rejection_rate !== undefined && pm.false_rejection_rate !== null && (
              <MetricCard
                label="False Rejection (FRR)"
                value={(pm.false_rejection_rate * 100).toFixed(1) + "%"}
                tip="Clean windows mistakenly flagged as Corrupted (lower preserves coverage)."
                tone={pm.false_rejection_rate > 0.15 ? "warning" : "default"}
              />
            )}
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            {activeEval.summary_json?.confusion_matrix && (
              <Card>
                <CardHeader title="Confusion matrix" subtitle="Held-out recording split" />
                <div className="p-5">
                  <ConfusionMatrix
                    labels={activeEval.summary_json.confusion_matrix.labels}
                    matrix={activeEval.summary_json.confusion_matrix.matrix}
                  />
                </div>
              </Card>
            )}

            {activeEval.summary_json?.coverage_tradeoff && (
              <Card>
                <CardHeader
                  title="Coverage vs downstream QRS F1"
                  subtitle="Retaining top-ranked quality segments reduces beat errors"
                />
                <div className="p-5">
                  <CoveragePerformanceChart data={activeEval.summary_json.coverage_tradeoff} />
                </div>
              </Card>
            )}

            {activeEval.summary_json?.noise_robustness_curve && (
              <Card>
                <CardHeader
                  title="Noise sensitivity curve"
                  subtitle="Detection performance vs SNR (24 dB to -6 dB)"
                />
                <div className="p-5">
                  <NoiseRobustnessChart data={activeEval.summary_json.noise_robustness_curve} />
                </div>
              </Card>
            )}

            {activeEval.summary_json?.model_comparison && (
              <Card>
                <CardHeader title="Model comparison" subtitle="Rule-based vs ML models on same split" />
                <div className="overflow-x-auto p-4">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E5EAE6] text-[11px] uppercase text-[#77827C]">
                        <th className="pb-2">Model</th>
                        <th className="pb-2 text-right">Accuracy</th>
                        <th className="pb-2 text-right">Macro F1</th>
                        <th className="pb-2 text-right">AUROC</th>
                        <th className="pb-2 text-right">FAR</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF2EF]">
                      {activeEval.summary_json.model_comparison.map((row) => (
                        <tr key={String(row.model_name)}>
                          <td className="py-2.5 font-medium text-[#1C2925]">{String(row.model_name)}</td>
                          <td className="py-2.5 text-right font-mono tabular-nums">
                            {Number(row.accuracy).toFixed(3)}
                          </td>
                          <td className="py-2.5 text-right font-mono font-semibold tabular-nums text-[#187C69]">
                            {Number(row.macro_f1).toFixed(3)}
                          </td>
                          <td className="py-2.5 text-right font-mono tabular-nums">
                            {Number(row.auroc).toFixed(3)}
                          </td>
                          <td className="py-2.5 text-right font-mono tabular-nums text-[#B94341]">
                            {Number(row.false_acceptance_rate).toFixed(3)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}

            {activeEval.summary_json?.ablation_results && (
              <Card className="lg:col-span-2">
                <CardHeader title="Feature ablation results" subtitle="Contribution of amplitude, frequency, and beat feature groups" />
                <div className="overflow-x-auto p-4">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E5EAE6] text-[11px] uppercase text-[#77827C]">
                        <th className="pb-2">Feature configuration</th>
                        <th className="pb-2 text-right">Features</th>
                        <th className="pb-2 text-right">Accuracy</th>
                        <th className="pb-2 text-right">Macro F1</th>
                        <th className="pb-2 text-right">F1 Delta</th>
                        <th className="pb-2 text-right">AUROC</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF2EF]">
                      {activeEval.summary_json.ablation_results.map((row) => (
                        <tr key={String(row.variant)}>
                          <td className="py-2.5 font-medium text-[#1C2925]">{String(row.variant)}</td>
                          <td className="py-2.5 text-right font-mono">{String(row.feature_count)}</td>
                          <td className="py-2.5 text-right font-mono">{Number(row.accuracy).toFixed(3)}</td>
                          <td className="py-2.5 text-right font-mono font-semibold text-[#187C69]">
                            {Number(row.macro_f1).toFixed(3)}
                          </td>
                          <td className="py-2.5 text-right font-mono">
                            {Number(row.f1_delta) >= 0 ? "+" : ""}
                            {Number(row.f1_delta).toFixed(3)}
                          </td>
                          <td className="py-2.5 text-right font-mono">{Number(row.auroc).toFixed(3)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}
          </div>
        </section>
      )}

      {/* Saved Experiments History */}
      <section>
        <h2 className="mb-3 text-base font-semibold text-[#1C2925]">
          Saved experiment records ({history.length})
        </h2>
        {loading ? (
          <LoadingState label="Loading saved evaluations…" />
        ) : history.length === 0 ? (
          <p className="rounded-2xl border border-[#E5EAE6] bg-white p-6 text-xs text-[#77827C]">
            No experiments recorded yet. Run any preset above to store an immutable evaluation record.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-[#E5EAE6] bg-white">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E5EAE6] bg-[#F6F8F6] text-[11px] font-semibold uppercase tracking-wider text-[#77827C]">
                  <th className="px-4 py-3">Experiment</th>
                  <th className="px-4 py-3">Preset</th>
                  <th className="px-4 py-3">Dataset</th>
                  <th className="px-4 py-3">Model / Seed</th>
                  <th className="px-4 py-3">Macro F1</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3 text-right">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF2EF]">
                {history.map((ev) => (
                  <tr key={ev.id} className="hover:bg-[#F6F8F6]">
                    <td className="px-4 py-3 font-semibold text-[#1C2925]">{ev.experiment_name}</td>
                    <td className="px-4 py-3 text-[#54615B]">{ev.preset_type}</td>
                    <td className="px-4 py-3 text-[#54615B]">{ev.dataset_name}</td>
                    <td className="px-4 py-3 font-mono text-[#54615B]">
                      {ev.model_name} · {ev.random_seed}
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold text-[#187C69]">
                      {typeof ev.summary_json?.primary_metrics?.macro_f1 === "number"
                        ? ev.summary_json.primary_metrics.macro_f1.toFixed(3)
                        : "—"}
                    </td>
                    <td className="px-4 py-3 text-[#77827C]">{formatRelativeDate(ev.created_at)}</td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/app/evaluations/${ev.id}`}
                        className="font-medium text-[#187C69] hover:underline"
                      >
                        Inspect →
                      </Link>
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
