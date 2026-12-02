"use client";

import { useState } from "react";
import { ChevronDown, Download, FileJson, FileSpreadsheet, FileText } from "lucide-react";
import { API_BASE_URL } from "@/lib/api";

export function ExportMenu({
  targetId,
  kind = "analysis",
  label = "Export",
}: {
  targetId: string;
  kind?: "analysis" | "evaluation";
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const prefix = kind === "evaluation" ? `/exports/evaluations/${targetId}` : `/exports/${targetId}`;

  return (
    <div className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5EAE6] bg-white px-3.5 py-2 text-xs font-medium text-[#1C2925] transition hover:bg-[#F6F8F6]"
      >
        <Download className="h-3.5 w-3.5 text-[#187C69]" />
        <span>{label}</span>
        <ChevronDown className="h-3.5 w-3.5 text-[#77827C]" />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-20" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-30 mt-1.5 w-48 rounded-xl border border-[#E5EAE6] bg-white p-1.5">
            <a
              href={`${API_BASE_URL}${prefix}/csv`}
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs text-[#1C2925] transition hover:bg-[#F6F8F6]"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-[#187C69]" />
              <span>Export CSV table</span>
            </a>
            <a
              href={`${API_BASE_URL}${prefix}/json`}
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs text-[#1C2925] transition hover:bg-[#F6F8F6]"
            >
              <FileJson className="h-3.5 w-3.5 text-[#187C69]" />
              <span>Export JSON archive</span>
            </a>
            <a
              href={`${API_BASE_URL}${prefix}/pdf`}
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs text-[#1C2925] transition hover:bg-[#F6F8F6]"
            >
              <FileText className="h-3.5 w-3.5 text-[#187C69]" />
              <span>Download PDF report</span>
            </a>
          </div>
        </>
      )}
    </div>
  );
}
