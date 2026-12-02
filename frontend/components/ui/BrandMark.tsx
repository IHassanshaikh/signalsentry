import Link from "next/link";

export function BrandMark({
  href = "/",
  subtitle,
  size = "md",
}: {
  href?: string;
  subtitle?: string;
  size?: "sm" | "md" | "lg";
}) {
  const imgDim = size === "lg" ? "h-10 w-10" : size === "sm" ? "h-7 w-7" : "h-8 w-8";
  const content = (
    <span className="inline-flex items-center gap-2.5">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/logo.png"
        alt="SignalSentry shield pulse emblem"
        className={`${imgDim} shrink-0 object-contain`}
      />
      <span>
        <span className="block text-sm font-semibold tracking-tight text-[#1C2925]">
          SignalSentry
        </span>
        {subtitle && (
          <span className="block text-[10px] font-medium uppercase tracking-wider text-[#55625B]">
            {subtitle}
          </span>
        )}
      </span>
    </span>
  );

  if (!href) return content;
  return (
    <Link
      href={href}
      aria-label="SignalSentry home"
      className="inline-flex items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187C69]"
    >
      {content}
    </Link>
  );
}
