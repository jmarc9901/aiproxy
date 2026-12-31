import { useState } from "react";
import {
  Clock,
  Cpu,
  Coins,
  ArrowRightToLine,
  ArrowLeftToLine,
  Globe,
  KeyRound,
  AppWindow,
  Server,
  Hash,
  ShieldQuestion,
} from "lucide-react";
import type { RequestDetail } from "@/lib/types";
import { formatDateTimeFull, formatNumber, formatUsd, formatDecimal } from "@/lib/utils";
import { DecisionBadge } from "./badges";
import { FindingTimeline } from "./FindingTimeline";
import { CopyButton } from "@/components/ui/feedback";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";

function MetaItem({
  icon: Icon,
  label,
  value,
  mono,
}: {
  icon: typeof Clock;
  label: string;
  value: React.ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="flex items-start gap-2.5 rounded-md border border-line/70 bg-bg/35 px-3 py-2">
      <Icon size={15} className="mt-0.5 shrink-0 text-muted" />
      <div className="min-w-0">
        <p className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-muted">{label}</p>
        <div className={`truncate text-[12.5px] font-semibold text-ink ${mono ? "font-mono" : ""}`} title={typeof value === "string" ? value : undefined}>
          {value ?? "—"}
        </div>
      </div>
    </div>
  );
}

export function RequestDetailPanel({ detail }: { detail: RequestDetail }) {
  const [tab, setTab] = useState("request");
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <DecisionBadge decision={detail.decision} blocked={detail.blocked} />
        <span
          className={`chip font-mono ${
            (detail.status_code ?? 0) >= 400
              ? "border-danger/40 bg-danger/10 text-danger"
              : "border-ok/35 bg-ok/10 text-ok"
          }`}
        >
          HTTP {detail.status_code ?? "—"}
        </span>
        {detail.stream && <span className="chip border-line bg-surface2 text-muted">stream SSE</span>}
        <span className="ml-auto flex items-center gap-1.5">
          <CopyButton value={detail.id} label="Copiar ID" iconOnly size="iconSm" />
          <code className="font-mono text-[11.5px] text-muted">{detail.id}</code>
        </span>
      </div>

      {detail.reason && (
        <div className="rounded-md border border-warn/30 bg-warn/[0.08] px-3.5 py-2.5 text-[13px] leading-5 text-[#ffd99a]">
          {detail.reason}
        </div>
      )}

      <section>
        <h3 className="mb-2 text-[11px] font-bold uppercase tracking-[0.12em] text-muted">Metadatos</h3>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <MetaItem icon={Clock} label="Fecha (UTC local)" value={formatDateTimeFull(detail.ts)} />
          <MetaItem icon={Cpu} label="Modelo" value={detail.model} mono />
          <MetaItem icon={Server} label="Proveedor" value={detail.provider} mono />
          <MetaItem icon={AppWindow} label="Aplicación" value={detail.app} />
          <MetaItem icon={KeyRound} label="Clave" value={detail.key_name} />
          <MetaItem icon={Globe} label="IP cliente" value={detail.client_ip} mono />
          <MetaItem icon={ArrowRightToLine} label="Tokens entrada" value={formatNumber(detail.prompt_tokens)} mono />
          <MetaItem icon={ArrowLeftToLine} label="Tokens salida" value={formatNumber(detail.completion_tokens)} mono />
          <MetaItem icon={Hash} label="Tokens totales" value={formatNumber(detail.total_tokens)} mono />
          <MetaItem icon={Coins} label="Coste" value={formatUsd(detail.cost_usd)} mono />
          <MetaItem icon={Clock} label="Latencia" value={`${formatNumber(detail.latency_ms)} ms`} mono />
          <MetaItem icon={ShieldQuestion} label="Método / ruta" value={`${detail.method ?? "POST"} ${detail.path ?? ""}`} mono />
        </div>
      </section>

      <section>
        <h3 className="mb-2 text-[11px] font-bold uppercase tracking-[0.12em] text-muted">
          Hallazgos de inspección ({detail.findings.length})
        </h3>
        <FindingTimeline findings={detail.findings} />
      </section>

      <section>
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="request">
              <ArrowRightToLine size={14} /> Request
            </TabsTrigger>
            <TabsTrigger value="response">
              <ArrowLeftToLine size={14} /> Response
            </TabsTrigger>
          </TabsList>
          <TabsContent value="request" className="mt-3">
            <div className="mb-2 flex justify-end">
              <CopyButton value={detail.request_excerpt ?? ""} label="Copiar request" size="sm" />
            </div>
            <pre className="code-block max-h-[420px]">{detail.request_excerpt ?? "Sin extracto disponible."}</pre>
          </TabsContent>
          <TabsContent value="response" className="mt-3">
            <div className="mb-2 flex justify-end">
              <CopyButton value={detail.response_excerpt ?? ""} label="Copiar response" size="sm" />
            </div>
            <pre className="code-block max-h-[420px]">{detail.response_excerpt ?? "Sin extracto disponible."}</pre>
          </TabsContent>
        </Tabs>
      </section>

      <p className="text-[11px] text-muted/70">
        Los extractos se muestran tal y como quedaron tras la redacción de secretos y datos
        personales. Latencia media de referencia: {formatDecimal(detail.latency_ms ?? 0, 0)} ms.
      </p>
    </div>
  );
}
