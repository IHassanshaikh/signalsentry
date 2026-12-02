"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, HardDrive, Save, ShieldCheck, Trash2 } from "lucide-react";
import { PageContainer, WorkspaceHeader } from "@/components/layout/WorkspaceHeader";
import { Card, CardHeader } from "@/components/ui/Card";
import { ConfirmationDialog } from "@/components/ui/ConfirmationDialog";
import { ErrorState, LoadingState } from "@/components/ui/States";
import { HelpTip } from "@/components/ui/Tooltip";
import { api } from "@/lib/api";
import type { SettingsPayload } from "@/lib/types";
import { formatBytes } from "@/lib/utils";

export default function SettingsPage() {
  const [settings, setSettings] = useState<SettingsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [clearDialog, setClearDialog] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    try {
      setLoading(true);
      setError(null);
      setSettings(await api.getSettings());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load settings");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!settings) return;
    try {
      setSaving(true);
      setError(null);
      const updated = await api.updateSettings({
        analysis_defaults: settings.analysis_defaults,
        workspace_profile: settings.workspace_profile,
      });
      setSettings(updated);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2200);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save settings");
    } finally {
      setSaving(false);
    }
  }

  async function handleClearAll() {
    try {
      setClearing(true);
      await api.clearLocalData();
      setClearDialog(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to clear data");
    } finally {
      setClearing(false);
    }
  }

  if (loading || !settings) {
    return (
      <PageContainer>
        {error ? <ErrorState message={error} onRetry={load} /> : <LoadingState label="Loading local settings…" />}
      </PageContainer>
    );
  }

  const d = settings.analysis_defaults;

  return (
    <PageContainer className="max-w-4xl space-y-6">
      <WorkspaceHeader
        breadcrumbs={[{ label: "Overview", href: "/app" }, { label: "Settings" }]}
        title="Settings & local storage"
        description="Configure analysis defaults, inspect local SQLite storage footprint, and manage workspace data."
      />

      {error && <ErrorState message={error} />}

      {/* Analysis defaults */}
      <form onSubmit={handleSave}>
        <Card>
          <CardHeader
            title="Analysis defaults"
            subtitle="Persisted in SQLite settings table and applied automatically to new uploads"
            action={
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#187C69] px-4 py-2 text-xs font-medium text-white hover:bg-[#136455] disabled:opacity-60"
              >
                {savedNotice ? (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>Saved</span>
                  </>
                ) : (
                  <>
                    <Save className="h-3.5 w-3.5" />
                    <span>{saving ? "Saving…" : "Save defaults"}</span>
                  </>
                )}
              </button>
            }
          />
          <div className="grid gap-4 p-5 sm:grid-cols-3">
            <div>
              <label htmlFor="settings-win" className="mb-1 block text-xs font-medium text-[#3B4942]">
                Window duration (s)
              </label>
              <input
                id="settings-win"
                name="windowSeconds"
                type="number"
                min={2}
                max={30}
                step={0.5}
                value={d.window_seconds}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    analysis_defaults: { ...d, window_seconds: Number(e.target.value) || 5 },
                  })
                }
                className="h-9 w-full rounded-xl border border-[#E5EAE6] px-3 font-mono text-xs"
              />
            </div>

            <div>
              <label htmlFor="settings-overlap" className="mb-1 block text-xs font-medium text-[#3B4942]">
                Window overlap (%)
              </label>
              <input
                id="settings-overlap"
                name="overlapPct"
                type="number"
                min={0}
                max={80}
                step={10}
                value={d.overlap_pct}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    analysis_defaults: { ...d, overlap_pct: Number(e.target.value) || 50 },
                  })
                }
                className="h-9 w-full rounded-xl border border-[#E5EAE6] px-3 font-mono text-xs"
              />
            </div>

            <div>
              <label htmlFor="settings-notch" className="mb-1 block text-xs font-medium text-[#3B4942]">
                Default notch filter
              </label>
              <select
                id="settings-notch"
                name="notchFreq"
                value={d.notch_freq_hz ?? "none"}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    analysis_defaults: {
                      ...d,
                      notch_freq_hz: e.target.value === "none" ? null : Number(e.target.value),
                    },
                  })
                }
                className="h-9 w-full rounded-xl border border-[#E5EAE6] bg-white px-3 text-xs"
              >
                <option value="none">Disabled</option>
                <option value="50">50 Hz</option>
                <option value="60">60 Hz</option>
              </select>
            </div>

            <div>
              <label htmlFor="settings-clean-thresh" className="mb-1 block text-xs font-medium text-[#3B4942]">
                Clean score threshold
              </label>
              <input
                id="settings-clean-thresh"
                name="cleanThreshold"
                type="number"
                min={60}
                max={95}
                value={d.clean_threshold}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    analysis_defaults: { ...d, clean_threshold: Number(e.target.value) || 80 },
                  })
                }
                className="h-9 w-full rounded-xl border border-[#E5EAE6] px-3 font-mono text-xs"
              />
            </div>

            <div>
              <label htmlFor="settings-deg-thresh" className="mb-1 block text-xs font-medium text-[#3B4942]">
                Degraded score threshold
              </label>
              <input
                id="settings-deg-thresh"
                name="degradedThreshold"
                type="number"
                min={20}
                max={75}
                value={d.degraded_threshold}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    analysis_defaults: { ...d, degraded_threshold: Number(e.target.value) || 50 },
                  })
                }
                className="h-9 w-full rounded-xl border border-[#E5EAE6] px-3 font-mono text-xs"
              />
            </div>

            <div className="flex items-center justify-between rounded-xl border border-[#E5EAE6] bg-[#F6F8F6] px-3.5 py-2 text-xs">
              <div className="inline-flex items-center gap-1.5">
                <label htmlFor="settings-ml-toggle" className="font-medium text-[#1C2925]">
                  ML quality classifier
                </label>
                <HelpTip label="ML classifier default" text="Blends local Random Forest clean probability (35%) with rule-based penalties (65%)." align="right" />
              </div>
              <input
                id="settings-ml-toggle"
                type="checkbox"
                checked={d.ml_classifier_enabled}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    analysis_defaults: { ...d, ml_classifier_enabled: e.target.checked },
                  })
                }
                className="accent-[#187C69]"
              />
            </div>
          </div>
        </Card>
      </form>

      {/* Storage */}
      <Card>
        <CardHeader
          title="Local storage & SQLite database"
          subtitle="Recordings stay on disk while metadata and segment scores are indexed in SQLite"
          action={<HardDrive className="h-4 w-4 text-[#187C69]" />}
        />
        <div className="space-y-3 p-5 text-xs">
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-[#E5EAE6] bg-[#F6F8F6] p-3">
              <span className="text-[#77827C]">SQLite Database</span>
              <p className="mt-1 font-mono font-semibold text-[#1C2925]">
                {formatBytes(settings.storage.database_bytes)}
              </p>
            </div>
            <div className="rounded-xl border border-[#E5EAE6] bg-[#F6F8F6] p-3">
              <span className="text-[#77827C]">Uploaded Recordings</span>
              <p className="mt-1 font-mono font-semibold text-[#1C2925]">
                {formatBytes(settings.storage.uploads_bytes)}
              </p>
            </div>
            <div className="rounded-xl border border-[#E5EAE6] bg-[#F6F8F6] p-3">
              <span className="text-[#77827C]">Processed Waveforms</span>
              <p className="mt-1 font-mono font-semibold text-[#1C2925]">
                {formatBytes(settings.storage.processed_bytes)}
              </p>
            </div>
            <div className="rounded-xl border border-[#E5EAE6] bg-[#F6F8F6] p-3">
              <span className="text-[#77827C]">Total Storage Used</span>
              <p className="mt-1 font-mono font-semibold text-[#187C69]">
                {formatBytes(settings.storage.total_bytes)}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-[#E5EAE6] bg-[#F6F8F6] p-3 font-mono text-[11px] text-[#54615B]">
            <p>DB Path: {settings.storage.database_path}</p>
            <p className="mt-0.5">Uploads Folder: {settings.storage.uploads_dir}</p>
          </div>
        </div>
      </Card>

      {/* Privacy & Data Management */}
      <Card>
        <CardHeader
          title="Privacy & local data retention"
          subtitle="All waveform parsing, DSP filtering, and ML inference run locally"
          action={<ShieldCheck className="h-4 w-4 text-[#187C69]" />}
        />
        <div className="flex flex-wrap items-center justify-between gap-4 p-5 text-xs">
          <div>
            <p className="font-medium text-[#1C2925]">
              Local Processing Status: Active (Zero External APIs)
            </p>
            <p className="mt-1 text-[#77827C]">
              Uploaded ECG files never leave your machine. Clearing data removes analyses, evaluations, and cached uploads while keeping built-in sample fixtures.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setClearDialog(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#F0C1C0] bg-[#FBECEB] px-4 py-2 font-medium text-[#B94341] hover:bg-[#F7D7D5]"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Clear all data</span>
          </button>
        </div>
      </Card>

      {/* About */}
      <Card className="p-5 text-xs">
        <h3 className="text-sm font-semibold text-[#1C2925]">About SignalSentry</h3>
        <div className="mt-3 grid gap-2 text-[#54615B] sm:grid-cols-2">
          <p>
            Application Version: <span className="font-mono text-[#1C2925]">v{settings.about.app_version}</span>
          </p>
          <p>
            Python Engine Version: <span className="font-mono text-[#1C2925]">v{settings.about.engine_version}</span>
          </p>
        </div>
        <div className="mt-3 border-t border-[#E5EAE6] pt-3">
          <p className="font-medium text-[#1C2925]">Dataset Attributions</p>
          <ul className="mt-1 list-disc space-y-1 pl-4 text-[#77827C]">
            {settings.about.dataset_attribution.map((attr) => (
              <li key={attr}>{attr}</li>
            ))}
          </ul>
        </div>
      </Card>

      <ConfirmationDialog
        open={clearDialog}
        title="Clear all local analyses and evaluations?"
        description="This permanently deletes all saved analyses, segments, artifacts, evaluations, and uploaded files from your local workspace."
        confirmLabel="Clear all local data"
        danger
        loading={clearing}
        onCancel={() => setClearDialog(false)}
        onConfirm={handleClearAll}
      />
    </PageContainer>
  );
}
