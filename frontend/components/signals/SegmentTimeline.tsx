"use client";

import type { TimelineBlock } from "@/lib/types";
import { HelpTip } from "@/components/ui/Tooltip";

export function SegmentTimeline({
  duration,
  blocks,
  viewStart,
  viewEnd,
  onSelectRange,
}: {
  duration: number;
  blocks: TimelineBlock[];
  viewStart: number;
  viewEnd: number;
  onSelectRange: (start: number, end: number) => void;
}) {
  const safeDur = Math.max(duration, 0.1);
  const vpLeft = (viewStart / safeDur) * 100;
  const vpWidth = Math.max(2, ((viewEnd - viewStart) / safeDur) * 100);

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((frac) => Number((frac * safeDur).toFixed(1)));

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs text-[#55625B]">
        <span className="inline-flex items-center gap-1.5">
          <span>Artifact timeline</span>
          <HelpTip
            label="How the artifact timeline works"
            text="Displays continuous recording quality from start to end. Click any colored region to jump the waveform viewport directly to that interval."
          />
        </span>
        <span className="font-mono text-[11px] tabular-nums">
          0s — {safeDur.toFixed(1)}s
        </span>
      </div>

      <div className="relative h-11 w-full overflow-hidden rounded-xl border border-[#E5EAE6] bg-[#F6F8F6]">
        <div className="flex h-full w-full">
          {blocks.map((block, idx) => {
            const widthPct = ((block.end_time - block.start_time) / safeDur) * 100;
            const bg =
              block.status === "Clean"
                ? "bg-[#E6F4EF] hover:bg-[#D5EDE4] text-[#278A6A]"
                : block.status === "Degraded"
                ? "bg-[#FDF3E7] hover:bg-[#FBE6CD] text-[#B66E1F]"
                : "bg-[#FBECEB] hover:bg-[#F7D7D5] text-[#B94341]";
            const padFocusStart = Math.max(0, block.start_time - 1.0);
            const padFocusEnd = Math.min(safeDur, Math.max(block.end_time + 1.0, padFocusStart + 5.0));

            return (
              <button
                key={`${block.start_time}-${idx}`}
                type="button"
                style={{ width: `${Math.max(widthPct, 0.5)}%` }}
                onClick={() => onSelectRange(Number(padFocusStart.toFixed(2)), Number(padFocusEnd.toFixed(2)))}
                title={`${block.start_time}s–${block.end_time}s · ${block.status} (${block.label}) · Score ${block.mean_score}`}
                className={`flex h-full items-center justify-center border-r border-white/60 px-1 text-[10px] font-semibold tracking-wide transition last:border-r-0 ${bg}`}
              >
                {widthPct >= 9 ? (
                  <span className="truncate">{block.label}</span>
                ) : null}
              </button>
            );
          })}
        </div>

        {/* Active viewport bracket */}
        <div
          style={{ left: `${vpLeft}%`, width: `${vpWidth}%` }}
          className="pointer-events-none absolute inset-y-0 border-2 border-[#187C69]/70 bg-[#187C69]/5"
        />
      </div>

      <div className="flex justify-between font-mono text-[11px] tabular-nums text-[#77827C]">
        {ticks.map((t) => (
          <span key={t}>{t}s</span>
        ))}
      </div>
    </div>
  );
}
