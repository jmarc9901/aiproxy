import { useState } from "react";
import { ScrollText, ChevronRight, ShieldCheck, KeyRound, ServerCog, Bell, Blocks, Settings2, LogIn, Gauge, FileDown, FileJson, FileText } from "lucide-react";
import { useApi } from "@/lib/client";
import { TOKEN_KEY } from "@/lib/api";
import { useAsync } from "@/lib/hooks";
import type { AuditEvent } from "@/lib/types";
import { cn, formatDateTimeFull, timeAgo } from "@/lib/utils";
import {
  PageHeader,
  Badge,
  Table,
  THead,
  TBody,
  TR,
  TH,
  TD,
  TableSkeleton,
  EmptyState,
  ErrorState,
  Button,
} from "@/components/ui";

function actionTone(action: string): "brand" | "success" | "danger" | "warning" | "violet" | "neutral" | "info" {
  if (action.includes("delete") || action.includes("block") || action.includes("deny") || action.includes("revoke"))
    return "danger";
  if (action.includes("create") || action.includes("approve") || action.includes("resolve") || action.includes("login"))
    return "success";
  if (action.includes("update") || action.includes("upsert")) return "brand";
  if (action.includes("budget") || action.includes("rate")) return "warning";
  if (action.includes("mcp") || action.includes("approval")) return "violet";
  return "neutral";
}

function actionIcon(action: string) {
  if (action.startsWith("key")) return KeyRound;
  if (action.startsWith("provider")) return ServerCog;
  if (action.startsWith("alert")) return Bell;
  if (action.startsWith("mcp") || action.startsWith("approval")) return Blocks;
  if (action.startsWith("policy")) return ShieldCheck;
  if (action.startsWith("session")) return LogIn;
  if (action.includes("budget") || action.includes("rate")) return Gauge;
  return Settings2;
}

function AuditRow({ event }: { event: AuditEvent }) {
  const [open, setOpen] = useState(false);
  const Icon = actionIcon(event.action);
  let detailPretty = event.detail;
  if (event.detail) {
    try {
      detailPretty = JSON.stringify(JSON.parse(event.detail), null, 2);
    } catch {
      /* texto plano */
    }
  }
  const hasDetail = !!event.detail;

  return (
    <>
      <TR
        className={cn(hasDetail && "clickable")}
        tabIndex={hasDetail ? 0 : undefined}
        role={hasDetail ? "button" : undefined}
        aria-expanded={hasDetail ? open : undefined}
        onClick={() => hasDetail && setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (hasDetail && (e.key === "Enter" || e.key === " ")) {
            e.preventDefault();
            setOpen((v) => !v);
          }
        }}
      >
        <TD className="whitespace-nowrap">
          <div className="flex items-center gap-2">
            {hasDetail && (
              <ChevronRight
                size={14}
                className={cn("shrink-0 text-muted transition-transform", open && "rotate-90")}
              />
            )}
            <div className="flex flex-col">
              <span className="text-[12.5px] font-semibold text-ink">{timeAgo(event.ts)}</span>
              <span className="font-mono text-[10.5px] text-muted">{formatDateTimeFull(event.ts)}</span>
            </div>
          </div>
        </TD>
        <TD>
          <span className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-ink">
            <Icon size={14} className="text-muted" />
            {event.actor}
          </span>
        </TD>
        <TD>
          <Badge tone={actionTone(event.action)} className="font-mono">
            {event.action}
          </Badge>
        </TD>
        <TD>
          <code className="max-w-[220px] truncate font-mono text-[11.5px] text-ink/85" title={event.target ?? ""}>
            {event.target ?? "—"}
          </code>
        </TD>
        <TD className="hidden md:table-cell">
          <span className="font-mono text-[11.5px] text-muted">{event.ip ?? "—"}</span>
        </TD>
      </TR>
      {open && hasDetail && (
        <tr className="bg-bg/40">
          <td colSpan={5} className="px-4 py-3 sm:px-6">
            <div className="ml-0 sm:ml-8">
              <p className="mb-1.5 text-[10.5px] font-bold uppercase tracking-[0.12em] text-muted">
                Detalle del evento
              </p>
              <pre className="code-block max-h-[320px]">{detailPretty}</pre>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

export default function AuditPage() {
  const { api, demo } = useApi();
  const state = useAsync(() => api.listAudit({ limit: 200 }), [api]);
  const events = state.data?.items ?? [];
  const [exporting, setExporting] = useState<"md" | "json" | "html" | null>(null);

  async function downloadCompliance(format: "md" | "json" | "html") {
    try {
      setExporting(format);
      const token = localStorage.getItem(TOKEN_KEY) ?? "";
      const res = await fetch(`/api/v1/reports/compliance?format=${format}&range=30d`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const ext = format === "md" ? "md" : format === "json" ? "json" : "html";
      a.download = `aiproxy-informe-cumplimiento.${ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setExporting(null);
    }
  }

  return (
    <div>
      <PageHeader
        title="Auditoría"
        description="Registro de acciones administrativas y eventos de seguridad. Las filas con detalle se expanden al hacer clic. Exporta el informe de cumplimiento RGPD / UE AI Act con evidencia real."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {!demo && (
              <>
                <Button variant="outline" size="sm" onClick={() => downloadCompliance("md")} disabled={exporting !== null}>
                  <FileDown size={14} /> {exporting === "md" ? "Generando…" : "Informe MD"}
                </Button>
                <Button variant="outline" size="sm" onClick={() => downloadCompliance("json")} disabled={exporting !== null}>
                  <FileJson size={14} /> {exporting === "json" ? "Generando…" : "JSON"}
                </Button>
                <Button variant="outline" size="sm" onClick={() => downloadCompliance("html")} disabled={exporting !== null}>
                  <FileText size={14} /> {exporting === "html" ? "Generando…" : "HTML/PDF"}
                </Button>
              </>
            )}
            <Button variant="outline" size="sm" onClick={state.reload} disabled={state.loading}>
              <ScrollText size={14} /> Recargar
            </Button>
          </div>
        }
      />
      <div className="card overflow-hidden">
        {state.error ? (
          <div className="p-4">
            <ErrorState error={state.error} onRetry={state.reload} />
          </div>
        ) : state.loading && events.length === 0 ? (
          <TableSkeleton rows={10} cols={5} />
        ) : events.length === 0 ? (
          <EmptyState icon={<ScrollText size={22} />} title="No hay eventos de auditoría" description="Las acciones administrativas y los eventos del sistema quedarán registrados aquí." />
        ) : (
          <Table>
            <THead>
              <TR>
                <TH className="min-w-[170px]">Tiempo</TH>
                <TH className="min-w-[120px]">Actor</TH>
                <TH className="min-w-[170px]">Acción</TH>
                <TH className="min-w-[160px]">Objeto</TH>
                <TH className="hidden min-w-[120px] md:table-cell">IP</TH>
              </TR>
            </THead>
            <TBody>
              {events.map((e) => (
                <AuditRow key={e.id} event={e} />
              ))}
            </TBody>
          </Table>
        )}
      </div>
    </div>
  );
}
