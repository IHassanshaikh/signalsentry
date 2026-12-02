"use client";

import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export function CoveragePerformanceChart({
  data,
}: {
  data: Record<string, unknown>[];
}) {
  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 10, right: 18, left: 0, bottom: 5 }}>
          <CartesianGrid stroke="#E5EAE6" strokeDasharray="3 3" />
          <XAxis
            dataKey="coverage_pct"
            tickFormatter={(v) => `${v}%`}
            tick={{ fontSize: 11, fill: "#77827C" }}
            stroke="#D6DFD8"
          />
          <YAxis
            domain={[0, 1]}
            tick={{ fontSize: 11, fill: "#77827C" }}
            stroke="#D6DFD8"
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "#FFFFFF",
              borderColor: "#E5EAE6",
              borderRadius: 12,
              fontSize: 12,
            }}
          />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Line
            type="monotone"
            dataKey="filtered_r_peak_f1"
            name="Filtered R-Peak F1"
            stroke="#187C69"
            strokeWidth={2.2}
            dot={{ r: 4, fill: "#187C69" }}
          />
          <Line
            type="monotone"
            dataKey="unfiltered_r_peak_f1"
            name="Unfiltered R-Peak F1"
            stroke="#D98A37"
            strokeWidth={2}
            dot={{ r: 4, fill: "#D98A37" }}
          />
          <Line
            type="monotone"
            dataKey="clean_purity"
            name="Clean Segment Purity"
            stroke="#278A6A"
            strokeDasharray="4 4"
            strokeWidth={1.6}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function NoiseRobustnessChart({
  data,
}: {
  data: Record<string, unknown>[];
}) {
  return (
    <div className="h-72 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 10, right: 18, left: 0, bottom: 5 }}>
          <CartesianGrid stroke="#E5EAE6" strokeDasharray="3 3" />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: "#77827C" }}
            stroke="#D6DFD8"
          />
          <YAxis
            domain={[0, 1]}
            tick={{ fontSize: 11, fill: "#77827C" }}
            stroke="#D6DFD8"
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "#FFFFFF",
              borderColor: "#E5EAE6",
              borderRadius: 12,
              fontSize: 12,
            }}
          />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Line
            type="monotone"
            dataKey="macro_f1"
            name="Macro F1"
            stroke="#187C69"
            strokeWidth={2.2}
            dot={{ r: 4, fill: "#187C69" }}
          />
          <Line
            type="monotone"
            dataKey="auroc"
            name="AUROC"
            stroke="#278A6A"
            strokeWidth={2}
            dot={{ r: 4, fill: "#278A6A" }}
          />
          <Line
            type="monotone"
            dataKey="false_acceptance_rate"
            name="False Acceptance Rate"
            stroke="#D75B59"
            strokeWidth={1.8}
            strokeDasharray="4 4"
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
