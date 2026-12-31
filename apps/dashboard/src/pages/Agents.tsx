import { useEffect, useState, type FormEvent } from "react";
import {
  Bot,
  Plus,
  Pencil,
  Trash2,
  Blocks,
  Wrench,
  CheckCircle2,
  XCircle,
  Terminal,
  Globe,
  Network,
  Save,
  ShieldQuestion,
  History,
  Clock,
} from "lucide-react";
import { useApi } from "@/lib/client";
import { useAsync } from "@/lib/hooks";
import type {
  Approval,
  McpServer,
  McpServerUpsert,
  PolicyAction,
  PolicyConfig,
  ToolRule,
} from "@/lib/types";
import {
  actionLabel,
  argsToText,
  cn,
  envToText,
  formatDateTime,
  parseArgsText,
  parseEnvText,
  timeAgo,
} from "@/lib/utils";
import {
  PageHeader,
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
  Button,
  Input,
  Label,
  Select,
  Textarea,
  Switch,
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
  Dialog,
  ConfirmDialog,
  SegmentedControl,
  useToast,
  Spinner,
} from "@/components/ui";

/* ============================ Servidores MCP ============================ */

interface ServerForm {
  name: string;
  transport: "stdio" | "http" | "sse";
  command: string;
  args: string;
  url: string;
  env: string;
  default_action: PolicyAction;
  enabled: boolean;
}

const EMPTY_SERVER: ServerForm = {
  name: "",
  transport: "stdio",
  command: "",
  args: "",
  url: "",
  env: "",
  default_action: "review",
  enabled: true,
};

function transportIcon(t: string) {
  if (t === "stdio") return Terminal;
  if (t === "sse") return Network;
  return Globe;
}

