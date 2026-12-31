import { useState, type FormEvent } from "react";
import {
  KeyRound,
  Plus,
  Ban,
  Trash2,
  Copy,
  Check,
  TriangleAlert,
  Clock,
  Wallet,
  Gauge,
} from "lucide-react";
import { useApi } from "@/lib/client";
import { useAsync } from "@/lib/hooks";
import type { ApiKey, ApiKeyCreated } from "@/lib/types";
import {
  formatDateTime,
  timeAgo,
  formatUsd,
  localInputToIso,
  isoToLocalInput,
  cn,
} from "@/lib/utils";
import {
  PageHeader,
  Button,
  Input,
  Label,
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
  useToast,
  CopyButton,
} from "@/components/ui";

interface KeyFormState {
  name: string;
  app: string;
  budget: string;
  rpm: string;
  models: string;
  expires: string;
}

const EMPTY_FORM: KeyFormState = {
  name: "",
  app: "",
  budget: "",
  rpm: "",
  models: "",
  expires: "",
};

function KeyStatus({ k }: { k: ApiKey }) {
  const expired = k.expires_at && new Date(k.expires_at).getTime() < Date.now();
  if (k.revoked_at || !k.enabled)
    return <Badge tone="danger" dot>Revocada</Badge>;
  if (expired) return <Badge tone="warning" dot>Caducada</Badge>;
  return <Badge tone="success" dot>Activa</Badge>;
}

