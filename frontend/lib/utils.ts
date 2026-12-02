import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const val = bytes / Math.pow(1024, idx);
  return `${val >= 10 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0.0s";
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  const mins = Math.floor(seconds / 60);
  const rem = seconds % 60;
  return `${mins}m ${rem.toFixed(1)}s`;
}

export function formatRelativeDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (sameDay) {
    return `Today, ${date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
  }
  return date.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" });
}

export function statusColor(status: string): {
  text: string;
  bg: string;
  border: string;
  dot: string;
} {
  switch (status) {
    case "Clean":
      return {
        text: "text-[#278A6A]",
        bg: "bg-[#E6F4EF]",
        border: "border-[#B9E2D4]",
        dot: "bg-[#278A6A]",
      };
    case "Degraded":
      return {
        text: "text-[#B66E1F]",
        bg: "bg-[#FDF3E7]",
        border: "border-[#F1D2AC]",
        dot: "bg-[#D98A37]",
      };
    case "Unreliable":
      return {
        text: "text-[#B94341]",
        bg: "bg-[#FBECEB]",
        border: "border-[#F0C1C0]",
        dot: "bg-[#D75B59]",
      };
    default:
      return {
        text: "text-[#77827C]",
        bg: "bg-[#EFF2F0]",
        border: "border-[#E5EAE6]",
        dot: "bg-[#77827C]",
      };
  }
}
