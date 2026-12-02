"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleDot,
  Loader2,
  Play,
  Sliders,
  XCircle,
} from "lucide-react";
import { PageContainer, WorkspaceHeader } from "@/components/layout/WorkspaceHeader";
import { SignalPreview } from "@/components/signals/SignalPreview";
import { SignalUploader } from "@/components/signals/SignalUploader";
import { Card } from "@/components/ui/Card";
import { ErrorState } from "@/components/ui/States";
import { HelpTip, Tooltip } from "@/components/ui/Tooltip";
import { API_BASE_URL, api } from "@/lib/api";
import type {
  AnalysisConfig,
  SignalPreviewResult,
  SignalUploadResult,
  StageProgressItem,
} from "@/lib/types";

const DEFAULT_CFG: AnalysisConfig = {
  window_seconds: 5,
  overlap_pct: 50,
  apply_filter: true,
  bandpass_low_hz: 0.5,
  bandpass_high_hz: 40,
  notch_freq_hz: null,
  artifact_detection_enabled: true,
  ml_classifier_enabled: true,
  clean_threshold: 80,
  degraded_threshold: 50,
};

export default function AnalyzeSignalPage() {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2 | 4>(1);

  const [primaryFile, setPrimaryFile] = useState<File | null>(null);
  const [secondaryFile, setSecondaryFile] = useState<File | null>(null);
  const [referenceFile, setReferenceFile] = useState<File | null>(null);

  const [uploadMeta, setUploadMeta] = useState<SignalUploadResult | null>(null);
  const [previewData, setPreviewData] = useState<SignalPreviewResult | null>(null);

  const [recordingName, setRecordingName] = useState("");
  const [samplingRateInput, setSamplingRateInput] = useState<string>("");
  const [selectedChannel, setSelectedChannel] = useState<string>("");

  const [config, setConfig] = useState<AnalysisConfig>(DEFAULT_CFG);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [stages, setStages] = useState<StageProgressItem[]>([]);
  const [activeAnalysisId, setActiveAnalysisId] = useState<string | null>(null);

  useEffect(() => {
    api
      .getSettings()
      .then((s) => {
        if (s?.analysis_defaults) setConfig({ ...DEFAULT_CFG, ...s.analysis_defaults });
      })
      .catch(() => {});
  }, []);

  async function handleUploadAndPreview(fileA: File, fileB?: File | null) {
    setPrimaryFile(fileA);
    setSecondaryFile(fileB ?? null);
    setError(null);
    try {
      setBusy(true);
      const fd = new FormData();
      fd.append("file", fileA);
      if (fileB) fd.append("secondary_file", fileB);
      if (referenceFile) fd.append("reference_file", referenceFile);
      if (samplingRateInput.trim()) fd.append("sampling_rate", samplingRateInput.trim());

      const up = await api.uploadSignal(fd);
      setUploadMeta(up);
      setRecordingName(fileA.name.replace(/\.[^.]+$/, ""));
      setSelectedChannel(up.selected_channel);
      if (up.inferred_sampling_rate) {
        setSamplingRateInput(String(up.inferred_sampling_rate));
      } else {
        setSamplingRateInput("");
      }

      const prev = await api.previewSignal({
        file_path: up.file_path,
        sampling_rate: up.inferred_sampling_rate,
        channel_name: up.selected_channel,
      });
      setPreviewData(prev);
      setStep(2);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleRefreshPreview(nextFs?: number | null, nextChannel?: string) {
    if (!uploadMeta) return;
    try {
      setBusy(true);
      setError(null);
      const prev = await api.previewSignal({
        file_path: uploadMeta.file_path,
        sampling_rate: nextFs ?? (Number(samplingRateInput) || null),
        channel_name: nextChannel || selectedChannel,
      });
      setPreviewData(prev);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update signal preview");
    } finally {
      setBusy(false);
    }
  }

  async function handleRunAnalysis() {
    if (!uploadMeta) return;
    const fsVal = Number(samplingRateInput);
    if (!Number.isFinite(fsVal) || fsVal <= 1) {
      setError("Sampling frequency (Hz) could not be inferred; please enter it explicitly.");
      return;
    }

    try {
      setError(null);
      setBusy(true);
      const created = await api.createAnalysis({
        name: recordingName.trim() || uploadMeta.original_filename,
        file_path: uploadMeta.file_path,
        original_filename: uploadMeta.original_filename,
        sampling_rate: fsVal,
        channel_name: selectedChannel || uploadMeta.selected_channel,
        reference_file_path: uploadMeta.reference_file_path ?? null,
        config,
        run_sync: false,
      });

      setActiveAnalysisId(created.id);
      setStages(created.stage_progress_json || []);
      setStep(4);

      const es = new EventSource(`${API_BASE_URL}/analyses/${created.id}/events`);
      es.onmessage = (ev) => {
        try {
          const data = JSON.parse(ev.data);
          if (Array.isArray(data.stages)) setStages(data.stages);
          if (data.status === "completed") {
            es.close();
            setTimeout(() => {
              router.push(`/app/analyses/${created.id}`);
            }, 350);
          } else if (data.status === "failed") {
            es.close();
            setError(data.error_message || "Analysis pipeline failed.");
            setBusy(false);
          }
        } catch {
          // ignore malformed chunk
        }
      };
      es.onerror = async () => {
        es.close();
        try {
          const latest = await api.getAnalysis(created.id);
          setStages(latest.stage_progress_json || []);
          if (latest.status === "completed") {
            router.push(`/app/analyses/${created.id}`);
          } else if (latest.status === "failed") {
            setError(latest.error_message || "Analysis pipeline failed.");
            setBusy(false);
          }
        } catch {
          setBusy(false);
        }
      };
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start analysis");
      setBusy(false);
    }
  }

  async function handleQuickSample(sampleName: string) {
    try {
      setBusy(true);
      setError(null);
      const res = await api.runDemoAnalysis(sampleName, true);
      router.push(`/app/analyses/${res.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to run built-in sample");
      setBusy(false);
    }
  }

  return (
    <PageContainer className="max-w-5xl">
      <WorkspaceHeader
        breadcrumbs={[{ label: "Overview", href: "/app" }, { label: "Analyze signal" }]}
        title="New reliability analysis"
        description="Upload an ECG file or launch a built-in fixture."
      />

      <div className="mb-6 grid grid-cols-3 gap-2">
        {[
          { num: 1, label: "1. Upload ECG" },
          { num: 2, label: "2. Preview & Configure" },
          { num: 4, label: "3. Pipeline Execution" },
        ].map((item) => {
          const active = step === item.num;
          const passed = step > item.num;
          return (
            <div
              key={item.num}
              className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                active
                  ? "border-[#187C69] bg-[#E5F3ED] text-[#187C69]"
                  : passed
                  ? "border-[#CBE3D8] bg-white text-[#1E7257]"
                  : "border-[#E5EAE6] bg-white text-[#55625B]"
              }`}
            >
              {item.label}
            </div>
          );
        })}
      </div>

      {error && <ErrorState message={error} className="mb-5" />}

      {step === 1 && (
        <div className="space-y-6">
          <Card className="p-6">
            <div className="mb-3 flex items-center gap-1.5">
              <h2 className="text-sm font-semibold text-[#1C2925]">Upload recording</h2>
              <HelpTip
                label="Supported file formats"
                text="Accepts single- or multi-channel .csv/.txt with optional time column, or paired WFDB .hea + .dat/.zip files."
              />
            </div>
            <SignalUploader
              selectedFile={primaryFile}
              secondaryFile={secondaryFile}
              referenceFile={referenceFile}
              onSelectReference={setReferenceFile}
              onSelectFiles={handleUploadAndPreview}
            />

            {busy && (
              <div role="status" aria-live="polite" className="mt-4 flex items-center gap-2 text-xs text-[#187C69]">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Parsing signal headers and computing preview…</span>
              </div>
            )}
          </Card>

          <Card className="p-5">
            <div className="flex items-center gap-1.5">
              <h3 className="text-sm font-semibold text-[#1C2925]">Quick fixtures</h3>
              <HelpTip
                label="About built-in fixtures"
                text="Deterministic ECG recordings stored locally in data/datasets/sample_ecg/ for instant judge evaluation."
              />
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              {[
                {
                  file: "demo_mixed_ecg.csv",
                  title: "Mixed Artifacts (45s)",
                  meta: "Drift, HF noise, 60 Hz, spike",
                },
                {
                  file: "demo_clean_ecg.csv",
                  title: "Clean Reference (30s)",
                  meta: "250 Hz clean P-QRS-T",
                },
                {
                  file: "demo_unreliable_ecg.csv",
                  title: "Severe Failure (30s)",
                  meta: "Flatline, clipping, heavy noise",
                },
              ].map((s) => (
                <button
                  key={s.file}
                  type="button"
                  disabled={busy}
                  onClick={() => handleQuickSample(s.file)}
                  className="flex flex-col items-start rounded-xl border border-[#E5EAE6] bg-[#F6F8F6] p-3.5 text-left transition hover:border-[#187C69] hover:bg-white"
                >
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#187C69]">
                    <Play className="h-3 w-3" aria-hidden="true" />
                    {s.title}
                  </span>
                  <span className="mt-1 text-[11px] text-[#55625B]">{s.meta}</span>
                </button>
              ))}
            </div>
          </Card>
        </div>
      )}

      {step === 2 && uploadMeta && previewData && (
        <div className="space-y-6">
          <Card className="p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[#1C2925]">
                Signal preview
              </h2>
              <button
                type="button"
                onClick={() => setStep(1)}
                className="text-xs font-medium text-[#55625B] hover:text-[#1C2925]"
              >
                ← Choose another file
              </button>
            </div>

            <div className="mb-5 grid gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="rec-name-input" className="mb-1 block text-xs font-medium text-[#3B4942]">
                  Recording name
                </label>
                <input
                  id="rec-name-input"
                  type="text"
                  value={recordingName}
                  onChange={(e) => setRecordingName(e.target.value)}
                  className="h-9 w-full rounded-xl border border-[#E5EAE6] bg-white px-3 text-xs text-[#1C2925] focus:border-[#187C69] focus:outline-none"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center gap-1.5">
                  <label htmlFor="fs-input" className="text-xs font-medium text-[#3B4942]">
                    Sampling frequency (Hz)
                  </label>
                  <HelpTip
                    label="Sampling rate inference"
                    text="Inferred from uniform time columns when present; otherwise specify Hz manually (e.g. 250 or 360 Hz)."
                  />
                  {uploadMeta.needs_sampling_rate && (
                    <span className="text-xs text-[#9C3230]">* Required</span>
                  )}
                </div>
                <div className="flex gap-2">
                  <input
                    id="fs-input"
                    type="number"
                    min={10}
                    max={10000}
                    step="any"
                    placeholder="e.g. 250 or 360"
                    value={samplingRateInput}
                    onChange={(e) => setSamplingRateInput(e.target.value)}
                    className={`h-9 w-full rounded-xl border px-3 font-mono text-xs text-[#1C2925] focus:outline-none ${
                      uploadMeta.needs_sampling_rate && !samplingRateInput
                        ? "border-[#D98A37] bg-[#FDF3E7]/40"
                        : "border-[#E5EAE6] bg-white focus:border-[#187C69]"
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => handleRefreshPreview(Number(samplingRateInput) || null, selectedChannel)}
                    className="shrink-0 rounded-xl border border-[#E5EAE6] bg-[#F6F8F6] px-3 text-xs font-medium text-[#1C2925] hover:bg-[#EFF2F0]"
                  >
                    Apply
                  </button>
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center gap-1.5">
                  <label htmlFor="channel-select" className="text-xs font-medium text-[#3B4942]">
                    ECG channel
                  </label>
                  <HelpTip
                    label="Channel selection"
                    text="Pick which numeric lead/channel column to evaluate."
                  />
                </div>
                <select
                  id="channel-select"
                  value={selectedChannel}
                  onChange={(e) => {
                    setSelectedChannel(e.target.value);
                    handleRefreshPreview(Number(samplingRateInput) || null, e.target.value);
                  }}
                  className="h-9 w-full rounded-xl border border-[#E5EAE6] bg-white px-3 text-xs text-[#1C2925] focus:border-[#187C69] focus:outline-none"
                >
                  {uploadMeta.detected_channels.map((ch) => (
                    <option key={ch} value={ch}>
                      {ch}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <SignalPreview preview={previewData} />
          </Card>

          <Card className="p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sliders className="h-4 w-4 text-[#187C69]" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-[#1C2925]">Analysis configuration</h3>
                <HelpTip
                  label="Default pipeline settings"
                  text="Defaults use 5s sliding windows with 50% overlap, separate 0.5–40 Hz bandpass copy, all 6 rule detectors, and local Random Forest blending."
                />
              </div>
              <button
                type="button"
                aria-expanded={showAdvanced}
                onClick={() => setShowAdvanced((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#187C69] hover:underline"
              >
                <span>{showAdvanced ? "Hide advanced" : "Advanced settings"}</span>
                {showAdvanced ? (
                  <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-[#E5EAE6] bg-[#F6F8F6] p-3 text-xs">
                <span className="text-[#55625B]">Window / Overlap</span>
                <p className="mt-1 font-mono font-semibold text-[#1C2925]">
                  {config.window_seconds}s · {config.overlap_pct}%
                </p>
              </div>
              <Tooltip content="Creates a separate 0.5–40 Hz bandpass copy for beat detection; raw trace remains intact" side="top">
                <label className="flex w-full items-center justify-between rounded-xl border border-[#E5EAE6] bg-[#F6F8F6] p-3 text-xs">
                  <span className="font-medium text-[#1C2925]">Bandpass Filter</span>
                  <input
                    type="checkbox"
                    checked={config.apply_filter}
                    onChange={(e) => setConfig({ ...config, apply_filter: e.target.checked })}
                    className="accent-[#187C69]"
                  />
                </label>
              </Tooltip>
              <Tooltip content="Runs explicit detectors for drift, HF noise, powerline, clipping, flatline, and spikes" side="top">
                <label className="flex w-full items-center justify-between rounded-xl border border-[#E5EAE6] bg-[#F6F8F6] p-3 text-xs">
                  <span className="font-medium text-[#1C2925]">Artifact Detectors</span>
                  <input
                    type="checkbox"
                    checked={config.artifact_detection_enabled}
                    onChange={(e) =>
                      setConfig({ ...config, artifact_detection_enabled: e.target.checked })
                    }
                    className="accent-[#187C69]"
                  />
                </label>
              </Tooltip>
              <Tooltip content="Blends 35% local Random Forest clean probability with rule penalties" side="top" align="right">
                <label className="flex w-full items-center justify-between rounded-xl border border-[#E5EAE6] bg-[#F6F8F6] p-3 text-xs">
                  <span className="font-medium text-[#1C2925]">ML Classifier</span>
                  <input
                    type="checkbox"
                    checked={config.ml_classifier_enabled}
                    onChange={(e) =>
                      setConfig({ ...config, ml_classifier_enabled: e.target.checked })
                    }
                    className="accent-[#187C69]"
                  />
                </label>
              </Tooltip>
            </div>

            {showAdvanced && (
              <div className="mt-4 grid gap-4 border-t border-[#E5EAE6] pt-4 sm:grid-cols-5">
                <div>
                  <label htmlFor="cfg-win" className="mb-1 block text-[11px] text-[#55625B]">
                    Window (s)
                  </label>
                  <input
                    id="cfg-win"
                    type="number"
                    min={2}
                    max={20}
                    step={0.5}
                    value={config.window_seconds}
                    onChange={(e) =>
                      setConfig({ ...config, window_seconds: Number(e.target.value) || 5 })
                    }
                    className="h-8 w-full rounded-lg border border-[#E5EAE6] px-2.5 font-mono text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="cfg-ov" className="mb-1 block text-[11px] text-[#55625B]">
                    Overlap (%)
                  </label>
                  <input
                    id="cfg-ov"
                    type="number"
                    min={0}
                    max={80}
                    step={10}
                    value={config.overlap_pct}
                    onChange={(e) =>
                      setConfig({ ...config, overlap_pct: Number(e.target.value) || 50 })
                    }
                    className="h-8 w-full rounded-lg border border-[#E5EAE6] px-2.5 font-mono text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="cfg-notch" className="mb-1 block text-[11px] text-[#55625B]">
                    Notch filter
                  </label>
                  <select
                    id="cfg-notch"
                    value={config.notch_freq_hz ?? "none"}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        notch_freq_hz:
                          e.target.value === "none" ? null : Number(e.target.value),
                      })
                    }
                    className="h-8 w-full rounded-lg border border-[#E5EAE6] bg-white px-2.5 text-xs"
                  >
                    <option value="none">None</option>
                    <option value="50">50 Hz (EU/Asia)</option>
                    <option value="60">60 Hz (US)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="cfg-clean" className="mb-1 block text-[11px] text-[#55625B]">
                    Clean threshold
                  </label>
                  <input
                    id="cfg-clean"
                    type="number"
                    min={60}
                    max={95}
                    value={config.clean_threshold}
                    onChange={(e) =>
                      setConfig({ ...config, clean_threshold: Number(e.target.value) || 80 })
                    }
                    className="h-8 w-full rounded-lg border border-[#E5EAE6] px-2.5 font-mono text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="cfg-deg" className="mb-1 block text-[11px] text-[#55625B]">
                    Degraded threshold
                  </label>
                  <input
                    id="cfg-deg"
                    type="number"
                    min={20}
                    max={75}
                    value={config.degraded_threshold}
                    onChange={(e) =>
                      setConfig({ ...config, degraded_threshold: Number(e.target.value) || 50 })
                    }
                    className="h-8 w-full rounded-lg border border-[#E5EAE6] px-2.5 font-mono text-xs"
                  />
                </div>
              </div>
            )}

            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={handleRunAnalysis}
                className="inline-flex items-center gap-2 rounded-xl bg-[#187C69] px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-[#136455] disabled:opacity-60"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Run reliability analysis</span>
              </button>
            </div>
          </Card>
        </div>
      )}

      {step === 4 && (
        <Card className="p-6">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-[#1C2925]">
                Executing backend pipeline
              </h2>
              <p className="mt-0.5 text-xs text-[#55625B]">
                Live stage telemetry ({activeAnalysisId})
              </p>
            </div>
            <Loader2 className="h-5 w-5 animate-spin text-[#187C69]" aria-hidden="true" />
          </div>

          <div aria-live="polite" className="space-y-2.5">
            {stages.map((st) => (
              <div
                key={st.key}
                className={`flex items-center justify-between rounded-xl border px-4 py-3 text-xs ${
                  st.status === "completed"
                    ? "border-[#CBE3D8] bg-[#E5F3ED]/60"
                    : st.status === "in_progress"
                    ? "border-[#187C69] bg-white"
                    : st.status === "failed"
                    ? "border-[#F0C1C0] bg-[#FBECEB]"
                    : "border-[#E5EAE6] bg-[#F6F8F6]"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  {st.status === "completed" ? (
                    <CheckCircle2 className="h-4 w-4 text-[#1E7257]" aria-hidden="true" />
                  ) : st.status === "in_progress" ? (
                    <Loader2 className="h-4 w-4 animate-spin text-[#187C69]" aria-hidden="true" />
                  ) : st.status === "failed" ? (
                    <XCircle className="h-4 w-4 text-[#D75B59]" aria-hidden="true" />
                  ) : (
                    <CircleDot className="h-4 w-4 text-[#B6C2BB]" aria-hidden="true" />
                  )}
                  <span className="font-medium text-[#1C2925]">{st.label}</span>
                </div>
                <span className="text-[11px] text-[#3B4942]">
                  {st.detail || (st.status === "pending" ? "Queued" : "")}
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}
    </PageContainer>
  );
}
