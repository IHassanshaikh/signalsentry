import type {
  AnalysisConfig,
  AnalysisItem,
  ArtifactEvent,
  AuthResponse,
  AuthUser,
  DatasetInfo,
  EvaluationItem,
  SegmentItem,
  SettingsPayload,
  SignalPreviewResult,
  SignalUploadResult,
  WaveformData,
} from "./types";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api";

const TOKEN_KEY = "signalsentry_auth_token";

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (token) window.localStorage.setItem(TOKEN_KEY, token);
    else window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage quota errors
  }
}

function authHeaders(extra?: HeadersInit): Headers {
  const headers = new Headers(extra);
  const tok = getStoredToken();
  if (tok && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${tok}`);
  }
  return headers;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: authHeaders(init?.headers),
    cache: "no-store",
  });
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (body?.detail) {
        detail = Array.isArray(body.detail)
          ? body.detail.map((d: { msg?: string }) => d.msg || "").filter(Boolean).join("; ")
          : String(body.detail);
      }
    } catch {
      // ignore non-json error body
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export const api = {
  health: () => request<{ status: string; version: string; engine_version: string }>("/health"),

  auth: {
    signup: (payload: {
      full_name: string;
      email: string;
      password: string;
      organization?: string;
      role?: "researcher" | "judge";
    }) =>
      request<AuthResponse>("/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
    login: (payload: { email: string; password: string }) =>
      request<AuthResponse>("/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }),
    judgeSignIn: (displayName?: string) =>
      request<AuthResponse>("/auth/judge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ display_name: displayName || null }),
      }),
    me: () => request<AuthUser>("/auth/me"),
    logout: () => request<{ status: string }>("/auth/logout", { method: "POST" }),
  },

  uploadSignal: async (formData: FormData): Promise<SignalUploadResult> => {
    const res = await fetch(`${API_BASE_URL}/signals/upload`, {
      method: "POST",
      headers: authHeaders(),
      body: formData,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err?.detail || `Upload failed (${res.status})`);
    }
    return res.json();
  },

  previewSignal: (payload: {
    file_path: string;
    sampling_rate?: number | null;
    channel_name?: string | null;
    max_points?: number;
  }) =>
    request<SignalPreviewResult>("/signals/preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  createAnalysis: (payload: {
    name: string;
    file_path: string;
    original_filename: string;
    sampling_rate: number;
    channel_name: string;
    dataset_name?: string | null;
    reference_file_path?: string | null;
    config: AnalysisConfig;
    run_sync?: boolean;
  }) =>
    request<AnalysisItem>("/analyses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  runDemoAnalysis: (sampleName = "demo_mixed_ecg.csv", runSync = true) =>
    request<AnalysisItem>(
      `/analyses/demo?sample_name=${encodeURIComponent(sampleName)}&run_sync=${runSync}`,
      { method: "POST" }
    ),

  listAnalyses: (params?: {
    search?: string;
    status?: string;
    dataset?: string;
    min_score?: number;
    max_score?: number;
  }) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.set("search", params.search);
    if (params?.status && params.status !== "All") qs.set("status", params.status);
    if (params?.dataset && params.dataset !== "All") qs.set("dataset", params.dataset);
    if (params?.min_score !== undefined) qs.set("min_score", String(params.min_score));
    if (params?.max_score !== undefined) qs.set("max_score", String(params.max_score));
    const q = qs.toString();
    return request<AnalysisItem[]>(`/analyses${q ? `?${q}` : ""}`);
  },

  getAnalysis: (id: string) => request<AnalysisItem>(`/analyses/${id}`),

  getWaveform: (
    id: string,
    opts?: {
      start?: number;
      end?: number;
      max_points?: number;
      include_filtered?: boolean;
      include_reference?: boolean;
    }
  ) => {
    const qs = new URLSearchParams();
    if (opts?.start !== undefined) qs.set("start", String(opts.start));
    if (opts?.end !== undefined) qs.set("end", String(opts.end));
    if (opts?.max_points !== undefined) qs.set("max_points", String(opts.max_points));
    if (opts?.include_filtered !== undefined) qs.set("include_filtered", String(opts.include_filtered));
    if (opts?.include_reference !== undefined) qs.set("include_reference", String(opts.include_reference));
    return request<WaveformData>(`/analyses/${id}/waveform?${qs.toString()}`);
  },

  getSegments: (id: string) => request<SegmentItem[]>(`/analyses/${id}/segments`),
  getArtifacts: (id: string) => request<ArtifactEvent[]>(`/analyses/${id}/artifacts`),

  rerunAnalysis: (id: string, config: AnalysisConfig, samplingRate?: number) =>
    request<AnalysisItem>(`/analyses/${id}/rerun?run_sync=true`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ config, sampling_rate: samplingRate ?? null }),
    }),

  deleteAnalysis: (id: string) =>
    request<{ status: string; id: string }>(`/analyses/${id}`, { method: "DELETE" }),

  compareAnalyses: (analysisAId: string, analysisBId: string) =>
    request<{
      analysis_a: AnalysisItem;
      analysis_b: AnalysisItem;
      deltas: { score_diff: number; clean_pct_diff: number; rejected_pct_diff: number };
      artifact_counts_a: Record<string, number>;
      artifact_counts_b: Record<string, number>;
      noise_metrics_a: Record<string, number>;
      noise_metrics_b: Record<string, number>;
    }>("/analyses/compare", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ analysis_a_id: analysisAId, analysis_b_id: analysisBId }),
    }),

  downloadGateExport: async (id: string, mode: "clean_only" | "clean_and_degraded", useFiltered: boolean) => {
    const res = await fetch(`${API_BASE_URL}/analyses/${id}/gate-export`, {
      method: "POST",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ mode, use_filtered: useFiltered }),
    });
    if (!res.ok) throw new Error("Gate export failed.");
    const metaHeader = res.headers.get("X-Gate-Metadata");
    const blob = await res.blob();
    return {
      blob,
      metadata: metaHeader ? JSON.parse(metaHeader) : null,
    };
  },

  listDatasets: () => request<DatasetInfo[]>("/datasets"),

  downloadDataset: (key: string) =>
    request<{ dataset_key: string; downloaded_records: string[] }>(`/datasets/${key}/download`, {
      method: "POST",
    }),

  importDatasetFile: async (formData: FormData) => {
    const res = await fetch(`${API_BASE_URL}/datasets/import`, {
      method: "POST",
      headers: authHeaders(),
      body: formData,
    });
    if (!res.ok) throw new Error("Dataset import failed.");
    return res.json();
  },

  previewDatasetRecord: (key: string, recordId: string) =>
    request<{
      dataset_key: string;
      record_id: string;
      filename: string;
      sampling_rate: number;
      channel_name: string;
      sample_count: number;
      duration_seconds: number;
      times: number[];
      values: number[];
    }>(`/datasets/${key}/records/${encodeURIComponent(recordId)}/preview`),

  analyzeDatasetRecord: (key: string, recordId: string, name?: string) =>
    request<AnalysisItem>(`/datasets/${key}/records/${encodeURIComponent(recordId)}/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: name ?? null, config: {} }),
    }),

  runEvaluation: (payload: {
    experiment_name: string;
    preset_type: string;
    dataset_name: string;
    records?: string[];
    noise_type: string;
    noise_intensity_db: number;
    window_seconds: number;
    model_name: string;
    random_seed: number;
  }) =>
    request<EvaluationItem>("/evaluations/run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  listEvaluations: () => request<EvaluationItem[]>("/evaluations"),
  getEvaluation: (id: string) => request<EvaluationItem>(`/evaluations/${id}`),
  compareEvaluations: (aId: string, bId: string) =>
    request<{
      evaluation_a: EvaluationItem;
      evaluation_b: EvaluationItem;
      primary_deltas: Record<string, number | null>;
    }>("/evaluations/compare", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ evaluation_a_id: aId, evaluation_b_id: bId }),
    }),

  getSettings: () => request<SettingsPayload>("/settings"),
  updateSettings: (payload: {
    analysis_defaults?: Partial<AnalysisConfig>;
    workspace_profile?: Partial<SettingsPayload["workspace_profile"]>;
  }) =>
    request<SettingsPayload>("/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  clearLocalData: () => request<{ status: string }>("/settings/clear-data", { method: "POST" }),
};
