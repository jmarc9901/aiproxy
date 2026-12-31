import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Bell,
  BellOff,
  AlertOctagon,
  AlertTriangle,
  Info,
  CheckCircle2,
  CheckCheck,
  ArrowRight,
} from "lucide-react";
import { useApi } from "@/lib/client";
import { useAsync, usePolling } from "@/lib/hooks";
import type { Alert, Severity } from "@/lib/types";
import { cn, formatDateTimeFull, timeAgo } from "@/lib/utils";
import { severityStyle } from "@/lib/visual";
import {
  PageHeader,
  Button,
  Badge,
  SegmentedControl,
  EmptyState,
  ErrorState,
  Spinner,
  useToast,
} from "@/components/ui";

type Filter = "open" | "resolved" | "all";

function SeverityIcon({ severity, size = 20 }: { severity: Severity | string; size?: number }) {
  if (severity === "critical" || severity === "high") return <AlertOctagon size={size} />;
  if (severity === "medium" || severity === "low") return <AlertTriangle size={size} />;
  return <Info size={size} />;
}

function AlertCard({ alert, onResolved }: { alert: Alert; onResolved: () => void }) {
  const { api } = useApi();
  const toast = useToast();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const style = severityStyle(alert.severity);
  const open = alert.status === "open";

  const resolve = async () => {
    setBusy(true);
    try {
      await api.resolveAlert(alert.id);
      toast.success("Alerta resuelta", alert.title);
      onResolved();
    } catch (err) {
      toast.error("No se pudo resolver", err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(false);
    }
  };

  return (
    <article
      className={cn(
        "card relative overflow-hidden p-4 transition-all sm:p-5",
        !open && "opacity-75",
      )}
    >
      <span
        className="absolute inset-y-0 left-0 w-[3px]"
        style={{ background: style.color }}
        aria-hidden
      />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <span
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border"
          style={{ color: style.color, borderColor: `${style.color}44`, background: `${style.color}14` }}
        >
          <SeverityIcon severity={alert.severity} />
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[14.5px] font-bold text-ink">{alert.title}</h2>
            <Badge tone={style.tone}>{style.label}</Badge>
            {open ? (
              <Badge tone="warning" dot>Abierta</Badge>
            ) : (
              <Badge tone="success" dot>Resuelta</Badge>
            )}
            <Badge tone="outline" className="font-mono">{alert.kind}</Badge>
          </div>
          <p className="mt-1 text-[13px] leading-5 text-muted">{alert.message}</p>
          <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11.5px] text-muted">
            <span title={formatDateTimeFull(alert.ts)}>{timeAgo(alert.ts)}</span>
            {alert.request_id && (
              <button
                type="button"
                onClick={() => navigate(`/traffic?request=${alert.request_id}`)}
                className="inline-flex items-center gap-1 font-mono text-brand-cyan hover:underline"
              >
                {alert.request_id} <ArrowRight size={11} />
              </button>
            )}
            {!open && alert.resolved_at && (
              <span className="inline-flex items-center gap-1">
                <CheckCheck size={13} className="text-ok" /> resuelta {timeAgo(alert.resolved_at)}
              </span>
            )}
          </div>
        </div>

        {open && (
          <Button variant="outline" size="sm" onClick={resolve} disabled={busy} className="shrink-0">
            {busy ? <Spinner size={14} /> : <CheckCircle2 size={14} />}
            Resolver
          </Button>
        )}
      </div>
    </article>
  );
}

export default function AlertsPage() {
  const { api } = useApi();
  const [filter, setFilter] = useState<Filter>("open");
  const state = useAsync(() => api.listAlerts({ status: filter }), [api, filter]);
  usePolling(state.reload, 10000);

  const alerts = state.data?.items ?? [];
  const counts = useMemo(() => {
    // El filtro lo hace el endpoint/mock; para los contadores rápidos usamos los datos cargados.
    return { shown: state.data?.total ?? alerts.length };
  }, [state.data, alerts.length]);

  return (
    <div>
      <PageHeader
        title="Alertas"
        description="Avisos de secretos, inyección, presupuesto, límites de tasa y aprobaciones pendientes."
        actions={
          <SegmentedControl
            ariaLabel="Filtrar alertas"
            value={filter}
            onChange={setFilter}
            options={[
              { value: "open", label: "Abiertas" },
              { value: "resolved", label: "Resueltas" },
              { value: "all", label: "Todas" },
            ]}
          />
        }
      />

      {state.error ? (
        <ErrorState error={state.error} onRetry={state.reload} />
      ) : state.loading && alerts.length === 0 ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="skeleton h-28 rounded-lg" />
          ))}
        </div>
      ) : alerts.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={filter === "open" ? <BellOff size={22} /> : <Bell size={22} />}
            title={filter === "open" ? "No hay alertas abiertas" : "No hay alertas en esta vista"}
            description={
              filter === "open"
                ? "Tu puerta de seguridad no tiene incidentes pendientes. El polling revisa nuevas alertas cada 10 segundos."
                : "Cambia el filtro para ver alertas abiertas o el historial completo."
            }
          />
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-[12px] font-medium text-muted">
            {counts.shown} alerta{counts.shown === 1 ? "" : "s"} · actualización automática cada 10 s
          </p>
          {alerts.map((a) => (
            <AlertCard key={a.id} alert={a} onResolved={state.reload} />
          ))}
        </div>
      )}
    </div>
  );
}
