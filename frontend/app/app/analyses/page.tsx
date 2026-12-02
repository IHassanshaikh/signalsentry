"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  GitCompareArrows,
  PlusCircle,
  Search,
  Trash2,
} from "lucide-react";
import { PageContainer, WorkspaceHeader } from "@/components/layout/WorkspaceHeader";
import { QualityStatusBadge } from "@/components/signals/QualityStatusBadge";
import { ConfirmationDialog } from "@/components/ui/ConfirmationDialog";
import { ExportMenu } from "@/components/ui/ExportMenu";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/States";
import { HelpTip, Tooltip } from "@/components/ui/Tooltip";
import { api } from "@/lib/api";
import type { AnalysisItem } from "@/lib/types";
import { formatDuration, formatRelativeDate } from "@/lib/utils";

function AnalysesHistoryContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialQuery = searchParams.get("search") || "";

  const [analyses, setAnalyses] = useState<AnalysisItem[]>([]);
  const [search, setSearch] = useState(initialQuery);
  const [statusFilter, setStatusFilter] = useState("All");
  const [datasetFilter, setDatasetFilter] = useState("All");
  const [minScore, setMinScore] = useState<string>("0");
  const [maxScore, setMaxScore] = useState<string>("100");

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<AnalysisItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadList = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await api.listAnalyses({
        search: search || undefined,
        status: statusFilter,
        dataset: datasetFilter,
        min_score: Number(minScore) || 0,
        max_score: Number(maxScore) || 100,
      });
      setAnalyses(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load analysis history");
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, datasetFilter, minScore, maxScore]);

  useEffect(() => {
    loadList();
  }, [loadList]);

  const datasets = Array.from(
    new Set(analyses.map((a) => a.dataset_name).filter((d): d is string => Boolean(d)))
  );

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) return [prev[1], id];
      return [...prev, id];
    });
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    try {
      setDeleting(true);
      await api.deleteAnalysis(deleteTarget.id);
      setSelectedIds((prev) => prev.filter((x) => x !== deleteTarget.id));
      setDeleteTarget(null);
      await loadList();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <PageContainer>
      <WorkspaceHeader
        breadcrumbs={[{ label: "Overview", href: "/app" }, { label: "Analyses" }]}
        title="Analysis history"
        description="Search, filter, compare, or export locally persisted ECG reliability runs."
        actions={
          <>
            {selectedIds.length === 2 && (
              <Link
                href={`/app/compare?a=${selectedIds[0]}&b=${selectedIds[1]}`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#187C69] bg-[#E5F3ED] px-4 py-2 text-xs font-medium text-[#187C69] transition hover:bg-[#D5EDE4]"
              >
                <GitCompareArrows className="h-3.5 w-3.5" />
                <span>Compare selected (2)</span>
              </Link>
            )}
            <Link
              href="/app/analyze"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#187C69] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#136455]"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              <span>New analysis</span>
            </Link>
          </>
        }
      />

      {/* Filter bar */}
      <div className="mb-5 grid gap-3 rounded-2xl border border-[#E5EAE6] bg-white p-4 sm:grid-cols-12">
        <div className="relative sm:col-span-4">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#77827C]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by recording or filename…"
            className="h-9 w-full rounded-xl border border-[#E5EAE6] bg-[#F6F8F6] pl-8 pr-3 text-xs focus:border-[#187C69] focus:bg-white focus:outline-none"
          />
        </div>
        <div className="sm:col-span-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 w-full rounded-xl border border-[#E5EAE6] bg-white px-3 text-xs"
          >
            <option value="All">All statuses</option>
            <option value="Clean">Clean</option>
            <option value="Degraded">Degraded</option>
            <option value="Unreliable">Unreliable</option>
          </select>
        </div>
        <div className="sm:col-span-3">
          <select
            value={datasetFilter}
            onChange={(e) => setDatasetFilter(e.target.value)}
            className="h-9 w-full rounded-xl border border-[#E5EAE6] bg-white px-3 text-xs"
          >
            <option value="All">All datasets / uploads</option>
            {datasets.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-2 sm:col-span-3">
          <span className="text-[11px] text-[#77827C]">Score</span>
          <input
            type="number"
            min={0}
            max={100}
            value={minScore}
            onChange={(e) => setMinScore(e.target.value)}
            className="h-9 w-16 rounded-xl border border-[#E5EAE6] px-2 font-mono text-xs"
          />
          <span className="text-xs text-[#77827C]">–</span>
          <input
            type="number"
            min={0}
            max={100}
            value={maxScore}
            onChange={(e) => setMaxScore(e.target.value)}
            className="h-9 w-16 rounded-xl border border-[#E5EAE6] px-2 font-mono text-xs"
          />
        </div>
      </div>

      {error && <ErrorState message={error} onRetry={loadList} className="mb-5" />}

      {loading ? (
        <LoadingState label="Querying local SQLite library…" />
      ) : analyses.length === 0 ? (
        <EmptyState
          title="No matching analyses found"
          description="Adjust your filters or upload a new ECG signal to populate the local research database."
          action={
            <Link
              href="/app/analyze"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#187C69] px-4 py-2 text-xs font-medium text-white"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              <span>Analyze signal</span>
            </Link>
          }
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[#E5EAE6] bg-white">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E5EAE6] bg-[#F6F8F6] text-[11px] font-semibold uppercase tracking-wider text-[#55625B]">
                <th className="w-12 px-4 py-3">
                  <span className="inline-flex items-center gap-1">
                    <span>Cmp</span>
                    <HelpTip label="Compare selection" text="Select any two recordings to compare quality and noise spectra side by side." align="left" />
                  </span>
                </th>
                <th className="px-4 py-3">Recording</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Score</th>
                <th className="px-4 py-3">Clean / Rejected</th>
                <th className="px-4 py-3">Duration</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF2EF]">
              {analyses.map((item) => {
                const checked = selectedIds.includes(item.id);
                return (
                  <tr key={item.id} className="hover:bg-[#F6F8F6]">
                    <td className="px-4 py-3">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSelect(item.id)}
                        title="Select two analyses to compare"
                        className="accent-[#187C69]"
                      />
                    </td>
                    <td
                      onClick={() => router.push(`/app/analyses/${item.id}`)}
                      className="cursor-pointer px-4 py-3"
                    >
                      <p className="font-semibold text-[#1C2925] hover:text-[#187C69]">
                        {item.name}
                      </p>
                      <p className="text-[11px] text-[#77827C]">
                        {item.original_filename} · {item.sampling_rate} Hz
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <QualityStatusBadge status={item.overall_status} />
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold tabular-nums text-[#1C2925]">
                      {Math.round(item.overall_score)} / 100
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-[#54615B]">
                      <span className="text-[#278A6A]">{item.clean_pct.toFixed(0)}%</span>
                      {" / "}
                      <span className="text-[#B94341]">{item.unreliable_pct.toFixed(0)}%</span>
                    </td>
                    <td className="px-4 py-3 font-mono tabular-nums text-[#54615B]">
                      {formatDuration(item.duration_seconds)}
                    </td>
                    <td className="px-4 py-3 text-[#77827C]">
                      {formatRelativeDate(item.created_at)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <Link
                          href={`/app/analyses/${item.id}`}
                          className="rounded-lg border border-[#E5EAE6] bg-white px-2.5 py-1 text-[11px] font-medium text-[#187C69] hover:bg-[#E5F3ED]"
                        >
                          Open
                        </Link>
                        <ExportMenu targetId={item.id} kind="analysis" label="Export" />
                        <Tooltip content="Delete analysis from local SQLite database" side="top" align="right">
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(item)}
                            aria-label={`Delete analysis ${item.name}`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[#E5EAE6] text-[#55625B] hover:border-[#F0C1C0] hover:bg-[#FBECEB] hover:text-[#B94341]"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </Tooltip>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        title="Delete analysis record?"
        description={`This permanently removes "${deleteTarget?.name}" and its cached segments/artifacts from local SQLite storage.`}
        confirmLabel="Delete analysis"
        danger
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
      />
    </PageContainer>
  );
}

export default function AnalysesHistoryPage() {
  return (
    <Suspense fallback={<PageContainer><LoadingState label="Loading history…" /></PageContainer>}>
      <AnalysesHistoryContent />
    </Suspense>
  );
}
