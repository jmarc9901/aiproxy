import { ArrowDownRight, ArrowUpRight, Minus, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/feedback";

interface StatCardProps {
  label: string;
  value: string;
  icon: LucideIcon;
  accent?: string;
  delta?: number | null;
  deltaHint?: string;
  invertDelta?: boolean;
  loading?: boolean;
  sub?: string;
}

export function StatCard({
  label,
  value,
  icon: Icon,
  accent = "#3B82F6",
  delta,
  deltaHint,
  invertDelta = false,
  loading,
  sub,
}: StatCardProps) {
  if (loading) {
    return (
      <div className="card-pad flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <Skeleton className="h-8 w-8 rounded-lg" />
          <Skeleton className="h-4 w-14" />
        </div>
        <Skeleton className="h-7 w-24" />
        <Skeleton className="h-3.5 w-32" />
      </div>
    );
  }

  const hasDelta = delta !== null && delta !== undefined && Number.isFinite(delta);
  const positive = (delta ?? 0) > 0.0005;
  const negative = (delta ?? 0) < -0.0005;
  // Para métricas como bloqueos, una subida puede ser «mala» (rojo) o esperada;
  // invertDelta permite tratar la bajada como positiva.
  const good = invertDelta ? negative : positive;
  const bad = invertDelta ? positive : negative;

  return (
    <div className="card group relative overflow-hidden p-4 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#33406a] hover:shadow-pop sm:p-[18px]">
      <div
        className="pointer-events-none absolute -right-8 -top-10 h-24 w-24 rounded-full opacity-[0.13] blur-2xl transition-opacity group-hover:opacity-25"
        style={{ background: accent }}
        aria-hidden
      />
      <div className="flex items-start justify-between gap-2">
        <span
          className="flex h-9 w-9 items-center justify-center rounded-lg border"
          style={{
            color: accent,
            borderColor: `${accent}33`,
            background: `${accent}14`,
          }}
        >
          <Icon size={18} aria-hidden />
        </span>
        {hasDelta && (
          <span
            className={cn(
              "inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 font-mono text-[11px] font-bold",
              good && "bg-ok/12 text-ok",
              bad && "bg-danger/12 text-danger",
              !positive && !negative && "bg-surface2 text-muted",
            )}
            title={deltaHint}
          >
            {positive ? (
              <ArrowUpRight size={12} />
            ) : negative ? (
              <ArrowDownRight size={12} />
            ) : (
              <Minus size={12} />
            )}
            {Math.abs(delta! * 100).toFixed(0)}%
          </span>
        )}
      </div>
      <p className="mt-3 font-mono text-[22px] font-bold leading-7 tracking-tight text-ink sm:text-2xl">
        {value}
      </p>
      <p className="mt-0.5 truncate text-[12px] font-semibold text-muted">{label}</p>
      {sub && <p className="mt-1 truncate text-[11px] text-muted/80">{sub}</p>}
    </div>
  );
}
