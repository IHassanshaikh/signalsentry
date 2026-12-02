import type { EvaluationMetricItem } from "@/lib/types";

export function MetricsTable({ metrics }: { metrics: EvaluationMetricItem[] }) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-[#E5EAE6] bg-white">
      <table className="w-full text-left text-xs">
        <thead>
          <tr className="border-b border-[#E5EAE6] bg-[#F6F8F6] text-[11px] font-semibold uppercase tracking-wider text-[#77827C]">
            <th className="px-4 py-3">Metric</th>
            <th className="px-4 py-3">Slice / Model</th>
            <th className="px-4 py-3">Class</th>
            <th className="px-4 py-3 text-right">Value</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[#EEF2EF]">
          {metrics.map((m) => (
            <tr key={m.id} className="hover:bg-[#F6F8F6]">
              <td className="px-4 py-2.5 font-medium text-[#1C2925]">{m.metric_name}</td>
              <td className="px-4 py-2.5 text-[#54615B]">{m.slice_label || "—"}</td>
              <td className="px-4 py-2.5 text-[#54615B]">{m.class_name || "All"}</td>
              <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums text-[#187C69]">
                {m.metric_value.toFixed(4)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
