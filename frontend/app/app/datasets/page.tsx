"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Database, Download, Eye, Play, Upload } from "lucide-react";
import { PageContainer, WorkspaceHeader } from "@/components/layout/WorkspaceHeader";
import { ECGWaveform } from "@/components/signals/ECGWaveform";
import { Card } from "@/components/ui/Card";
import { ErrorState, LoadingState } from "@/components/ui/States";
import { HelpTip, Tooltip } from "@/components/ui/Tooltip";
import { api } from "@/lib/api";
import type { DatasetInfo } from "@/lib/types";

export default function DatasetLabPage() {
  const router = useRouter();
  const [datasets, setDatasets] = useState<DatasetInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);
  const [analyzingId, setAnalyzingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<Awaited<
    ReturnType<typeof api.previewDatasetRecord>
  > | null>(null);

  async function refresh() {
    try {
      setLoading(true);
      setError(null);
      setDatasets(await api.listDatasets());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load datasets");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refresh();
  }, []);

  async function handleDownload(key: string) {
    try {
      setDownloadingKey(key);
      setError(null);
      await api.downloadDataset(key);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "PhysioNet download failed");
    } finally {
      setDownloadingKey(null);
    }
  }

  async function handleImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setError(null);
      const fd = new FormData();
      fd.append("file", file);
      await api.importDatasetFile(fd);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed");
    }
  }

  async function handlePreview(datasetKey: string, recordId: string) {
    try {
      setError(null);
      const p = await api.previewDatasetRecord(datasetKey, recordId);
      setPreview(p);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Preview failed");
    }
  }

  async function handleAnalyze(datasetKey: string, recordId: string) {
    try {
      setAnalyzingId(`${datasetKey}:${recordId}`);
      const res = await api.analyzeDatasetRecord(datasetKey, recordId);
      router.push(`/app/analyses/${res.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Analysis failed");
      setAnalyzingId(null);
    }
  }

  return (
    <PageContainer className="space-y-6">
      <WorkspaceHeader
        breadcrumbs={[{ label: "Overview", href: "/app" }, { label: "Datasets" }]}
        title="Dataset lab"
        description="Preview and analyze local fixtures or PhysioNet MIT-BIH & NSTDB records."
        actions={
          <Tooltip content="Import .csv, .txt, or WFDB .hea/.dat into data/datasets/custom/" side="bottom" align="right">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#E5EAE6] bg-white px-4 py-2 text-xs font-medium text-[#1C2925] transition hover:bg-[#F6F8F6]">
              <Upload className="h-3.5 w-3.5 text-[#187C69]" aria-hidden="true" />
              <span>Import local CSV / WFDB</span>
              <input type="file" accept=".csv,.txt,.hea,.dat" className="hidden" onChange={handleImport} />
            </label>
          </Tooltip>
        }
      />

      {error && <ErrorState message={error} onRetry={refresh} />}

      {preview && (
        <Card className="p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#1C2925]">
                Record preview: {preview.record_id} ({preview.filename})
              </h3>
              <p className="text-xs text-[#77827C]">
                Channel {preview.channel_name} · {preview.sampling_rate} Hz · {preview.duration_seconds}s total ({preview.sample_count.toLocaleString()} samples)
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleAnalyze(preview.dataset_key, preview.record_id)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#187C69] px-3.5 py-1.5 text-xs font-medium text-white"
              >
                <Play className="h-3 w-3" />
                <span>Analyze this record</span>
              </button>
              <button
                type="button"
                onClick={() => setPreview(null)}
                className="text-xs text-[#77827C] hover:text-[#1C2925]"
              >
                Close
              </button>
            </div>
          </div>
          <ECGWaveform
            waveform={{
              analysis_id: "ds-preview",
              sampling_rate: preview.sampling_rate,
              duration_seconds: preview.times[preview.times.length - 1] || 30,
              total_samples: preview.sample_count,
              start_time: preview.times[0] || 0,
              end_time: preview.times[preview.times.length - 1] || 30,
              downsampled: true,
              returned_points: preview.times.length,
              times: preview.times,
              raw: preview.values,
            }}
            viewStart={preview.times[0] || 0}
            viewEnd={preview.times[preview.times.length - 1] || 30}
            showFiltered={false}
            showOverlays={false}
            height={230}
          />
        </Card>
      )}

      {loading ? (
        <LoadingState label="Scanning local dataset repositories…" />
      ) : (
        <div className="space-y-5">
          {datasets.map((ds) => (
            <Card key={ds.key} className="p-6">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E5EAE6] pb-4">
                <div className="max-w-2xl">
                  <div className="flex items-center gap-2.5">
                    <Database className="h-4 w-4 text-[#187C69]" aria-hidden="true" />
                    <h2 className="text-base font-semibold text-[#1C2925]">{ds.name}</h2>
                    <HelpTip label={`${ds.name} source details`} text={`${ds.license} · ${ds.attribution}`} />
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
                        ds.status === "ready"
                          ? "border-[#B9E2D4] bg-[#E6F4EF] text-[#278A6A]"
                          : "border-[#E5EAE6] bg-[#F6F8F6] text-[#77827C]"
                      }`}
                    >
                      {ds.status === "ready"
                        ? `${ds.records.length} record(s) ready`
                        : ds.status.replace("_", " ")}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-[#54615B]">{ds.description}</p>
                  <p className="mt-2 text-[11px] text-[#77827C]">
                    <strong className="text-[#54615B]">License:</strong> {ds.license} ·{" "}
                    <strong className="text-[#54615B]">Attribution:</strong> {ds.attribution}
                  </p>
                </div>

                {ds.available_remote_records.length > 0 && (
                  <button
                    type="button"
                    disabled={downloadingKey === ds.key}
                    onClick={() => handleDownload(ds.key)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBE3D8] bg-[#E5F3ED] px-4 py-2 text-xs font-medium text-[#187C69] transition hover:bg-[#D5EDE4] disabled:opacity-60"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>
                      {downloadingKey === ds.key
                        ? "Downloading via PhysioNet…"
                        : ds.records.length > 0
                        ? "Sync PhysioNet subset"
                        : "Download PhysioNet subset"}
                    </span>
                  </button>
                )}
              </div>

              {ds.records.length > 0 ? (
                <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {ds.records.map((rec) => (
                    <div
                      key={rec.record_id}
                      className="flex items-center justify-between rounded-xl border border-[#E5EAE6] bg-[#F6F8F6] px-3.5 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-[#1C2925]">
                          {rec.record_id}
                        </p>
                        <p className="text-[11px] uppercase text-[#77827C]">
                          {rec.format} · {rec.filename}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <Tooltip content="Preview first 30s raw waveform" side="top">
                          <button
                            type="button"
                            aria-label={`Preview record ${rec.record_id}`}
                            onClick={() => handlePreview(ds.key, rec.record_id)}
                            className="rounded-lg border border-[#E5EAE6] bg-white px-2.5 py-1 text-[11px] font-medium text-[#1C2925] hover:bg-[#EFF2F0]"
                          >
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </Tooltip>
                        <Tooltip content="Run full 7-stage quality analysis on this record" side="top" align="right">
                          <button
                            type="button"
                            disabled={analyzingId === `${ds.key}:${rec.record_id}`}
                            onClick={() => handleAnalyze(ds.key, rec.record_id)}
                            className="rounded-lg bg-[#187C69] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#136455] disabled:opacity-50"
                          >
                            {analyzingId === `${ds.key}:${rec.record_id}` ? "…" : "Analyze"}
                          </button>
                        </Tooltip>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="mt-4 text-xs text-[#77827C]">
                  No local records stored yet in <code className="font-mono">{ds.local_dir}</code>.
                </p>
              )}
            </Card>
          ))}
        </div>
      )}
    </PageContainer>
  );
}
