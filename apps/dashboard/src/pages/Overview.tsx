import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Activity,
  ShieldX,
  Radar,
  Coins,
  Cpu,
  Timer,
  ArrowRight,
  BellRing,
  Cpu as ModelIcon,
} from "lucide-react";
import { useApi } from "@/lib/client";
import { useAsync, usePolling } from "@/lib/hooks";
import type { Finding, RequestSummary } from "@/lib/types";
import {
  formatNumber,
  formatUsd,
  formatHour,
  formatDay,
  timeAgo,
  detectorLabel,
  cn,
} from "@/lib/utils";
import { detectorColor } from "@/lib/visual";
import { PageHeader, ErrorState, Button, SegmentedControl, EmptyState } from "@/components/ui";
import { StatCard } from "@/components/domain/StatCard";
import { AreaChart } from "@/components/charts/AreaChart";
import { DonutChart, DonutLegend } from "@/components/charts/DonutChart";
import { DetectorIcon, SeverityBadge } from "@/components/domain/badges";
import { SeverityBadge as SevBadge } from "@/components/domain/badges";

type Range = "24h" | "7d" | "30d";
const RANGE_MS: Record<Range, number> = {
  "24h": 24 * 3600_000,
  "7d": 7 * 86_400_000,
  "30d": 30 * 86_400_000,
};

function pctDelta(cur: number, prev: number): number | null {
  // Sin base comparativa no se muestra tendencia (evita porcentajes infinitos).
  if (prev <= 0.0001) return null;
  return (cur - prev) / prev;
}

