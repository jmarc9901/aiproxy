import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Search, X, RefreshCw, ArrowRight, FilterX, Radio } from "lucide-react";
import { useApi } from "@/lib/client";
import { useAsync, usePolling } from "@/lib/hooks";
import type { RequestDetail } from "@/lib/types";
import {
  formatNumber,
  formatUsd,
  timeAgo,
  formatDateTime,
  cn,
} from "@/lib/utils";
import { compactNumber } from "@/components/charts/chart-utils";
import {
  PageHeader,
  Button,
  Input,
  Select,
  Switch,
  Table,
  THead,
  TBody,
  TR,
  TH,
  TD,
  TableSkeleton,
  EmptyState,
  ErrorState,
  Drawer,
  Spinner,
} from "@/components/ui";
import { DecisionBadge } from "@/components/domain/badges";
import { RequestDetailPanel } from "@/components/domain/RequestDetailPanel";

const PAGE_STEP = 25;

export default function TrafficPage() {
  const { api } = useApi();
  const [searchParams, setSearchParams] = useSearchParams();

  const [qInput, setQInput] = useState("");
  const [q, setQ] = useState("");
  const [blocked, setBlocked] = useState("");
  const [model, setModel] = useState("");
  const [limit, setLimit] = useState(PAGE_STEP);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(searchParams.get("request"));

  // Debounce del buscador.
  useEffect(() => {
    const t = window.setTimeout(() => setQ(qInput.trim()), 350);
    return () => window.clearTimeout(t);
  }, [qInput]);

  // Si la URL trae ?request=..., abrir el detalle.
  useEffect(() => {
    const id = searchParams.get("request");
    if (id) setSelectedId(id);
  }, [searchParams]);

  const providers = useAsync(() => api.listProviders(), [api]);
  const modelOptions = useMemo(
    () => [...new Set((providers.data?.items ?? []).flatMap((p) => p.models))].sort(),
    [providers.data],
  );

  const query = useMemo(
    () => ({ limit, offset: 0, q, blocked, model }),
    [limit, q, blocked, model],
  );
  const list = useAsync(() => api.listRequests(query), [api, query]);
  usePolling(list.reload, 10000, autoRefresh && selectedId === null);

  const detail = useAsync<RequestDetail>(
    () => (selectedId ? api.getRequest(selectedId) : Promise.reject(new Error("sin id"))),
    [api, selectedId],
  );

  const items = list.data?.items ?? [];
  const total = list.data?.total ?? 0;
  const hasMore = items.length < total;

  const openDetail = (id: string) => {
    setSelectedId(id);
    setSearchParams({ request: id }, { replace: true });
  };
  const closeDetail = () => {
    setSelectedId(null);
    setSearchParams({}, { replace: true });
  };

  const resetFilters = () => {
    setQInput("");
    setQ("");
    setBlocked("");
    setModel("");
    setLimit(PAGE_STEP);
  };

  const filtersActive = !!(q || blocked || model);

  return (
    <div>
      <PageHeader
        title="Tráfico"
        description="Registro denso de peticiones al proxy con su decisión, coste, tokens y trazabilidad de hallazgos."
        actions={
          <div className="flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2">
            <Radio size={15} className={cn(autoRefresh ? "text-ok animate-pulse-dot" : "text-muted")} />
            <span className="text-[12.5px] font-semibold text-ink">Auto-refresco 10 s</span>
            <Switch checked={autoRefresh} onCheckedChange={setAutoRefresh} aria-label="Activar auto-refresco" />
          </div>
        }
      />

      {/* Barra de filtros */}
      <div className="card-pad mb-4">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-[1fr_180px_200px_auto]">
          <div className="relative">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <Input
              value={qInput}
              onChange={(e) => {
                setQInput(e.target.value);
                setLimit(PAGE_STEP);
              }}
              placeholder="Buscar por ID, app, clave, modelo, IP, motivo…"
              aria-label="Buscar en el tráfico"
              className="pl-9 pr-9"
            />
            {qInput && (
              <button
                type="button"
                aria-label="Limpiar búsqueda"
                onClick={() => setQInput("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted hover:text-ink"
              >
                <X size={15} />
              </button>
            )}
          </div>

          <Select
            value={blocked}
            aria-label="Filtrar por decisión"
            onChange={(e) => {
              setBlocked(e.target.value);
              setLimit(PAGE_STEP);
            }}
          >
            <option value="">Todas las decisiones</option>
            <option value="false">Permitidas / redactadas</option>
            <option value="true">Solo bloqueadas</option>
          </Select>

          <Select
            value={model}
            aria-label="Filtrar por modelo"
            onChange={(e) => {
              setModel(e.target.value);
              setLimit(PAGE_STEP);
            }}
          >
            <option value="">Todos los modelos</option>
            {modelOptions.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </Select>

          <div className="flex gap-2">
            <Button variant="outline" onClick={() => list.reload()} disabled={list.loading} className="flex-1 lg:flex-none">
              <RefreshCw size={14} className={cn(list.loading && "animate-spin")} />
              Actualizar
            </Button>
            {filtersActive && (
              <Button variant="ghost" onClick={resetFilters} aria-label="Quitar filtros">
                <FilterX size={15} />
                <span className="hidden sm:inline">Limpiar</span>
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Tabla */}
      <div className="card overflow-hidden">
        {list.error ? (
          <div className="p-4">
            <ErrorState error={list.error} onRetry={list.reload} />
          </div>
        ) : list.loading && items.length === 0 ? (
          <TableSkeleton rows={12} cols={9} />
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Search size={22} />}
            title="No hay peticiones que coincidan"
            description={
              filtersActive
                ? "Prueba a ampliar la búsqueda o limpiar los filtros."
                : "Cuando tu aplicación envíe peticiones al proxy, aparecerán aquí."
            }
            action={
              filtersActive ? (
                <Button variant="outline" size="sm" onClick={resetFilters}>
                  Limpiar filtros
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <Table>
              <THead>
                <TR>
                  <TH className="min-w-[118px]">Hora</TH>
                  <TH className="min-w-[150px]">Modelo</TH>
                  <TH className="min-w-[150px]">App / clave</TH>
                  <TH className="hidden min-w-[110px] md:table-cell">Proveedor</TH>
                  <TH className="hidden min-w-[110px] text-right lg:table-cell">Tokens E/S</TH>
                  <TH className="hidden min-w-[92px] text-right sm:table-cell">Coste</TH>
                  <TH className="hidden min-w-[86px] text-right md:table-cell">Latencia</TH>
                  <TH className="min-w-[118px]">Decisión</TH>
                  <TH className="min-w-[70px] text-right">HTTP</TH>
                </TR>
              </THead>
              <TBody>
                {items.map((r) => (
                  <TR
                    key={r.id}
                    className="clickable"
                    tabIndex={0}
                    role="button"
                    aria-label={`Ver detalle de la petición ${r.id}`}
                    onClick={() => openDetail(r.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        openDetail(r.id);
                      }
                    }}
                  >
                    <TD>
                      <div className="flex flex-col">
                        <span className="text-[12.5px] font-semibold text-ink">{timeAgo(r.ts)}</span>
                        <span className="font-mono text-[10.5px] text-muted" title={formatDateTime(r.ts)}>
                          {formatDateTime(r.ts)}
                        </span>
                      </div>
                    </TD>
                    <TD>
                      <div className="flex flex-col">
                        <span className="max-w-[180px] truncate font-mono text-[12.5px] font-semibold text-ink">
                          {r.model ?? "—"}
                        </span>
                        <span className="max-w-[180px] truncate text-[11px] text-muted">
                          {r.stream ? "stream · " : ""}
                          {r.path?.replace("/v1/", "") ?? ""}
                        </span>
                      </div>
                    </TD>
                    <TD>
                      <div className="flex flex-col">
                        <span className="max-w-[170px] truncate text-[12.5px] font-semibold text-ink">
                          {r.app ?? "—"}
                        </span>
                        <span className="max-w-[170px] truncate text-[11px] text-muted">
                          {r.key_name ?? r.key_id ?? "sin clave"}
                        </span>
                      </div>
                    </TD>
                    <TD className="hidden md:table-cell">
                      <span className="font-mono text-[12px] text-muted">{r.provider ?? "—"}</span>
                    </TD>
                    <TD className="hidden text-right font-mono text-[12px] text-ink/85 lg:table-cell">
                      {r.total_tokens ? (
                        <span title={`${formatNumber(r.prompt_tokens)} entrada / ${formatNumber(r.completion_tokens)} salida`}>
                          {compactNumber(r.prompt_tokens ?? 0)}
                          <span className="text-muted"> / </span>
                          {compactNumber(r.completion_tokens ?? 0)}
                        </span>
                      ) : (
                        "—"
                      )}
                    </TD>
                    <TD className="hidden text-right font-mono text-[12px] text-ink/85 sm:table-cell">
                      {formatUsd(r.cost_usd)}
                    </TD>
                    <TD className="hidden text-right font-mono text-[12px] text-muted md:table-cell">
                      {r.latency_ms != null ? `${formatNumber(r.latency_ms)} ms` : "—"}
                    </TD>
                    <TD>
                      <DecisionBadge decision={r.decision} blocked={r.blocked} />
                    </TD>
                    <TD className="text-right">
                      <span
                        className={cn(
                          "font-mono text-[12px] font-bold",
                          (r.status_code ?? 0) >= 400 ? "text-danger" : "text-ok",
                        )}
                      >
                        {r.status_code ?? "—"}
                      </span>
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>

            <div className="flex flex-col items-center justify-between gap-3 border-t border-line px-4 py-3 sm:flex-row">
              <p className="text-[12px] text-muted">
                Mostrando <span className="font-bold text-ink">{items.length}</span> de{" "}
                <span className="font-bold text-ink">{total}</span> peticiones
              </p>
              {hasMore ? (
                <Button variant="outline" size="sm" onClick={() => setLimit((n) => n + PAGE_STEP)} disabled={list.loading}>
                  {list.loading ? <Spinner size={14} /> : <ArrowRight size={14} />}
                  Cargar más
                </Button>
              ) : (
                <span className="text-[12px] font-medium text-muted">No hay más registros</span>
              )}
            </div>
          </>
        )}
      </div>

      {/* Drawer de detalle */}
      <Drawer
        open={!!selectedId}
        onClose={closeDetail}
        width="max-w-3xl"
        title={
          detail.data ? (
            <span className="flex items-center gap-2">
              Petición <span className="font-mono text-[14px] text-brand-cyan">{detail.data.id}</span>
            </span>
          ) : (
            "Detalle de petición"
          )
        }
        subtitle={detail.data ? `${detail.data.model ?? ""} · ${formatDateTime(detail.data.ts)}` : selectedId ?? ""}
      >
        {detail.loading ? (
          <div className="space-y-3">
            <div className="skeleton h-20 w-full rounded-lg" />
            <div className="skeleton h-40 w-full rounded-lg" />
            <div className="skeleton h-60 w-full rounded-lg" />
          </div>
        ) : detail.error ? (
          <ErrorState error={detail.error} onRetry={detail.reload} />
        ) : detail.data ? (
          <RequestDetailPanel detail={detail.data} />
        ) : null}
      </Drawer>
    </div>
  );
}
