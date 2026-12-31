import { useState } from "react";
import { niceMax, smartAxis, useContainerWidth } from "./chart-utils";
import { cn } from "@/lib/utils";

export interface BarDatum {
  label: string;
  value: number;
  color?: string;
  hint?: string;
}

interface BarChartProps {
  data: BarDatum[];
  height?: number;
  valueFmt?: (n: number) => string;
  axisFmt?: (n: number) => string;
  className?: string;
  /** Color por defecto de las barras. */
  color?: string;
  onBarClick?: (d: BarDatum, index: number) => void;
}

const PAD = { top: 16, right: 10, bottom: 28, left: 40 };

export function BarChart({
  data,
  height = 220,
  valueFmt = smartAxis,
  axisFmt = smartAxis,
  color = "#3B82F6",
  className,
  onBarClick,
}: BarChartProps) {
  const { ref, width } = useContainerWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const W = Math.max(width, 260);
  const H = height;
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const max = niceMax(Math.max(1, ...data.map((d) => d.value)));
  const ticks = 4;
  const yTicks = Array.from({ length: ticks + 1 }, (_, i) => (max / ticks) * i);

  const slot = innerW / Math.max(1, data.length);
  const barW = Math.min(34, slot * 0.62);

  return (
    <div ref={ref} className={cn("relative w-full", className)} style={{ height }}>
      {width > 0 && (
        <svg width={W} height={H} role="img" aria-label="Gráfica de barras">
          {yTicks.map((t, i) => {
            const y = PAD.top + innerH - (t / max) * innerH;
            return (
              <g key={i}>
                <line
                  x1={PAD.left}
                  x2={W - PAD.right}
                  y1={y}
                  y2={y}
                  stroke="rgb(var(--c-border))"
                  strokeDasharray={i === 0 ? undefined : "3 5"}
                  opacity={0.7}
                />
                <text
                  x={PAD.left - 8}
                  y={y + 3.5}
                  textAnchor="end"
                  fontSize={10.5}
                  className="fill-muted"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {axisFmt(t)}
                </text>
              </g>
            );
          })}

          {data.map((d, i) => {
            const cx = PAD.left + slot * i + slot / 2;
            const h = Math.max(d.value > 0 ? 2 : 0, (d.value / max) * innerH);
            const y = PAD.top + innerH - h;
            const active = hover === i;
            return (
              <g
                key={i}
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
                onClick={() => onBarClick?.(d, i)}
                style={{ cursor: onBarClick ? "pointer" : "default" }}
              >
                <rect
                  x={cx - slot / 2}
                  y={PAD.top}
                  width={slot}
                  height={innerH}
                  fill="transparent"
                />
                <rect
                  x={cx - barW / 2}
                  y={y}
                  width={barW}
                  height={h}
                  rx={5}
                  fill={d.color ?? color}
                  opacity={active ? 1 : 0.82}
                  style={{ transition: "opacity .15s, y .2s, height .2s" }}
                />
                {(data.length <= 12 || i % Math.ceil(data.length / 12) === 0) && (
                  <text
                    x={cx}
                    y={H - 9}
                    textAnchor="middle"
                    fontSize={10.5}
                    className="fill-muted"
                  >
                    {d.label.length > 10 ? `${d.label.slice(0, 9)}…` : d.label}
                  </text>
                )}
                {active && (
                  <text
                    x={cx}
                    y={Math.max(12, y - 6)}
                    textAnchor="middle"
                    fontSize={11}
                    fontWeight={700}
                    className="fill-ink"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {valueFmt(d.value)}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      )}
      {hover !== null && data[hover]?.hint && (
        <div className="pointer-events-none absolute bottom-7 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-md border border-line bg-[#0b1120]/95 px-2 py-1 text-[11px] text-muted shadow-pop">
          {data[hover].hint}
        </div>
      )}
    </div>
  );
}