export default function OverviewPage() {
  const { api } = useApi();
  const navigate = useNavigate();
  const [range, setRange] = useState<Range>("24h");

  const overview = useAsync(() => api.getOverview(range), [api, range]);
  const requests = useAsync(() => api.listRequests({ limit: 500 }), [api]);
  const findings = useAsync(() => api.listFindings({ limit: 500 }), [api]);
  const alerts = useAsync(() => api.listAlerts({ status: "open" }), [api]);

  usePolling(overview.reload, 10000);
  usePolling(alerts.reload, 10000);

  const o = overview.data;

  // Tendencias del periodo: se compara la segunda mitad de la ventana con la
  // primera (la API no expone deltas históricos). Con base ~0 se oculta el delta
  // para no mostrar porcentajes engañosos.
  const deltas = useMemo(() => {
    const series = o?.series ?? [];
    const half = Math.floor(series.length / 2);
    const older = series.slice(0, half);
    const newer = series.slice(half);
    const sumS = (arr: typeof series, f: (p: (typeof series)[number]) => number) =>
      arr.reduce((s, p) => s + f(p), 0);

    // Hallazgos y latencia se calculan desde los listados, partiendo la ventana
    // temporal por la mitad.
    const L = RANGE_MS[range];
    const mid = Date.now() - L / 2;
    const reqs: RequestSummary[] = requests.data?.items ?? [];
    const inWindow = reqs.filter((r) => +new Date(r.ts) >= Date.now() - L);
    const olderReqs = inWindow.filter((r) => +new Date(r.ts) < mid);
    const newerReqs = inWindow.filter((r) => +new Date(r.ts) >= mid);
    const avgLat = (arr: RequestSummary[]) => {
      const v = arr.map((r) => r.latency_ms ?? 0).filter((x) => x > 0);
      return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0;
    };
    const fnds: Finding[] = findings.data?.items ?? [];
    const fOlder = fnds.filter((f) => +new Date(f.ts) < mid && +new Date(f.ts) >= Date.now() - L).length;
    const fNewer = fnds.filter((f) => +new Date(f.ts) >= mid).length;

    return {
      requests: pctDelta(sumS(newer, (p) => p.requests), sumS(older, (p) => p.requests)),
      blocked: pctDelta(sumS(newer, (p) => p.blocked), sumS(older, (p) => p.blocked)),
      findings: pctDelta(fNewer, fOlder),
      cost: pctDelta(sumS(newer, (p) => p.cost), sumS(older, (p) => p.cost)),
      tokens: pctDelta(sumS(newer, (p) => p.tokens), sumS(older, (p) => p.tokens)),
      latency: pctDelta(avgLat(newerReqs), avgLat(olderReqs)),
    };
  }, [o, range, requests.data, findings.data]);

  const seriesLabels = useMemo(() => {
    if (!o) return [] as string[];
    return o.series.map((p) => (range === "24h" ? formatHour(p.ts) : formatDay(p.ts)));
  }, [o, range]);

  const donutData = useMemo(
    () =>
      (o?.detectors ?? []).map((d, i) => ({
        label: detectorLabel(d.detector),
        value: d.count,
        color: detectorColor(d.detector, i),
      })),
    [o],
  );

  const maxModelReq = Math.max(1, ...(o?.models ?? []).map((m) => m.requests));
  const openAlerts = alerts.data?.items ?? [];

  return (
    <div className="space-y-5 sm:space-y-6">
      <PageHeader
        title="Resumen"
        description="Estado en tiempo real de tu puerta de seguridad: volumen, bloqueos, coste y hallazgos de los últimos periodos."
        actions={
          <SegmentedControl
            ariaLabel="Rango temporal"
            value={range}
            onChange={setRange}
            options={[
              { value: "24h", label: "24 h" },
              { value: "7d", label: "7 días" },
              { value: "30d", label: "30 días" },
            ]}
          />
        }
      />

      {overview.error ? (
        <ErrorState error={overview.error} onRetry={overview.reload} />
      ) : (
        <>
          {/* KPIs */}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <StatCard
              label="Peticiones"
              value={formatNumber(o?.totals.requests)}
              icon={Activity}
              accent="#3B82F6"
              delta={deltas.requests}
              loading={overview.loading && !o}
            />
            <StatCard
              label="Bloqueos"
              value={formatNumber(o?.totals.blocked)}
              icon={ShieldX}
              accent="#F43F5E"
              delta={deltas.blocked}
              invertDelta
              loading={overview.loading && !o}
              sub={o ? `Tasa de bloqueo ${(o.totals.block_rate * 100).toFixed(1)} %` : undefined}
            />
            <StatCard
              label="Hallazgos"
              value={formatNumber(o?.totals.findings)}
              icon={Radar}
              accent="#8B5CF6"
              delta={deltas.findings}
              invertDelta
              loading={overview.loading && !o}
            />
            <StatCard
              label="Coste USD"
              value={formatUsd(o?.totals.cost_usd)}
              icon={Coins}
              accent="#F59E0B"
              delta={deltas.cost}
              invertDelta
              loading={overview.loading && !o}
            />
            <StatCard
              label="Tokens totales"
              value={formatNumber(o?.totals.tokens_total)}
              icon={Cpu}
              accent="#22D3EE"
              delta={deltas.tokens}
              loading={overview.loading && !o}
              sub={o ? `↑ ${formatNumber(o.totals.tokens_in)} · ↓ ${formatNumber(o.totals.tokens_out)}` : undefined}
            />
            <StatCard
              label="Latencia media"
              value={o ? `${formatNumber(o.totals.avg_latency_ms)} ms` : "—"}
              icon={Timer}
              accent="#38BDF8"
              delta={deltas.latency}
              invertDelta
              loading={overview.loading && !o}
            />
          </div>

          {/* Gráfica principal + donut */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <section className="card-pad xl:col-span-2">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-[15px] font-bold text-ink">Peticiones y bloqueos</h2>
                  <p className="text-[12px] text-muted">
                    {range === "24h" ? "Por hora" : "Por día"} · las actualizaciones se refrescan cada 10 s
                  </p>
                </div>
                <div className="flex items-center gap-3 text-[11.5px] font-semibold text-muted">
                  <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-brand" /> Peticiones
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-danger" /> Bloqueos
                  </span>
                </div>
              </div>
              {overview.loading && !o ? (
                <div className="skeleton h-[240px] rounded-md" />
              ) : (
                <AreaChart
                  labels={seriesLabels}
                  series={[
                    { key: "req", name: "Peticiones", color: "#3B82F6", values: o?.series.map((p) => p.requests) ?? [] },
                    { key: "block", name: "Bloqueos", color: "#F43F5E", values: o?.series.map((p) => p.blocked) ?? [] },
                  ]}
                  height={250}
                  labelFmt={(l) => l}
                />
              )}
            </section>

            <section className="card-pad flex flex-col">
              <h2 className="text-[15px] font-bold text-ink">Hallazgos por detector</h2>
              <p className="mb-2 text-[12px] text-muted">Distribución en el periodo seleccionado</p>
              {overview.loading && !o ? (
                <div className="flex flex-1 items-center justify-center">
                  <div className="skeleton h-[180px] w-[180px] rounded-full" />
                </div>
              ) : donutData.length === 0 ? (
                <EmptyState
                  className="py-8"
                  title="Sin hallazgos"
                  description="No se detectaron riesgos en este periodo."
                />
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center gap-4 sm:flex-row xl:flex-col 2xl:flex-row">
                  <DonutChart
                    data={donutData}
                    centerLabel="Hallazgos"
                    centerValue={o?.totals.findings ?? 0}
                  />
                  <DonutLegend data={donutData} className="w-full flex-1" />
                </div>
              )}
            </section>
          </div>

          {/* Modelos + hallazgos recientes */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
            <section className="card-pad">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="text-[15px] font-bold text-ink">Modelos más usados</h2>
                  <p className="text-[12px] text-muted">Peticiones por modelo</p>
                </div>
                <ModelIcon size={18} className="text-muted" />
              </div>
              {overview.loading && !o ? (
                <div className="space-y-3">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <div key={i} className="space-y-1.5">
                      <div className="skeleton h-3.5 w-32" />
                      <div className="skeleton h-2 w-full rounded-full" />
                    </div>
                  ))}
                </div>
              ) : (o?.models.length ?? 0) === 0 ? (
                <EmptyState title="Sin datos de modelos" className="py-8" />
              ) : (
                <ul className="space-y-3.5">
                  {o!.models.slice(0, 7).map((m) => (
                    <li key={m.model}>
                      <div className="mb-1 flex items-baseline justify-between gap-2">
                        <span className="truncate font-mono text-[12.5px] font-semibold text-ink">
                          {m.model}
                        </span>
                        <span className="shrink-0 font-mono text-[11.5px] text-muted">
                          {formatNumber(m.requests)} · {formatUsd(m.cost)}
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-surface2">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-brand-cyan via-brand to-brand-violet transition-[width] duration-500"
                          style={{ width: `${(m.requests / maxModelReq) * 100}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="card overflow-hidden xl:col-span-2">
              <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3.5 sm:px-5">
                <div>
                  <h2 className="text-[15px] font-bold text-ink">Hallazgos recientes</h2>
                  <p className="text-[12px] text-muted">Últimas detecciones de todos los detectores</p>
                </div>
                <Button variant="ghost" size="sm" onClick={() => navigate("/traffic")}>
                  Ver tráfico <ArrowRight size={14} />
                </Button>
              </div>
              {overview.loading && !o ? (
                <div className="space-y-2 p-4">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <div key={i} className="skeleton h-14 w-full rounded-md" />
                  ))}
                </div>
              ) : (o?.recent_findings.length ?? 0) === 0 ? (
                <EmptyState
                  title="Todo limpio"
                  description="No hay hallazgos recientes en el periodo seleccionado."
                />
              ) : (
                <ul className="divide-y divide-line/60">
                  {o!.recent_findings.map((f) => (
                    <li key={f.id}>
                      <button
                        type="button"
                        onClick={() => f.request_id && navigate(`/traffic?request=${f.request_id}`)}
                        disabled={!f.request_id}
                        className={cn(
                          "flex w-full items-start gap-3 px-4 py-3 text-left transition-colors sm:px-5",
                          f.request_id ? "hover:bg-surface2/60" : "cursor-default",
                        )}
                      >
                        <span
                          className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border"
                          style={{
                            color: detectorColor(f.detector),
                            borderColor: `${detectorColor(f.detector)}44`,
                            background: `${detectorColor(f.detector)}12`,
                          }}
                        >
                          <DetectorIcon detector={f.detector} size={15} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13px] font-semibold text-ink">{f.message}</p>
                          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                            <SevBadge severity={f.severity} />
                            <span className="text-[11px] font-medium text-muted">
                              {detectorLabel(f.detector)}
                              {f.rule_id ? ` · ${f.rule_id}` : ""}
                            </span>
                            {f.matched && (
                              <code className="max-w-[220px] truncate font-mono text-[10.5px] text-[#ff93a6]">
                                {f.matched}
                              </code>
                            )}
                          </div>
                        </div>
                        <span className="shrink-0 text-[11px] text-muted">{timeAgo(f.ts)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          {/* Alertas abiertas */}
          <section className="card overflow-hidden">
            <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3.5 sm:px-5">
              <div className="flex items-center gap-2.5">
                <BellRing size={17} className="text-warn" />
                <div>
                  <h2 className="text-[15px] font-bold text-ink">Alertas abiertas</h2>
                  <p className="text-[12px] text-muted">Requieren atención o revisión manual</p>
                </div>
              </div>
              <Button variant="outline" size="sm" onClick={() => navigate("/alerts")}>
                Ir a alertas <ArrowRight size={14} />
              </Button>
            </div>
            {alerts.loading && openAlerts.length === 0 ? (
              <div className="space-y-2 p-4">
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="skeleton h-12 w-full rounded-md" />
                ))}
              </div>
            ) : openAlerts.length === 0 ? (
              <EmptyState
                icon={<BellRing size={22} />}
                title="No hay alertas abiertas"
                description="Tu puerta de seguridad está al día. Las nuevas alertas aparecerán aquí."
              />
            ) : (
              <ul className="divide-y divide-line/60">
                {openAlerts.slice(0, 5).map((a) => (
                  <li key={a.id}>
                    <Link
                      to="/alerts"
                      className="flex items-start gap-3 px-4 py-3 transition-colors hover:bg-surface2/60 sm:px-5"
                    >
                      <SeverityBadge severity={a.severity} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-bold text-ink">{a.title}</p>
                        <p className="truncate text-[12.5px] text-muted">{a.message}</p>
                      </div>
                      <span className="shrink-0 text-[11px] text-muted">{timeAgo(a.ts)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