function McpServersTab() {
  const { api } = useApi();
  const toast = useToast();
  const state = useAsync(() => api.listMcpServers(), [api]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<McpServer | null>(null);
  const [form, setForm] = useState<ServerForm>(EMPTY_SERVER);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<McpServer | null>(null);
  const [busy, setBusy] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const servers = state.data?.items ?? [];

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_SERVER);
    setError(null);
    setDialogOpen(true);
  };

  const openEdit = (s: McpServer) => {
    setEditing(s);
    setForm({
      name: s.name,
      transport: s.transport,
      command: s.command ?? "",
      args: argsToText(s.args),
      url: s.url ?? "",
      env: envToText(s.env),
      default_action: s.default_action,
      enabled: s.enabled,
    });
    setError(null);
    setDialogOpen(true);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return setError("El nombre del servidor es obligatorio.");
    if (form.transport === "stdio" && !form.command.trim())
      return setError("Indica el comando para el transporte stdio (por ejemplo npx o node).");
    if (form.transport !== "stdio" && !form.url.trim())
      return setError("Indica la URL del servidor para transportes HTTP o SSE.");

    const body: McpServerUpsert = {
      name: form.name.trim(),
      transport: form.transport,
      command: form.transport === "stdio" ? form.command.trim() : null,
      args: form.transport === "stdio" ? parseArgsText(form.args) : [],
      url: form.transport !== "stdio" ? form.url.trim() : null,
      env: parseEnvText(form.env),
      default_action: form.default_action,
      enabled: form.enabled,
    };
    setSaving(true);
    try {
      await api.upsertMcpServer(editing?.id ?? null, body);
      toast.success(editing ? "Servidor actualizado" : "Servidor añadido", form.name);
      setDialogOpen(false);
      await state.reload();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "No se pudo guardar el servidor.";
      setError(msg);
      toast.error("Error al guardar", msg);
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (s: McpServer, enabled: boolean) => {
    setTogglingId(s.id);
    try {
      await api.upsertMcpServer(s.id, {
        name: s.name,
        transport: s.transport,
        command: s.command,
        args: s.args,
        url: s.url,
        env: s.env,
        default_action: s.default_action,
        enabled,
      });
      await state.reload();
      toast.success(enabled ? "Servidor activado" : "Servidor desactivado", s.name);
    } catch (err) {
      toast.error("No se pudo cambiar el estado", err instanceof Error ? err.message : undefined);
    } finally {
      setTogglingId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await api.deleteMcpServer(deleteTarget.id);
      toast.success("Servidor eliminado", deleteTarget.name);
      setDeleteTarget(null);
      await state.reload();
    } catch (err) {
      toast.error("No se pudo eliminar", err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="mb-4 flex justify-end">
        <Button size="sm" onClick={openCreate}>
          <Plus size={15} /> Añadir servidor MCP
        </Button>
      </div>

      <div className="card overflow-hidden">
        {state.error ? (
          <div className="p-4">
            <ErrorState error={state.error} onRetry={state.reload} />
          </div>
        ) : state.loading && servers.length === 0 ? (
          <TableSkeleton rows={4} cols={7} />
        ) : servers.length === 0 ? (
          <EmptyState
            icon={<Blocks size={22} />}
            title="No hay servidores MCP"
            description="Conecta servidores de herramientas por stdio, HTTP o SSE para que tus agentes puedan usarlos bajo política."
            action={
              <Button size="sm" onClick={openCreate}>
                <Plus size={15} /> Añadir servidor
              </Button>
            }
          />
        ) : (
          <Table>
            <THead>
              <TR>
                <TH className="min-w-[150px]">Nombre</TH>
                <TH className="min-w-[100px]">Transporte</TH>
                <TH className="min-w-[220px]">Comando / URL</TH>
                <TH className="hidden min-w-[110px] md:table-cell">Acción defecto</TH>
                <TH className="min-w-[90px]">Activo</TH>
                <TH className="min-w-[100px] text-right">Acciones</TH>
              </TR>
            </THead>
            <TBody>
              {servers.map((s) => {
                const TIcon = transportIcon(s.transport);
                return (
                  <TR key={s.id}>
                    <TD>
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-brand-violet/30 bg-brand-violet/12 text-brand-violet">
                          <Blocks size={15} />
                        </span>
                        <div>
                          <p className="text-[13.5px] font-bold text-ink">{s.name}</p>
                          <p className="text-[10.5px] text-muted">
                            {s.args.length} args · {Object.keys(s.env).length} env
                          </p>
                        </div>
                      </div>
                    </TD>
                    <TD>
                      <Badge tone="violet">
                        <TIcon size={12} /> {s.transport.toUpperCase()}
                      </Badge>
                    </TD>
                    <TD>
                      <code className="block max-w-[320px] truncate font-mono text-[11.5px] text-ink/85" title={s.command ?? s.url ?? ""}>
                        {s.transport === "stdio"
                          ? `${s.command ?? ""} ${s.args.join(" ")}`.trim()
                          : s.url}
                      </code>
                    </TD>
                    <TD className="hidden md:table-cell">
                      <Badge tone={s.default_action === "block" ? "danger" : s.default_action === "allow" ? "success" : "brand"}>
                        {actionLabel(s.default_action)}
                      </Badge>
                    </TD>
                    <TD>
                      <Switch
                        checked={s.enabled}
                        disabled={togglingId === s.id}
                        onCheckedChange={(v) => toggle(s, v)}
                        aria-label={`Activar ${s.name}`}
                      />
                    </TD>
                    <TD>
                      <div className="flex justify-end gap-1">
                        <Button variant="ghost" size="iconSm" aria-label={`Editar ${s.name}`} onClick={() => openEdit(s)}>
                          <Pencil size={15} />
                        </Button>
                        <Button
                          variant="ghost"
                          size="iconSm"
                          aria-label={`Eliminar ${s.name}`}
                          className="text-danger hover:bg-danger/12"
                          onClick={() => setDeleteTarget(s)}
                        >
                          <Trash2 size={15} />
                        </Button>
                      </div>
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        )}
      </div>

      <Dialog
        open={dialogOpen}
        onClose={() => !saving && setDialogOpen(false)}
        size="lg"
        title={editing ? `Editar servidor · ${editing.name}` : "Nuevo servidor MCP"}
        description="Los servidores stdio se arrancan como procesos locales; los HTTP/SSE se contactan por red."
        footer={
          <>
            <Button variant="ghost" onClick={() => setDialogOpen(false)} disabled={saving}>
              Cancelar
            </Button>
            <Button type="submit" form="mcp-server-form" disabled={saving}>
              {saving ? <Spinner size={15} className="text-white" /> : <Save size={15} />}
              Guardar servidor
            </Button>
          </>
        }
      >
        <form id="mcp-server-form" onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="mcp-name">Nombre *</Label>
            <Input id="mcp-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="filesystem" />
          </div>
          <div>
            <Label htmlFor="mcp-transport">Transporte</Label>
            <Select
              id="mcp-transport"
              value={form.transport}
              onChange={(e) => setForm({ ...form, transport: e.target.value as ServerForm["transport"] })}
            >
              <option value="stdio">stdio (proceso local)</option>
              <option value="http">HTTP (streamable)</option>
              <option value="sse">SSE (eventos)</option>
            </Select>
          </div>

          {form.transport === "stdio" ? (
            <>
              <div>
                <Label htmlFor="mcp-command">Comando *</Label>
                <Input id="mcp-command" value={form.command} onChange={(e) => setForm({ ...form, command: e.target.value })} placeholder="npx" className="font-mono" />
              </div>
              <div>
                <Label htmlFor="mcp-args">Argumentos</Label>
                <Input
                  id="mcp-args"
                  value={form.args}
                  onChange={(e) => setForm({ ...form, args: e.target.value })}
                  placeholder="-y @modelcontextprotocol/server-filesystem ./docs"
                  className="font-mono text-[12px]"
                />
                <p className="mt-1 text-[11px] text-muted">Separa por espacios; usa comillas para argumentos con espacios. También acepta un array JSON.</p>
              </div>
            </>
          ) : (
            <div className="sm:col-span-2">
              <Label htmlFor="mcp-url">URL del servidor *</Label>
              <Input id="mcp-url" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="http://127.0.0.1:3001/mcp" className="font-mono text-[12.5px]" />
            </div>
          )}

          <div className="sm:col-span-2">
            <Label htmlFor="mcp-env">Variables de entorno</Label>
            <Textarea
              id="mcp-env"
              value={form.env}
              onChange={(e) => setForm({ ...form, env: e.target.value })}
              placeholder={"LOG_LEVEL=info\nAPI_TOKEN=…"}
              className="min-h-[72px] font-mono text-[12px]"
            />
            <p className="mt-1 text-[11px] text-muted">Una clave=valor por línea, o un objeto JSON.</p>
          </div>

          <div>
            <Label htmlFor="mcp-action">Acción por defecto</Label>
            <Select
              id="mcp-action"
              value={form.default_action}
              onChange={(e) => setForm({ ...form, default_action: e.target.value as PolicyAction })}
            >
              <option value="allow">Permitir</option>
              <option value="review">Revisar / aprobar</option>
              <option value="block">Bloquear</option>
            </Select>
          </div>
          <div className="flex items-center justify-between rounded-md border border-line/70 bg-bg/35 px-3 py-2.5">
            <p className="text-[13px] font-bold text-ink">Habilitado</p>
            <Switch checked={form.enabled} onCheckedChange={(v) => setForm({ ...form, enabled: v })} aria-label="Servidor habilitado" />
          </div>

          {error && (
            <p role="alert" className="rounded-md border border-danger/35 bg-danger/10 px-3 py-2 text-[12.5px] font-medium text-[#ffc2cd] sm:col-span-2">
              {error}
            </p>
          )}
        </form>
      </Dialog>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Eliminar servidor MCP"
        description={<>Se eliminará la configuración de <strong>{deleteTarget?.name}</strong>. Las herramientas dejarán de estar disponibles para los agentes.</>}
        confirmLabel="Eliminar"
        loading={busy}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
}

/* ============================ Reglas de herramientas ============================ */

function ToolRulesTab() {
  const { api } = useApi();
  const toast = useToast();
  const state = useAsync<PolicyConfig>(() => api.getPolicies(), [api]);
  const [rules, setRules] = useState<ToolRule[]>([]);
  const [defaultAction, setDefaultAction] = useState<PolicyAction>("review");
  const [enabled, setEnabled] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (state.data) {
      setRules(structuredClone(state.data.mcp.tool_rules));
      setDefaultAction(state.data.mcp.default_action);
      setEnabled(state.data.mcp.enabled);
    }
  }, [state.data]);

  const dirty =
    !!state.data &&
    (JSON.stringify(rules) !== JSON.stringify(state.data.mcp.tool_rules) ||
      defaultAction !== state.data.mcp.default_action ||
      enabled !== state.data.mcp.enabled);

  const update = (i: number, patch: Partial<ToolRule>) =>
    setRules((rs) => rs.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));

  const save = async () => {
    if (!state.data) return;
    setSaving(true);
    try {
      const next: PolicyConfig = {
        ...state.data,
        mcp: { ...state.data.mcp, enabled, default_action: defaultAction, tool_rules: rules },
      };
      const saved = await api.savePolicies(next);
      state.setData(saved);
      toast.success("Reglas de herramientas guardadas");
    } catch (err) {
      toast.error("No se pudieron guardar", err instanceof Error ? err.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  if (state.loading && !state.data) return <TableSkeleton rows={5} cols={3} />;
  if (state.error) return <ErrorState error={state.error} onRetry={state.reload} />;

  return (
    <div className="space-y-4">
      <div className="card-pad">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg border border-brand/25 bg-brand/12 text-brand">
              <Wrench size={17} />
            </span>
            <div>
              <h2 className="text-[15px] font-bold text-ink">Reglas de herramientas MCP</h2>
              <p className="max-w-2xl text-[12.5px] leading-5 text-muted">
                Decide qué llamadas a herramientas se permiten, cuáles requieren aprobación y cuáles
                se bloquean. Las reglas se evalúan en orden.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2 text-[12.5px] font-semibold text-ink">
              <Switch checked={enabled} onCheckedChange={setEnabled} aria-label="Inspección MCP activa" />
              Inspección MCP
            </label>
            <Select value={defaultAction} onChange={(e) => setDefaultAction(e.target.value as PolicyAction)} className="w-[150px]" aria-label="Acción por defecto">
              <option value="allow">Permitir por defecto</option>
              <option value="review">Revisar por defecto</option>
              <option value="block">Bloquear por defecto</option>
            </Select>
          </div>
        </div>

        <div className="mt-4 rounded-md border border-info/25 bg-info/[0.07] p-3 text-[12px] leading-5 text-[#bfe9fb]">
          <p className="mb-1 flex items-center gap-1.5 font-bold">
            <ShieldQuestion size={14} /> Coincidencia de nombres
          </p>
          <ul className="list-disc space-y-0.5 pl-5">
            <li>
              Coincidencia exacta: <code className="font-mono">filesystem.write_file</code>
            </li>
            <li>
              Prefijo de servidor: <code className="font-mono">shell.*</code> o{" "}
              <code className="font-mono">servidor.*</code> para todas sus herramientas.
            </li>
            <li>
              Comodín de herramienta: <code className="font-mono">*.read_*</code> para cualquier
              herramienta de lectura.
            </li>
          </ul>
        </div>
      </div>

      <div className="card-pad">
        <div className="space-y-2">
          {rules.length === 0 && (
            <p className="rounded-md border border-dashed border-line px-4 py-8 text-center text-[13px] text-muted">
              No hay reglas específicas: se aplica la acción por defecto.
            </p>
          )}
          {rules.map((rule, i) => (
            <div key={i} className="flex flex-col gap-2 rounded-lg border border-line/70 bg-bg/35 p-2.5 sm:flex-row sm:items-center">
              <span className="hidden w-6 text-center font-mono text-[11px] text-muted sm:block">{i + 1}</span>
              <Input
                value={rule.match}
                placeholder="servidor.herramienta o servidor.*"
                className="flex-1 font-mono text-[12.5px]"
                aria-label={`Patrón ${i + 1}`}
                onChange={(e) => update(i, { match: e.target.value })}
              />
              <div className="flex items-center gap-2">
                <Select value={rule.action} onChange={(e) => update(i, { action: e.target.value as PolicyAction })} className="w-[150px]" aria-label={`Acción ${i + 1}`}>
                  <option value="allow">Permitir</option>
                  <option value="review">Revisar</option>
                  <option value="block">Bloquear</option>
                </Select>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Eliminar regla"
                  className="text-danger hover:bg-danger/12"
                  onClick={() => setRules((rs) => rs.filter((_, idx) => idx !== i))}
                >
                  <Trash2 size={15} />
                </Button>
              </div>
            </div>
          ))}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <Button variant="outline" size="sm" onClick={() => setRules((rs) => [...rs, { match: "", action: "review" }])}>
              <Plus size={14} /> Añadir regla
            </Button>
            <Button size="sm" onClick={save} disabled={!dirty || saving}>
              {saving ? <Spinner size={14} className="text-white" /> : <Save size={14} />}
              Guardar reglas
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================ Aprobaciones ============================ */

function ApprovalCard({ a, onDecided }: { a: Approval; onDecided: () => void }) {
  const { api } = useApi();
  const toast = useToast();
  const [busy, setBusy] = useState<"approve" | "deny" | null>(null);

  const decide = async (decision: "approve" | "deny") => {
    setBusy(decision);
    try {
      await api.decideApproval(a.id, decision);
      toast.success(decision === "approve" ? "Aprobación concedida" : "Aprobación denegada", a.tool);
      onDecided();
    } catch (err) {
      toast.error("No se pudo registrar la decisión", err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(null);
    }
  };

  return (
    <article className="card-pad">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <code className="rounded bg-brand-violet/15 px-2 py-0.5 font-mono text-[13px] font-bold text-[#c4b0ff]">
              {a.tool}
            </code>
            {a.server && <Badge tone="violet">{a.server}</Badge>}
            <Badge tone="warning" dot>Pendiente</Badge>
          </div>
          <p className="mt-1.5 flex items-center gap-1.5 text-[11.5px] text-muted">
            <Clock size={12.5} /> {timeAgo(a.ts)} · {formatDateTime(a.ts)}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="success" size="sm" onClick={() => decide("approve")} disabled={busy !== null}>
            {busy === "approve" ? <Spinner size={14} className="text-[#04130d]" /> : <CheckCircle2 size={14} />}
            Aprobar
          </Button>
          <Button variant="dangerOutline" size="sm" onClick={() => decide("deny")} disabled={busy !== null}>
            {busy === "deny" ? <Spinner size={14} /> : <XCircle size={14} />}
            Denegar
          </Button>
        </div>
      </div>
      {a.reason && (
        <p className="mt-3 rounded-md border border-warn/25 bg-warn/[0.07] px-3 py-2 text-[12.5px] leading-5 text-[#ffd99a]">
          {a.reason}
        </p>
      )}
      {a.arguments && (
        <div className="mt-3">
          <p className="mb-1 text-[10.5px] font-bold uppercase tracking-[0.1em] text-muted">Argumentos</p>
          <pre className="code-block max-h-[220px]">{a.arguments}</pre>
        </div>
      )}
      {a.request_id && (
        <p className="mt-2 text-[11px] text-muted">
          request: <code className="font-mono">{a.request_id}</code>
        </p>
      )}
    </article>
  );
}

function ApprovalsTab() {
  const { api } = useApi();
  const [view, setView] = useState<"pending" | "history">("pending");
  const pending = useAsync(() => api.listApprovals({ status: "pending" }), [api]);
  const history = useAsync(() => api.listApprovals({ status: "decided" }), [api]);

  // El endpoint del contrato filtra por status; "decided" no es un estado real
  // (approved/denied). Si el backend no soporta el agregado, cargamos todas.
  const allHistory = useAsync(() => api.listApprovals({ status: "all" }), [api]);

  const pendingItems = pending.data?.items ?? [];
  const historyItems = (history.data?.items?.length
    ? history.data.items
    : (allHistory.data?.items ?? []).filter((a) => a.status !== "pending")
  ).sort((a, b) => +new Date(b.ts) - +new Date(a.ts));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          ariaLabel="Vista de aprobaciones"
          value={view}
          onChange={setView}
          options={[
            { value: "pending", label: `Pendientes (${pendingItems.length})` },
            { value: "history", label: "Historial" },
          ]}
        />
        <Button variant="outline" size="sm" onClick={() => (view === "pending" ? pending.reload() : history.reload())}>
          Actualizar
        </Button>
      </div>

      {view === "pending" ? (
        pending.loading && pendingItems.length === 0 ? (
          <div className="space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="skeleton h-40 rounded-lg" />
            ))}
          </div>
        ) : pending.error ? (
          <ErrorState error={pending.error} onRetry={pending.reload} />
        ) : pendingItems.length === 0 ? (
          <div className="card">
            <EmptyState
              icon={<CheckCircle2 size={22} />}
              title="No hay aprobaciones pendientes"
              description="Cuando un agente ejecute una herramienta que requiere revisión, la solicitud aparecerá aquí."
            />
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            {pendingItems.map((a) => (
              <ApprovalCard key={a.id} a={a} onDecided={pending.reload} />
            ))}
          </div>
        )
      ) : history.loading && historyItems.length === 0 ? (
        <TableSkeleton rows={5} cols={5} />
      ) : historyItems.length === 0 ? (
        <div className="card">
          <EmptyState icon={<History size={22} />} title="Todavía no hay decisiones" description="Las aprobaciones y denegaciones quedarán registradas aquí." />
        </div>
      ) : (
        <div className="card overflow-hidden">
          <Table>
            <THead>
              <TR>
                <TH className="min-w-[170px]">Herramienta</TH>
                <TH className="hidden min-w-[130px] md:table-cell">Servidor</TH>
                <TH className="min-w-[140px]">Fecha</TH>
                <TH className="min-w-[120px]">Decisión</TH>
                <TH className="hidden min-w-[120px] sm:table-cell">Decidido por</TH>
              </TR>
            </THead>
            <TBody>
              {historyItems.map((a) => (
                <TR key={a.id}>
                  <TD>
                    <code className="font-mono text-[12.5px] font-bold text-ink">{a.tool}</code>
                    {a.reason && <p className="max-w-[320px] truncate text-[11px] text-muted">{a.reason}</p>}
                  </TD>
                  <TD className="hidden md:table-cell">
                    <span className="font-mono text-[12px] text-muted">{a.server ?? "—"}</span>
                  </TD>
                  <TD>
                    <span className="text-[12px] text-ink/85" title={formatDateTime(a.ts)}>
                      {timeAgo(a.decided_at ?? a.ts)}
                    </span>
                  </TD>
                  <TD>
                    {a.status === "approved" ? (
                      <Badge tone="success"><CheckCircle2 size={12} /> Aprobada</Badge>
                    ) : (
                      <Badge tone="danger"><XCircle size={12} /> Denegada</Badge>
                    )}
                  </TD>
                  <TD className="hidden sm:table-cell">
                    <span className="text-[12px] text-muted">{a.decided_by ?? "—"}</span>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </div>
      )}
    </div>
  );
}

/* ============================ Página ============================ */

export default function AgentsPage() {
  return (
    <div>
      <PageHeader
        title="Agentes y MCP"
        description="Gobierna las herramientas que tus agentes pueden invocar: servidores MCP, reglas de coincidencia y aprobaciones manuales."
      />
      <Tabs defaultValue="servers">
        <TabsList className="mb-4">
          <TabsTrigger value="servers">
            <Blocks size={15} /> Servidores MCP
          </TabsTrigger>
          <TabsTrigger value="rules">
            <Wrench size={15} /> Reglas de herramientas
          </TabsTrigger>
          <TabsTrigger value="approvals">
            <Bot size={15} /> Aprobaciones
          </TabsTrigger>
        </TabsList>
        <TabsContent value="servers">
          <McpServersTab />
        </TabsContent>
        <TabsContent value="rules">
          <ToolRulesTab />
        </TabsContent>
        <TabsContent value="approvals">
          <ApprovalsTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
