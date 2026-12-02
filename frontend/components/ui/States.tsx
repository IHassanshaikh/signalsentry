"use client";

import type { ReactNode } from "react";
import { AlertCircle, Inbox, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#D6DFD8] bg-white px-6 py-12 text-center",
        className
      )}
    >
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-[#E5F3ED] text-[#187C69]">
        {icon || <Inbox className="h-5 w-5" />}
      </div>
      <h3 className="text-sm font-semibold text-[#1C2925]">{title}</h3>
      <p className="mt-1 max-w-md text-xs leading-relaxed text-[#77827C]">
        {description}
      </p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function LoadingState({
  label = "Loading data…",
  className,
}: {
  label?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex items-center justify-center gap-2.5 rounded-2xl border border-[#E5EAE6] bg-white px-6 py-12 text-sm text-[#77827C]",
        className
      )}
    >
      <Loader2 className="h-4 w-4 animate-spin text-[#187C69]" />
      <span>{label}</span>
    </div>
  );
}

export function ErrorState({
  title = "Unable to load resource",
  message,
  onRetry,
  className,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-start justify-between gap-4 rounded-2xl border border-[#F0C1C0] bg-[#FBECEB] px-5 py-4 sm:flex-row sm:items-center",
        className
      )}
    >
      <div className="flex items-start gap-3">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#D75B59]" />
        <div>
          <p className="text-sm font-semibold text-[#1C2925]">{title}</p>
          <p className="mt-0.5 text-xs text-[#7F3635]">{message}</p>
        </div>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="shrink-0 rounded-xl border border-[#E5EAE6] bg-white px-3.5 py-1.5 text-xs font-medium text-[#1C2925] transition hover:bg-[#F6F8F6]"
        >
          Retry
        </button>
      )}
    </div>
  );
}
