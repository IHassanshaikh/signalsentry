import type { ReactNode } from "react";
import { HelpTip } from "@/components/ui/Tooltip";
import { cn } from "@/lib/utils";

export function MetricCard({
  label,
  value,
  hint,
  tip,
  icon,
  tone = "default",
}: {
  label: string;
  value: string | number;
  hint?: string;
  tip?: string;
  icon?: ReactNode;
  tone?: "default" | "primary" | "warning" | "danger";
}) {
  const toneText =
    tone === "primary"
      ? "text-[#187C69]"
      : tone === "warning"
      ? "text-[#9A5B13]"
      : tone === "danger"
      ? "text-[#9C3230]"
      : "text-[#1C2925]";

  return (
    <div className="rounded-2xl border border-[#E5EAE6] bg-white p-5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#55625B]">
          <span>{label}</span>
          {tip && <HelpTip label={`${label} calculation`} text={tip} />}
        </span>
        {icon && <span className="text-[#187C69]" aria-hidden="true">{icon}</span>}
      </div>
      <div className={cn("mt-2 font-mono text-2xl font-semibold tracking-tight tabular-nums", toneText)}>
        {value}
      </div>
      {hint && <p className="mt-1 text-xs text-[#55625B]">{hint}</p>}
    </div>
  );
}
