"use client";

import { useId, useState, type ReactNode } from "react";
import { HelpCircle } from "lucide-react";
import { cn } from "@/lib/utils";

export function Tooltip({
  content,
  children,
  side = "top",
  align = "center",
}: {
  content: string;
  children: ReactNode;
  side?: "top" | "bottom";
  align?: "center" | "left" | "right";
}) {
  const [open, setOpen] = useState(false);
  const tipId = useId();

  const posClass =
    side === "bottom" ? "top-full mt-2" : "bottom-full mb-2";
  const alignClass =
    align === "left"
      ? "left-0"
      : align === "right"
      ? "right-0"
      : "left-1/2 -translate-x-1/2";

  return (
    <span
      className="relative inline-flex items-center"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
      onKeyDown={(e) => {
        if (e.key === "Escape") setOpen(false);
      }}
    >
      <span aria-describedby={open ? tipId : undefined} className="inline-flex items-center">
        {children}
      </span>
      {open && (
        <span
          id={tipId}
          role="tooltip"
          className={cn(
            "pointer-events-none absolute z-50 w-max max-w-[260px] rounded-xl border border-[#2F3F39] bg-[#1C2925] px-3 py-2 text-[11px] font-normal leading-relaxed text-white shadow-sm",
            posClass,
            alignClass
          )}
        >
          {content}
        </span>
      )}
    </span>
  );
}

export function HelpTip({
  text,
  label = "More information",
  side = "top",
  align = "center",
}: {
  text: string;
  label?: string;
  side?: "top" | "bottom";
  align?: "center" | "left" | "right";
}) {
  return (
    <Tooltip content={text} side={side} align={align}>
      <button
        type="button"
        aria-label={label}
        className="inline-flex h-4 w-4 items-center justify-center rounded-full text-[#55625B] transition hover:text-[#187C69] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187C69]"
      >
        <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </Tooltip>
  );
}
