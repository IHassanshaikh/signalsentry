"use client";

import { useEffect } from "react";
import { AlertTriangle } from "lucide-react";

export function ConfirmationDialog({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  danger = false,
  loading = false,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
  loading?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !loading) onCancel();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, loading, onCancel]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      aria-describedby="confirm-dialog-desc"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C2925]/35 p-4 backdrop-blur-[1px]"
    >
      <div className="w-full max-w-md rounded-2xl border border-[#E5EAE6] bg-white p-6">
        <div className="flex items-start gap-3">
          <div
            className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
              danger ? "bg-[#FBECEB] text-[#D75B59]" : "bg-[#E5F3ED] text-[#187C69]"
            }`}
          >
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h3 id="confirm-dialog-title" className="text-base font-semibold text-[#1C2925]">
              {title}
            </h3>
            <p id="confirm-dialog-desc" className="mt-1.5 text-xs leading-relaxed text-[#55625B]">
              {description}
            </p>
          </div>
        </div>
        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="rounded-xl border border-[#E5EAE6] bg-white px-4 py-2 text-xs font-medium text-[#1C2925] transition hover:bg-[#F6F8F6] disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            autoFocus
            disabled={loading}
            onClick={onConfirm}
            className={`rounded-xl px-4 py-2 text-xs font-medium text-white transition disabled:opacity-50 ${
              danger
                ? "bg-[#D75B59] hover:bg-[#BE4A48]"
                : "bg-[#187C69] hover:bg-[#136455]"
            }`}
          >
            {loading ? "Working…" : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