export default function KeysPage() {
  const { api } = useApi();
  const toast = useToast();
  const keysState = useAsync(() => api.listKeys(), [api]);

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState<KeyFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [created, setCreated] = useState<ApiKeyCreated | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<ApiKey | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ApiKey | null>(null);
  const [busy, setBusy] = useState(false);

  const keys = keysState.data?.items ?? [];

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setFormError(null);
    setCreateOpen(true);
  };

  const submitCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setFormError("Ponle un nombre a la clave, por ejemplo «App de soporte».");
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const createdKey = await api.createKey({
        name: form.name.trim(),
        app: form.app.trim() || null,
        budget_monthly_usd: form.budget === "" ? null : Number(form.budget),
        rate_limit_per_min: form.rpm === "" ? null : Number(form.rpm),
        allowed_models: form.models
          ? form.models.split(",").map((m) => m.trim()).filter(Boolean)
          : null,
        expires_at: form.expires ? localInputToIso(form.expires) : null,
      });
      setCreateOpen(false);
      setCreated(createdKey);
      await keysState.reload();
      toast.success("Clave creada", "Guarda el secreto: no volverá a mostrarse.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "No se pudo crear la clave.";
      setFormError(msg);
      toast.error("Error al crear la clave", msg);
    } finally {
      setSubmitting(false);
    }
  };

  const confirmRevoke = async () => {
    if (!revokeTarget) return;
    setBusy(true);
    try {
      await api.revokeKey(revokeTarget.id);
      toast.success("Clave revocada", `«${revokeTarget.name}» ya no puede autenticarse.`);
      setRevokeTarget(null);
      await keysState.reload();
    } catch (err) {
      toast.error("No se pudo revocar", err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await api.deleteKey(deleteTarget.id);
      toast.success("Clave eliminada", `Se eliminó «${deleteTarget.name}» de forma permanente.`);
      setDeleteTarget(null);
      await keysState.reload();
    } catch (err) {
      toast.error("No se pudo eliminar", err instanceof Error ? err.message : undefined);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Claves virtuales"
        description="Credenciales con prefijo aipx_… para tus aplicaciones. Cada clave tiene presupuesto, límite de tasa y modelos permitidos."
        actions={
          <Button onClick={openCreate}>
            <Plus size={16} /> Nueva clave
          </Button>
        }
      />

      <div className="card overflow-hidden">
        {keysState.error ? (
          <div className="p-4">
            <ErrorState error={keysState.error} onRetry={keysState.reload} />
          </div>
        ) : keysState.loading && keys.length === 0 ? (
          <TableSkeleton rows={6} cols={8} />
        ) : keys.length === 0 ? (
          <EmptyState
            icon={<KeyRound size={22} />}
            title="No hay claves virtuales"
            description="Crea la primera clave para que tus aplicaciones se autentiquen en el proxy."
            action={
              <Button size="sm" onClick={openCreate}>
                <Plus size={15} /> Crear clave
              </Button>
            }
          />
        ) : (
          <Table>
            <THead>
              <TR>
                <TH className="min-w-[180px]">Nombre / app</TH>
                <TH className="min-w-[170px]">Prefijo</TH>
                <TH className="hidden min-w-[120px] md:table-cell">Presupuesto</TH>
                <TH className="hidden min-w-[90px] lg:table-cell">RPM</TH>
                <TH className="hidden min-w-[150px] sm:table-cell">Último uso</TH>
                <TH className="min-w-[100px]">Estado</TH>
                <TH className="min-w-[110px] text-right">Acciones</TH>
              </TR>
            </THead>
            <TBody>
              {keys.map((k) => (
                <TR key={k.id}>
                  <TD>
                    <div className="flex flex-col">
                      <span className="text-[13.5px] font-bold text-ink">{k.name}</span>
                      <span className="text-[11.5px] text-muted">{k.app ?? "sin aplicación"}</span>
                      {k.allowed_models && k.allowed_models.length > 0 && (
                        <span className="mt-1 flex max-w-[240px] flex-wrap gap-1">
                          {k.allowed_models.slice(0, 3).map((m) => (
                            <code key={m} className="rounded bg-surface2 px-1.5 py-px font-mono text-[10px] text-muted">
                              {m}
                            </code>
                          ))}
                          {k.allowed_models.length > 3 && (
                            <span className="text-[10px] text-muted">+{k.allowed_models.length - 3}</span>
                          )}
                        </span>
                      )}
                    </div>
                  </TD>
                  <TD>
                    <code className="rounded border border-line bg-bg/60 px-2 py-1 font-mono text-[11.5px] text-brand-cyan">
                      {k.key_prefix}••••
                    </code>
                    {k.expires_at && (
                      <p className="mt-1 flex items-center gap-1 text-[10.5px] text-muted">
                        <Clock size={11} /> expira {formatDateTime(k.expires_at)}
                      </p>
                    )}
                  </TD>
                  <TD className="hidden md:table-cell">
                    {k.budget_monthly_usd != null ? (
                      <span className="inline-flex items-center gap-1.5 font-mono text-[12.5px] font-semibold text-ink">
                        <Wallet size={13} className="text-warn" />
                        {formatUsd(k.budget_monthly_usd)}
                        <span className="font-sans text-[10.5px] font-medium text-muted">/mes</span>
                      </span>
                    ) : (
                      <span className="text-[12px] text-muted">Sin límite</span>
                    )}
                  </TD>
                  <TD className="hidden lg:table-cell">
                    <span className="inline-flex items-center gap-1.5 font-mono text-[12.5px] text-ink/85">
                      <Gauge size={13} className="text-info" />
                      {k.rate_limit_per_min ?? "—"}
                    </span>
                  </TD>
                  <TD className="hidden sm:table-cell">
                    <span className="text-[12.5px] text-ink/85" title={formatDateTime(k.last_used_at)}>
                      {k.last_used_at ? timeAgo(k.last_used_at) : "Nunca"}
                    </span>
                  </TD>
                  <TD>
                    <KeyStatus k={k} />
                  </TD>
                  <TD>
                    <div className="flex justify-end gap-1">
                      {k.enabled && !k.revoked_at && (
                        <Button
                          variant="ghost"
                          size="iconSm"
                          aria-label={`Revocar ${k.name}`}
                          title="Revocar clave"
                          className="text-warn hover:bg-warn/12"
                          onClick={() => setRevokeTarget(k)}
                        >
                          <Ban size={15} />
                        </Button>
                      )}
                      <Button
                        variant="ghost"
                        size="iconSm"
                        aria-label={`Eliminar ${k.name}`}
                        title="Eliminar clave"
                        className="text-danger hover:bg-danger/12"
                        onClick={() => setDeleteTarget(k)}
                      >
                        <Trash2 size={15} />
                      </Button>
                    </div>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </div>

      {/* Crear clave */}
      <Dialog
        open={createOpen}
        onClose={() => !submitting && setCreateOpen(false)}
        title="Nueva clave virtual"
        description="La clave se genera en el servidor y el secreto completo solo se muestra una vez."
        footer={
          <>
            <Button variant="ghost" onClick={() => setCreateOpen(false)} disabled={submitting}>
              Cancelar
            </Button>
            <Button type="submit" form="key-create-form" disabled={submitting}>
              {submitting ? "Generando…" : "Crear clave"}
            </Button>
          </>
        }
      >
        <form id="key-create-form" onSubmit={submitCreate} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Label htmlFor="key-name">Nombre *</Label>
            <Input
              id="key-name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Ej. Aplicación de soporte"
              autoFocus
            />
          </div>
          <div>
            <Label htmlFor="key-app">Aplicación</Label>
            <Input
              id="key-app"
              value={form.app}
              onChange={(e) => setForm({ ...form, app: e.target.value })}
              placeholder="web-dashboard"
            />
          </div>
          <div>
            <Label htmlFor="key-expires">Caducidad (opcional)</Label>
            <Input
              id="key-expires"
              type="datetime-local"
              value={form.expires}
              onChange={(e) => setForm({ ...form, expires: e.target.value })}
            />
          </div>
          <div>
            <Label htmlFor="key-budget">Presupuesto mensual USD</Label>
            <Input
              id="key-budget"
              type="number"
              min={0}
              step="0.5"
              value={form.budget}
              onChange={(e) => setForm({ ...form, budget: e.target.value })}
              placeholder="25"
            />
          </div>
          <div>
            <Label htmlFor="key-rpm">Límite RPM</Label>
            <Input
              id="key-rpm"
              type="number"
              min={1}
              value={form.rpm}
              onChange={(e) => setForm({ ...form, rpm: e.target.value })}
              placeholder="120"
            />
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="key-models">Modelos permitidos (separados por comas)</Label>
            <Input
              id="key-models"
              value={form.models}
              onChange={(e) => setForm({ ...form, models: e.target.value })}
              placeholder="gpt-4o-mini, gpt-4o, llama3.2"
              className="font-mono text-[12.5px]"
            />
            <p className="mt-1 text-[11.5px] text-muted">Déjalo vacío para permitir todos los modelos de los proveedores activos.</p>
          </div>
          {formError && (
            <p role="alert" className="sm:col-span-2 rounded-md border border-danger/35 bg-danger/10 px-3 py-2 text-[12.5px] font-medium text-[#ffc2cd]">
              {formError}
            </p>
          )}
        </form>
      </Dialog>

      {/* Clave creada: secreto único */}
      <Dialog
        open={!!created}
        onClose={() => setCreated(null)}
        title="Clave creada"
        description="Copia y guarda el secreto ahora. Por seguridad no podrás volver a verlo."
        footer={
          <Button className="w-full sm:w-auto" onClick={() => setCreated(null)}>
            <Check size={16} /> Entendido, ya la guardé
          </Button>
        }
      >
        {created && (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-lg border border-warn/40 bg-warn/10 p-3.5">
              <TriangleAlert size={20} className="mt-0.5 shrink-0 text-warn" />
              <p className="text-[13px] leading-5 text-[#ffe0ad]">
                Este es el <strong>único momento</strong> en el que se muestra el secreto completo.
                AIProxy almacena solo un hash y el prefijo de identificación.
              </p>
            </div>
            <div>
              <Label>Secreto de {created.name}</Label>
              <div className="flex items-stretch gap-2">
                <code className="flex-1 select-all overflow-x-auto rounded-md border border-brand/40 bg-[#070B16] px-3 py-2.5 font-mono text-[12.5px] leading-5 text-[#8fe9f7]">
                  {created.secret}
                </code>
                <CopyButton value={created.secret} label="Copiar" className="shrink-0" />
              </div>
            </div>
            <dl className="grid grid-cols-2 gap-2 text-[12.5px]">
              <div className="rounded-md border border-line bg-bg/40 px-3 py-2">
                <dt className="text-[10.5px] font-bold uppercase tracking-wider text-muted">Prefijo</dt>
                <dd className="font-mono text-ink">{created.key_prefix}</dd>
              </div>
              <div className="rounded-md border border-line bg-bg/40 px-3 py-2">
                <dt className="text-[10.5px] font-bold uppercase tracking-wider text-muted">ID</dt>
                <dd className="truncate font-mono text-ink">{created.id}</dd>
              </div>
            </dl>
          </div>
        )}
      </Dialog>

      <ConfirmDialog
        open={!!revokeTarget}
        title="Revocar clave virtual"
        description={
          <>
            La clave <strong>{revokeTarget?.name}</strong> ({revokeTarget?.key_prefix}••••) dejará
            de funcionar de inmediato. Las aplicaciones que la usen recibirán 401.
          </>
        }
        confirmLabel="Revocar clave"
        loading={busy}
        onClose={() => setRevokeTarget(null)}
        onConfirm={confirmRevoke}
      />
      <ConfirmDialog
        open={!!deleteTarget}
        title="Eliminar clave"
        description={
          <>
            ¿Eliminar definitivamente <strong>{deleteTarget?.name}</strong>? El historial de
            tráfico se conserva, pero la clave desaparecerá de la lista.
          </>
        }
        confirmLabel="Eliminar"
        loading={busy}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
