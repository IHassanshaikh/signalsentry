import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

export function Breadcrumbs({
  items,
}: {
  items: { label: string; href?: string }[];
}) {
  return (
    <nav className="mb-2 flex flex-wrap items-center gap-1.5 text-xs text-[#77827C]">
      {items.map((item, idx) => (
        <span key={item.label} className="inline-flex items-center gap-1.5">
          {idx > 0 && <ChevronRight className="h-3 w-3 text-[#B6C2BB]" />}
          {item.href ? (
            <Link href={item.href} className="transition hover:text-[#187C69]">
              {item.label}
            </Link>
          ) : (
            <span className="font-medium text-[#1C2925]">{item.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}

export function WorkspaceHeader({
  title,
  description,
  actions,
  breadcrumbs,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  breadcrumbs?: { label: string; href?: string }[];
}) {
  return (
    <div className="mb-6">
      {breadcrumbs && <Breadcrumbs items={breadcrumbs} />}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#1C2925]">
            {title}
          </h1>
          {description && (
            <p className="mt-1 text-sm text-[#77827C]">{description}</p>
          )}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2.5">{actions}</div>}
      </div>
    </div>
  );
}

export function PageContainer({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mx-auto w-full max-w-[1320px] px-4 py-6 sm:px-6 lg:px-8", className)}>
      {children}
    </div>
  );
}
