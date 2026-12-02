"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Award, LogOut, Menu, Search, Settings } from "lucide-react";
import { useAuth } from "@/components/auth/AuthContext";
import { Tooltip } from "@/components/ui/Tooltip";

export function Topbar({ onOpenMenu }: { onOpenMenu: () => void }) {
  const router = useRouter();
  const { user, logout } = useAuth();
  const [query, setQuery] = useState("");

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = query.trim();
    router.push(trimmed ? `/app/analyses?search=${encodeURIComponent(trimmed)}` : "/app/analyses");
  }

  async function handleLogout() {
    await logout();
    router.push("/login");
  }

  const initials = (user?.full_name || "SS")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");

  return (
    <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-4 border-b border-[#E5EAE6] bg-white/95 px-4 backdrop-blur-sm sm:px-6">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpenMenu}
          aria-label="Open navigation menu"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5EAE6] text-[#1C2925] hover:bg-[#F6F8F6] lg:hidden"
        >
          <Menu className="h-4 w-4" aria-hidden="true" />
        </button>
        <div className="hidden items-center gap-2 sm:flex">
          <span className="text-xs font-medium text-[#55625B]">Workspace</span>
          <span className="text-[#CBD4CE]" aria-hidden="true">/</span>
          <span className="rounded-lg bg-[#F6F8F6] px-2.5 py-1 text-xs font-medium text-[#1C2925]">
            Signal Reliability Lab
          </span>
        </div>
      </div>

      <div className="flex flex-1 items-center justify-end gap-2.5">
        <form onSubmit={handleSearch} role="search" className="relative w-full max-w-xs">
          <label htmlFor="topbar-search" className="sr-only">
            Search recordings or filenames
          </label>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#55625B]" aria-hidden="true" />
          <input
            id="topbar-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search recordings…"
            className="h-8 w-full rounded-xl border border-[#E5EAE6] bg-[#F6F8F6] pl-8 pr-3 text-xs text-[#1C2925] placeholder:text-[#55625B] focus:border-[#187C69] focus:bg-white focus:outline-none"
          />
        </form>

        <Tooltip content="Workspace defaults & storage" side="bottom">
          <Link
            href="/app/settings"
            aria-label="Settings and storage"
            className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-[#E5EAE6] bg-white text-[#55625B] transition hover:bg-[#F6F8F6] hover:text-[#1C2925]"
          >
            <Settings className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </Tooltip>

        {user && (
          <div className="flex items-center gap-2">
            <div className="hidden items-center gap-2 rounded-xl border border-[#E5EAE6] bg-[#F6F8F6] py-1 pl-2.5 pr-1.5 sm:flex">
              {user.role === "judge" && (
                <span className="inline-flex items-center gap-1 rounded-md bg-[#E5F3ED] px-1.5 py-0.5 text-[10px] font-semibold text-[#187C69]">
                  <Award className="h-3 w-3" aria-hidden="true" />
                  Judge
                </span>
              )}
              <span className="max-w-[130px] truncate text-xs font-medium text-[#1C2925]">
                {user.full_name}
              </span>
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#187C69] text-[10px] font-semibold text-white">
                {initials}
              </span>
            </div>

            <Tooltip content="Sign out of current session" side="bottom" align="right">
              <button
                type="button"
                onClick={handleLogout}
                aria-label="Sign out"
                className="inline-flex h-8 items-center gap-1 rounded-xl border border-[#E5EAE6] bg-white px-2.5 text-xs font-medium text-[#55625B] transition hover:border-[#F0C1C0] hover:bg-[#FBECEB] hover:text-[#B94341]"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden md:inline">Sign out</span>
              </button>
            </Tooltip>
          </div>
        )}
      </div>
    </header>
  );
}
