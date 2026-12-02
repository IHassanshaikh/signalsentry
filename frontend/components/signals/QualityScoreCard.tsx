import type { AnalysisItem } from "@/lib/types";
import { HelpTip } from "@/components/ui/Tooltip";
import { QualityStatusBadge } from "./QualityStatusBadge";

export function QualityScoreCard({ analysis }: { analysis: AnalysisItem }) {
  const score = Math.round(analysis.overall_score);
  const status = analysis.overall_status;

  const headlineCopy =
    status === "Clean"
      ? "Minimal noise or artifact contamination detected."
      : status === "Degraded"
      ? "Contains artifact-affected intervals. Review flagged spans before downstream use."
      : "Significant artifacts or dropout detected. Gate unreliable spans before downstream use.";

  return (
    <div className="grid gap-5 rounded-2xl border border-[#E5EAE6] bg-white p-6 lg:grid-cols-12">
      <div className="lg:col-span-7">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#55625B]">
            Signal Quality
          </span>
          <HelpTip
            label="How quality score is calculated"
            text="Documented 0–100 score blending 65% rule-based detector penalties and 35% local Random Forest clean probability, capped on severe flatline or rail clipping."
          />
          <QualityStatusBadge status={status} size="md" />
        </div>
        <div className="mt-2.5 flex items-baseline gap-2">
          <span className="font-mono text-5xl font-semibold tracking-tight tabular-nums text-[#1C2925]">
            {score}
          </span>
          <span className="font-mono text-lg text-[#55625B]">/ 100</span>
        </div>
        <p className="mt-2.5 max-w-xl text-sm text-[#3B4942]">{headlineCopy}</p>
      </div>

      <div className="flex flex-col justify-center gap-3.5 border-t border-[#E5EAE6] pt-4 lg:col-span-5 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
        <div className="flex items-center justify-between text-[11px] font-medium text-[#55625B]">
          <span>Recording time breakdown</span>
          <HelpTip
            label="Breakdown calculation"
            text="Overlapping windows are projected onto non-overlapping 0.5s bins so Clean, Degraded, and Unreliable shares always sum to 100%."
            align="right"
          />
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="font-medium text-[#1E7257]">Clean (80–100)</span>
            <span className="font-mono font-semibold tabular-nums text-[#1C2925]">
              {analysis.clean_pct.toFixed(1)}%
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-[#EFF3F0]">
            <div className="h-full rounded-full bg-[#278A6A]" style={{ width: `${analysis.clean_pct}%` }} />
          </div>
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="font-medium text-[#9A5B13]">Degraded (50–79)</span>
            <span className="font-mono font-semibold tabular-nums text-[#1C2925]">
              {analysis.degraded_pct.toFixed(1)}%
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-[#EFF3F0]">
            <div className="h-full rounded-full bg-[#D98A37]" style={{ width: `${analysis.degraded_pct}%` }} />
          </div>
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="font-medium text-[#9C3230]">Unreliable (0–49)</span>
            <span className="font-mono font-semibold tabular-nums text-[#1C2925]">
              {analysis.unreliable_pct.toFixed(1)}%
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-[#EFF3F0]">
            <div className="h-full rounded-full bg-[#D75B59]" style={{ width: `${analysis.unreliable_pct}%` }} />
          </div>
        </div>
      </div>
    </div>
  );
}
