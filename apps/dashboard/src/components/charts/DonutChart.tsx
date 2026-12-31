import { useState } from "react";
import { cn } from "@/lib/utils";

export interface DonutSegment {
  label: string;
  value: number;
  color: string;
}

interface DonutChartProps {
  data: DonutSegment[];
  size?: number;
  thickness?: number;
  centerLabel?: string;
  centerValue?: string | number;
  className?: string;
}

export function DonutChart({
  data,
  size = 180,
  thickness = 22,
  centerLabel,
  centerValue,
  className,
}: DonutChartProps) {
  const [active, setActive] = useState<number | null>(null);
  const total = data.reduce((s, d) => s + d.value, 0);
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  let offset = 0;

  const activeSeg = active !== null ? data[active] : null;

  return (
    <div className={cn("relative inline-flex items-center justify-center", className)} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Gráfica de anillo">
        <g transform={`rotate(-90 ${size / 2} ${size / 2})`}>
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="rgb(var(--c-border))"
            strokeWidth={thickness}
            opacity={0.45}
          />
          {total > 0 &&
            data.map((d, i) => {
              const frac = d.value / total;
              const len = frac * c;
              const dash = `${Math.max(0, len - 2)} ${c - Math.max(0, len - 2)}`;
              const dashOffset = -offset;
              offset += len;
              const isActive = active === i;
              return (
                <circle
                  key={i}
                  cx={size / 2}
                  cy={size / 2}
                  r={r}
                  fill="none"
                  stroke={d.color}
                  strokeWidth={isActive ? thickness + 4 : thickness}
                  strokeDasharray={dash}
                  strokeDashoffset={dashOffset}
                  strokeLinecap="butt"
                  className="cursor-pointer transition-[stroke-width] duration-150"
                  onMouseEnter={() => setActive(i)}
                  onMouseLeave={() => setActive(null)}
                >
                  <title>{`${d.label}: ${d.value}`}</title>
                </circle>
              );
            })}
        </g>
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="font-mono text-2xl font-bold leading-7 text-ink">
          {activeSeg ? activeSeg.value : centerValue ?? total}
        </span>
        <span className="mt-0.5 max-w-[110px] truncate text-[10.5px] font-semibold uppercase tracking-[0.08em] text-muted">
          {activeSeg ? activeSeg.label : centerLabel ?? "Total"}
        </span>
      </div>
    </div>
  );
}

export function DonutLegend({
  data,
  total,
  className,
  onHover,
}: {
  data: DonutSegment[];
  total?: number;
  className?: string;
  onHover?: (i: number | null) => void;
}) {
  const sum = total ?? data.reduce((s, d) => s + d.value, 0);
  return (
    <ul className={cn("space-y-1.5", className)}>
      {data.map((d, i) => (
        <li
          key={i}
          className="flex items-center gap-2.5 rounded-md px-1.5 py-1 text-[12.5px] transition-colors hover:bg-surface2"
          onMouseEnter={() => onHover?.(i)}
          onMouseLeave={() => onHover?.(null)}
        >
          <span className="h-2.5 w-2.5 shrink-0 rounded-[4px]" style={{ background: d.color }} />
          <span className="flex-1 truncate text-ink/85">{d.label}</span>
          <span className="font-mono text-[12px] font-semibold text-ink">{d.value}</span>
          <span className="w-11 text-right font-mono text-[11px] text-muted">
            {sum > 0 ? `${Math.round((d.value / sum) * 100)}%` : "—"}
          </span>
        </li>
      ))}
    </ul>
  );
}
