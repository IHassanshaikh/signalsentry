"use client";

import type { ArtifactRollupItem } from "@/lib/types";
import { HelpTip, Tooltip } from "@/components/ui/Tooltip";

const ARTIFACT_TIPS: Record<string, string> = {
  baseline_wander: "Triggered when <0.55 Hz drift power ratio >= 0.28 or median baseline swing >= 0.45x QRS height.",
  high_freq_noise: "Triggered when >40 Hz spectral energy >= 0.16 or high zero-crossing rate degrades QRS clarity.",
  powerline_interference: "Triggered when 50/60 Hz narrowband peak exceeds neighboring spectral flanks by >= 3.2x (requires fs >= 110 Hz).",
  clipping: "Triggered when consecutive samples saturate near min/max rails with near-zero slope.",
  flatline: "Triggered when 0.25s rolling sub-window variance collapses below noise floor across >= 10% of a segment.",
  transient_artifact: "Triggered when impulse amplitude or derivative spikes exceed 2.0x physiological P97 QRS envelope.",
};

export function ArtifactCard({
  item,
  onJumpToInterval,
}: {
  item: ArtifactRollupItem;
  onJumpToInterval?: (start: number, end: number) => void;
}) {
  const sevStyle =
    item.severity === "High"
      ? "bg-[#FBECEB] text-[#9C3230] border-[#F0C1C0]"
      : item.severity === "Moderate"
      ? "bg-[#FDF3E7] text-[#9A5B13] border-[#F1D2AC]"
      : item.severity === "Low"
      ? "bg-[#EFF4F1] text-[#187C69] border-[#CBE3D8]"
      : "bg-[#F6F8F6] text-[#55625B] border-[#E5EAE6]";

  return (
    <div className="flex flex-col justify-between rounded-2xl border border-[#E5EAE6] bg-white p-4">
      <div>
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <h4 className="text-sm font-semibold text-[#1C2925]">{item.label}</h4>
            <HelpTip
              label={`${item.label} rule threshold`}
              text={ARTIFACT_TIPS[item.artifact_type] || "Algorithmic threshold check."}
            />
          </div>
          <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${sevStyle}`}>
            {item.detected ? item.severity : "Clear"}
          </span>
        </div>

        <dl className="mt-3 grid grid-cols-2 gap-2 border-y border-[#F0F4F1] py-2 text-xs">
          <div>
            <dt className="text-[#55625B]">Detected</dt>
            <dd className="mt-0.5 font-medium text-[#1C2925]">{item.detected ? "Yes" : "No"}</dd>
          </div>
          <div>
            <dt className="text-[#55625B]">Affected</dt>
            <dd className="mt-0.5 font-mono font-medium tabular-nums text-[#1C2925]">
              {item.affected_duration_seconds.toFixed(1)}s
            </dd>
          </div>
        </dl>

        <p className="mt-2.5 text-xs leading-relaxed text-[#3B4942]">{item.evidence}</p>
      </div>

      {item.intervals.length > 0 && onJumpToInterval && (
        <div className="mt-3 flex flex-wrap gap-1.5 pt-1">
          {item.intervals.slice(0, 4).map(([s, e], i) => (
            <Tooltip key={`${s}-${e}-${i}`} content="Jump waveform viewport to this interval" side="top">
              <button
                type="button"
                onClick={() => onJumpToInterval(Math.max(0, s - 0.5), e + 0.5)}
                className="rounded-lg border border-[#E5EAE6] bg-[#F6F8F6] px-2 py-0.5 font-mono text-[11px] tabular-nums text-[#187C69] transition hover:border-[#187C69] hover:bg-[#E5F3ED]"
              >
                {s.toFixed(1)}–{e.toFixed(1)}s
              </button>
            </Tooltip>
          ))}
        </div>
      )}
    </div>
  );
}
