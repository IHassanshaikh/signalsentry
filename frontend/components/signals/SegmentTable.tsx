"use client";

import type { SegmentItem } from "@/lib/types";
import { HelpTip } from "@/components/ui/Tooltip";
import { QualityStatusBadge } from "./QualityStatusBadge";

export function SegmentTable({
  segments,
  activeSegmentId,
  onSelectSegment,
}: {
  segments: SegmentItem[];
  activeSegmentId?: string | null;
  onSelectSegment: (segment: SegmentItem) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-[#E5EAE6] bg-white">
      <table className="w-full text-left text-xs">
        <thead>
          <tr className="border-b border-[#E5EAE6] bg-[#F6F8F6] text-[11px] font-semibold uppercase tracking-wider text-[#55625B]">
            <th className="px-4 py-3">Segment</th>
            <th className="px-4 py-3">
              <span className="inline-flex items-center gap-1">
                <span>Quality</span>
                <HelpTip label="Segment score info" text="0–100 score per 5s window (80+ Clean, 50–79 Degraded, <50 Unreliable)." />
              </span>
            </th>
            <th className="px-4 py-3">Status</th>
            <th className="px-4 py-3">Main finding</th>
            <th className="px-4 py-3 text-right">Est. BPM</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#EEF2EF]">
          {segments.map((seg) => {
            const active = activeSegmentId === seg.id;
            const bpm = Number(seg.feature_json?.estimated_bpm ?? 0);
            return (
              <tr
                key={seg.id}
                tabIndex={0}
                role="button"
                aria-label={`Focus waveform on segment ${seg.start_time.toFixed(1)} to ${seg.end_time.toFixed(1)} seconds, quality ${Math.round(seg.quality_score)}`}
                onClick={() => onSelectSegment(seg)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelectSegment(seg);
                  }
                }}
                className={`cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#187C69] ${
                  active ? "bg-[#E5F3ED]/60" : "hover:bg-[#F6F8F6]"
                }`}
              >
                <td className="px-4 py-3 font-mono font-medium tabular-nums text-[#1C2925]">
                  {seg.start_time.toFixed(1)}–{seg.end_time.toFixed(1)}s
                </td>
                <td className="px-4 py-3 font-mono font-semibold tabular-nums text-[#1C2925]">
                  {Math.round(seg.quality_score)}
                </td>
                <td className="px-4 py-3">
                  <QualityStatusBadge status={seg.quality_status} />
                </td>
                <td className="px-4 py-3 text-[#3B4942]">{seg.main_finding}</td>
                <td className="px-4 py-3 text-right font-mono tabular-nums text-[#55625B]">
                  {bpm > 0 ? `${bpm.toFixed(0)} bpm` : "—"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
