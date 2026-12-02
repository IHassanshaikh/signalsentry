"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Database,
  FileText,
  FlaskConical,
  GitCompareArrows,
  History,
  LayoutDashboard,
  PlusCircle,
  Settings,
  ShieldCheck,
} from "lucide-react";
import { BrandMark } from "@/components/ui/BrandMark";
import { Tooltip } from "@/components/ui/Tooltip";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/app", label: "Overview", icon: LayoutDashboard, exact: true, tip: "Workspace KPIs and recent ECG analyses" },
  { href: "/app/analyze", label: "Analyze Signal", icon: PlusCircle, tip: "Upload CSV/TXT/WFDB and run 7-stage quality pipeline" },
  { href: "/app/analyses", label: "Analyses", icon: History, tip: "Search, filter, compare, or delete past runs" },
  { href: "/app/compare", label: "Compare", icon: GitCompareArrows, tip: "Compare quality and spectra across two recordings" },
  { href: "/app/datasets", label: "Datasets", icon: Database, tip: "Browse MIT-BIH, NSTDB, and local fixtures" },
  { href: "/app/evaluations", label: "Evaluations", icon: FlaskConical, tip: "Run reproducible ML, noise, gate, and ablation benchmarks" },
  { href: "/app/reports", label: "Reports", icon: FileText, tip: "Preview 10-section reports and export CSV/JSON/PDF" },
  { href: "/app/settings", label: "Settings", icon: Settings, tip: "Configure default thresholds and inspect local storage" },
];

export function AppSidebar({
  mobileOpen,
  onClose,
}: {
  mobileOpen?: boolean;
  onClose?: () => void;
}) {
  const pathname = usePathname();

  useEffect(() => {
    if (!mobileOpen || !onClose) return;
    function handleEsc(e: KeyboardEvent) {
      if (e.key === "Escape") onClose?.();
    }
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [mobileOpen, onClose]);

  const navContent = (
    <div className="flex h-full flex-col justify-between bg-white px-3 py-5">
      <div>
        <div className="mb-6 px-2.5">
          <BrandMark href="/" subtitle="Quality Engine" />
        </div>

        <nav aria-label="Workspace navigation" className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const active = item.exact
              ? pathname === item.href
              : pathname === item.href || pathname.startsWith(`${item.href}/`);
            const Icon = item.icon;
            return (
              <Tooltip key={item.href} content={item.tip} side="bottom" align="left">
                <Link
                  href={item.href}
                  onClick={onClose}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex w-52 items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-medium transition",
                    active
                      ? "bg-[#E5F3ED] text-[#187C69]"
                      : "text-[#3B4942] hover:bg-[#F6F8F6] hover:text-[#1C2925]"
                  )}
                >
                  <Icon
                    aria-hidden="true"
                    className={cn(
                      "h-4 w-4 shrink-0",
                      active ? "text-[#187C69]" : "text-[#55625B]"
                    )}
                  />
                  <span>{item.label}</span>
                </Link>
              </Tooltip>
            );
          })}
        </nav>
      </div>

      <div className="space-y-2.5 px-1">
        <div className="rounded-xl border border-[#E5EAE6] bg-[#F6F8F6] p-3">
          <div className="flex items-center gap-2 text-xs font-medium text-[#1C2925]">
            <ShieldCheck className="h-4 w-4 text-[#187C69]" aria-hidden="true" />
            <span>Local-First · Non-Diagnostic</span>
          </div>
          <p className="mt-1 text-[11px] text-[#55625B]">
            Processed locally in SQLite. Zero cloud telemetry.
          </p>
        </div>
        <Link
          href="/app/evaluations"
          onClick={onClose}
          className="flex items-center justify-between rounded-xl border border-[#E5EAE6] px-3 py-2 text-xs text-[#55625B] transition hover:bg-[#F6F8F6] hover:text-[#1C2925]"
        >
          <span className="inline-flex items-center gap-1.5">
            <BarChart3 className="h-3.5 w-3.5 text-[#187C69]" aria-hidden="true" />
            <span>Benchmark Suite</span>
          </span>
          <span className="text-[11px] font-medium text-[#187C69]">→</span>
        </Link>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden w-60 shrink-0 border-r border-[#E5EAE6] bg-white lg:block">
        {navContent}
      </aside>
      {mobileOpen && (
        <div role="dialog" aria-modal="true" aria-label="Navigation menu" className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#1C2925]/30"
            onClick={onClose}
          />
          <aside className="relative z-50 w-64 border-r border-[#E5EAE6] bg-white">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
}
