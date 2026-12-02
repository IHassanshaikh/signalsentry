"use client";

export function SignalRangeSelector({
  duration,
  viewStart,
  viewEnd,
  onChange,
}: {
  duration: number;
  viewStart: number;
  viewEnd: number;
  onChange: (start: number, end: number) => void;
}) {
  const safeDur = Math.max(duration, 0.5);
  return (
    <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-[#E5EAE6] bg-[#F6F8F6] px-3.5 py-2 text-xs">
      <span className="font-medium text-[#3B4942]">Time range</span>
      <div className="inline-flex items-center gap-1.5 text-[#55625B]">
        <label htmlFor="range-start-input">Start</label>
        <input
          id="range-start-input"
          name="rangeStart"
          type="number"
          min={0}
          max={Math.max(0, viewEnd - 0.5)}
          step={0.5}
          value={Number(viewStart.toFixed(1))}
          onChange={(e) => {
            const v = Math.max(0, Math.min(Number(e.target.value) || 0, viewEnd - 0.5));
            onChange(v, viewEnd);
          }}
          className="w-20 rounded-lg border border-[#E5EAE6] bg-white px-2 py-1 font-mono text-xs tabular-nums text-[#1C2925]"
        />
        <span>s</span>
      </div>
      <div className="inline-flex items-center gap-1.5 text-[#55625B]">
        <label htmlFor="range-end-input">End</label>
        <input
          id="range-end-input"
          name="rangeEnd"
          type="number"
          min={Math.min(safeDur, viewStart + 0.5)}
          max={safeDur}
          step={0.5}
          value={Number(viewEnd.toFixed(1))}
          onChange={(e) => {
            const v = Math.min(safeDur, Math.max(Number(e.target.value) || safeDur, viewStart + 0.5));
            onChange(viewStart, v);
          }}
          className="w-20 rounded-lg border border-[#E5EAE6] bg-white px-2 py-1 font-mono text-xs tabular-nums text-[#1C2925]"
        />
        <span>s</span>
      </div>
      <span className="ml-auto font-mono text-[11px] tabular-nums text-[#55625B]">
        Span: {(viewEnd - viewStart).toFixed(1)}s / {safeDur.toFixed(1)}s
      </span>
    </div>
  );
}
