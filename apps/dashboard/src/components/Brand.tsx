import { cn } from "@/lib/utils";

/** Isotipo en SVG inline (copia de assets/mark.svg) para poder controlar tamaño. */
export function Mark({ size = 32, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      role="img"
      aria-label="AIProxy"
      className={cn("shrink-0", className)}
    >
      <defs>
        <linearGradient id="aipx-mark-grad" x1="12" y1="8" x2="52" y2="56" gradientUnits="userSpaceOnUse">
          <stop stopColor="#22D3EE" />
          <stop offset="0.52" stopColor="#3B82F6" />
          <stop offset="1" stopColor="#8B5CF6" />
        </linearGradient>
      </defs>
      <path
        d="M32 4.5 53.5 12.5V30c0 14-9.4 23.8-21.5 30C19.9 53.8 10.5 44 10.5 30V12.5L32 4.5Z"
        fill="#0C1226"
        stroke="url(#aipx-mark-grad)"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <g
        stroke="url(#aipx-mark-grad)"
        strokeWidth="4.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      >
        <path d="M19 26.5h19" />
        <path d="M33.5 20.8 41 26.5l-7.5 5.7" />
        <path d="M45 38.5H26" />
        <path d="M30.5 32.8 23 38.5l7.5 5.7" />
      </g>
      <circle cx="32" cy="32.5" r="2.1" fill="#EAF2FF" />
    </svg>
  );
}

/** Wordmark AIProxy: «AI» con degradado y «Proxy» en color de primer plano. */
export function Wordmark({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span
      className={cn(
        "select-none font-extrabold tracking-[-0.03em] leading-none",
        compact ? "text-[17px]" : "text-[19px]",
        className,
      )}
    >
      <span className="bg-gradient-to-r from-brand-cyan via-brand to-brand-violet bg-clip-text text-transparent">
        AI
      </span>
      <span className="text-ink">Proxy</span>
    </span>
  );
}

export function LogoLockup({
  size = 34,
  showText = true,
  className,
}: {
  size?: number;
  showText?: boolean;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <Mark size={size} />
      {showText && (
        <span className="flex flex-col leading-none">
          <Wordmark />
          <span className="mt-1 text-[9.5px] font-bold uppercase tracking-[0.18em] text-muted">
            Security console
          </span>
        </span>
      )}
    </span>
  );
}
