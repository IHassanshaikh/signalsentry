export function ConfusionMatrix({
  labels,
  matrix,
}: {
  labels: string[];
  matrix: number[][];
}) {
  const maxVal = Math.max(1, ...matrix.flat());

  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr>
            <th className="p-2 text-left text-[11px] font-medium text-[#77827C]">
              True \ Pred
            </th>
            {labels.map((lbl) => (
              <th
                key={lbl}
                className="p-2 text-center text-[11px] font-semibold text-[#1C2925]"
              >
                {lbl}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {labels.map((rowLbl, rIdx) => (
            <tr key={rowLbl}>
              <td className="p-2 font-semibold text-[#1C2925]">{rowLbl}</td>
              {labels.map((colLbl, cIdx) => {
                const count = matrix[rIdx]?.[cIdx] ?? 0;
                const intensity = count / maxVal;
                const isDiag = rIdx === cIdx;
                const bg = isDiag
                  ? `rgba(24, 124, 105, ${0.12 + intensity * 0.35})`
                  : count > 0
                  ? `rgba(215, 91, 89, ${0.08 + intensity * 0.28})`
                  : "#F6F8F6";
                return (
                  <td
                    key={`${rowLbl}-${colLbl}`}
                    style={{ backgroundColor: bg }}
                    className="border border-[#E5EAE6] p-3 text-center font-mono text-sm font-semibold tabular-nums text-[#1C2925]"
                  >
                    {count}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
