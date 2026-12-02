"use client";

import type { SignalPreviewResult } from "@/lib/types";
import { ECGWaveform } from "./ECGWaveform";

export function SignalPreview({ preview }: { preview: SignalPreviewResult }) {
  const duration =
    preview.duration_seconds ??
    (preview.sampling_rate ? preview.sample_count / preview.sampling_rate : preview.times[preview.times.length - 1] || 10);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-[#E5EAE6] bg-[#F6F8F6] px-3.5 py-2.5">
          <p className="text-[11px] text-[#77827C]">File name</p>
          <p className="mt-0.5 truncate text-xs font-semibold text-[#1C2925]">
            {preview.original_filename}
          </p>
        </div>
        <div className="rounded-xl border border-[#E5EAE6] bg-[#F6F8F6] px-3.5 py-2.5">
          <p className="text-[11px] text-[#77827C]">Duration</p>
          <p className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-[#1C2925]">
            {duration.toFixed(1)} s
          </p>
        </div>
        <div className="rounded-xl border border-[#E5EAE6] bg-[#F6F8F6] px-3.5 py-2.5">
          <p className="text-[11px] text-[#77827C]">Sampling rate</p>
          <p className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-[#1C2925]">
            {preview.sampling_rate ? `${preview.sampling_rate} Hz` : "Unspecified"}
          </p>
        </div>
        <div className="rounded-xl border border-[#E5EAE6] bg-[#F6F8F6] px-3.5 py-2.5">
          <p className="text-[11px] text-[#77827C]">Total samples / Channel</p>
          <p className="mt-0.5 font-mono text-xs font-semibold tabular-nums text-[#1C2925]">
            {preview.sample_count.toLocaleString()} · {preview.selected_channel}
          </p>
        </div>
      </div>

      {preview.validation_notes.length > 0 && (
        <div className="rounded-xl border border-[#E5EAE6] bg-[#E5F3ED]/60 px-3.5 py-2 text-xs text-[#187C69]">
          {preview.validation_notes.join(" ")}
        </div>
      )}

      <div className="rounded-2xl border border-[#E5EAE6] bg-white p-4">
        <ECGWaveform
          waveform={{
            analysis_id: "preview",
            sampling_rate: preview.sampling_rate || 250,
            duration_seconds: preview.times[preview.times.length - 1] || duration,
            total_samples: preview.sample_count,
            start_time: preview.times[0] || 0,
            end_time: preview.times[preview.times.length - 1] || duration,
            downsampled: true,
            returned_points: preview.times.length,
            times: preview.times,
            raw: preview.values,
          }}
          viewStart={preview.times[0] || 0}
          viewEnd={preview.times[preview.times.length - 1] || duration}
          showFiltered={false}
          showOverlays={false}
          height={230}
        />
      </div>
    </div>
  );
}
