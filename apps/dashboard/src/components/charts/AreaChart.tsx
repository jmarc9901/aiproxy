import { useMemo, useState } from "react";
import { niceMax, monotonePath, smartAxis, useContainerWidth } from "./chart-utils";
import { cn } from "@/lib/utils";

export interface AreaSeries {
  key: string;
  name: string;
  color: string;
  values: number[];
}

interface AreaChartProps {
  labels: string[];
  series: AreaSeries[];
  height?: number;
  valueFmt?: (n: number) => string;
  axisFmt?: (n: number) => string;
  labelFmt?: (label: string, index: number) => string;
  area?: boolean;
  className?: string;
}

const PAD = { top: 14, right: 14, bottom: 26, left: 42 };

export function AreaChart({
  labels,
  series,
  height = 240,
  valueFmt = smartAxis,
  axisFmt = smartAxis,
  labelFmt,
  area = true,
  className,
}: AreaChartProps) {
  const { ref, width } = useContainerWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);

  const W = Math.max(width, 280);
  const H = height;
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;

  const maxValue = useMemo(() => {
    let m = 0;
    for (const s of series) for (const v of s.values) m = Math.max(m, v);
    return niceMax(m);
  }, [series]);

  const n = labels.length;
  const x = (i: number) => PAD.left + (n <= 1 ? innerW / 2 : (i / (n - 1)) * innerW);
  const y = (v: number) => PAD.top + innerH - (v / maxValue) * innerH;

  const ticks = 4;
  const yTicks = Array.from({ length: ticks + 1 }, (_, i) => (maxValue / ticks) * i);
  const xTickStep = Math.max(1, Math.ceil(n / 7));

  const paths = series.map((s) => {
    const pts = s.values.map((v, i) => ({ x: x(i), y: y(v) }));
    const line = monotonePath(pts);
    const areaPath =
      pts.length > 1
        ? `${line} L ${pts[pts.length - 1].x.toFixed(2)} ${PAD.top + innerH} L ${pts[0].x.toFixed(2)} ${PAD.top + innerH} Z`
        : "";
    return { s, line, areaPath, pts };
  });

  const hoverX = hover !== null ? x(hover) : 0;

  return (
    <div ref={ref} className={cn("relative w-full select-none", className)} style={{ height }}>
      {width > 0 && (
        <>
          <svg width={W} height={H} role="img" aria-label="Gráfica de series temporales">
            <defs>
              {series.map((s) => (
                <linearGradient key={s.key} id={`grad-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={s.color} stopOpacity="0.32" />
                  <stop offset="100%" stopColor={s.color} stopOpacity="0.01" />
                </linearGradient>
              ))}
            </defs>

            {/* rejilla horizontal */}
            {yTicks.map((t, i) => (
              <g key={i}>
                <line
                  x1={PAD.left}
                  x2={W - PAD.right}
                  y1={y(t)}
                  y2={y(t)}
                  stroke="rgb(var(--c-border))"
                  strokeWidth={1}
                  strokeDasharray={i === 0 ? undefined : "3 5"}
                  opacity={0.7}
                />
                <text
                  x={PAD.left - 8}
                  y={y(t) + 3.5}
                  textAnchor="end"
                  className="fill-muted"
                  fontSize={10.5}
                  fontFamily="JetBrains Mono, monospace"
                >
                  {axisFmt(t)}
                </text>
              </g>
            ))}

            {/* etiquetas X */}
            {labels.map((l, i) =>
              i % xTickStep === 0 || i === n - 1 ? (
                <text
                  key={i}
                  x={x(i)}
                  y={H - 8}
                  textAnchor="middle"
                  className="fill-muted"
                  fontSize={10.5}
                >
                  {labelFmt ? labelFmt(l, i) : l}
                </text>
              ) : null,
            )}

            {/* áreas y líneas */}
            {paths.map(({ s, line, areaPath }) => (
              <g key={s.key}>
                {area && areaPath && <path d={areaPath} fill={`url(#grad-${s.key})`} />}
                <path
                  d={line}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={2.2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
            ))}

            {/* punto y guía en hover */}
            {hover !== null && (
              <g>
                <line
                  x1={hoverX}
                  x2={hoverX}
                  y1={PAD.top}
                  y2={PAD.top + innerH}
                  stroke="rgb(var(--c-muted))"
                  strokeWidth={1}
                  strokeDasharray="3 3"
                  opacity={0.6}
                />
                {paths.map(({ s, pts }) => (
                  <circle
                    key={s.key}
                    cx={pts[hover].x}
                    cy={pts[hover].y}
                    r={4}
                    fill={s.color}
                    stroke="rgb(var(--c-surface))"
                    strokeWidth={2}
                  />
                ))}
              </g>
            )}

            {/* capa de interacción */}
            <rect
              x={PAD.left}
              y={PAD.top}
              width={innerW}
              height={innerH}
              fill="transparent"
              onMouseMove={(e) => {
                const rect = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
                const px = e.clientX - rect.left;
                const ratio = (px - PAD.left) / innerW;
                const idx = Math.round(ratio * (n - 1));
                setHover(Math.max(0, Math.min(n - 1, idx)));
              }}
              onMouseLeave={() => setHover(null)}
              onTouchStart={(e) => {
                const t = e.touches[0];
                const rect = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
                const px = t.clientX - rect.left;
                const ratio = (px - PAD.left) / innerW;
                setHover(Math.max(0, Math.min(n - 1, Math.round(ratio * (n - 1)))));
              }}
            />
          </svg>

          {/* tooltip HTML */}
          {hover !== null && (
            <div
              className="pointer-events-none absolute top-1 z-10 min-w-[140px] rounded-md border border-line bg-[#0b1120]/95 px-2.5 py-2 shadow-pop backdrop-blur"
              style={{
                left: Math.min(Math.max(hoverX + 12, 8), W - 168),
              }}
            >
              <p className="mb-1 text-[10.5px] font-bold uppercase tracking-wider text-muted">
                {labelFmt ? labelFmt(labels[hover], hover) : labels[hover]}
              </p>
              {series.map((s) => (
                <div key={s.key} className="flex items-center gap-2 py-0.5 text-[12px]">
                  <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: s.color }} />
                  <span className="flex-1 text-muted">{s.name}</span>
                  <span className="font-mono font-semibold text-ink">{valueFmt(s.values[hover])}</span>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** Alias semántico: gráfica de líneas sin área. */
export function LineChart(props: Omit<AreaChartProps, "area">) {
  return <AreaChart {...props} area={false} />;
}
