import { useEffect, useState, type FormEvent } from "react";
import {
  ServerCog,
  Plus,
  Pencil,
  Trash2,
  Zap,
  KeyRound,
  Link2,
  Cpu,
  CircleCheck,
  CircleX,
  LoaderCircle,
  Power,
} from "lucide-react";
import { useApi } from "@/lib/client";
import { useAsync } from "@/lib/hooks";
import type { Provider, ProviderUpsert, TestProviderResult } from "@/lib/types";
import { cn, formatDateTime } from "@/lib/utils";
import { KIND_STYLE } from "@/lib/visual";
import {
  PageHeader,
  Button,
  Input,
  Label,
  Badge,
  Select,
  Switch,
  Dialog,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  useToast,
} from "@/components/ui";

interface ProviderForm {
  name: string;
  kind: string;
  base_url: string;
  api_key: string;
  models: string;
  enabled: boolean;
}

const EMPTY: ProviderForm = {
  name: "",
  kind: "openai",
  base_url: "https://api.openai.com/v1",
  api_key: "",
  models: "",
  enabled: true,
};

const KIND_PRESET: Record<string, { base: string; models: string }> = {
  openai: { base: "https://api.openai.com/v1", models: "gpt-4o-mini, gpt-4o" },
  ollama: { base: "http://127.0.0.1:11434/v1", models: "llama3.2, qwen2.5" },
  anthropic: { base: "https://api.anthropic.com/v1", models: "claude-3-5-sonnet-latest" },
  generic: { base: "https://tu-servidor/v1", models: "modelo-1" },
};

export default function ProvidersPage() {
  const { api } = useApi();
  const toast = useToast();
  const listState = useAsync(() => api.listProviders(), [api]);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Provider | null>(null);
  const [form, setForm] = useState<ProviderForm>(EMPTY);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Provider | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<Record<string, TestProviderResult>>({});
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const providers = listState.data?.items ?? [];

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY);
    setFormError(null);
    setDialogOpen(true);
  };

  const openEdit = (p: Provider) => {
    setEditing(p);
    setForm({
      name: p.name,
      kind: p.kind,
      base_url: p.base_url,
      api_key: "",
      models: p.models.join(", "),
      enabled: p.enabled,
    });
    setFormError(null);
    setDialogOpen(true);
  };

  const changeKind = (kind: string) => {
    const preset = KIND_PRESET[kind];
    setForm((f) => ({
      ...f,
      kind,
      // Solo sugiere valores si los campos están vacíos o coinciden con otro preset.
      base_url: !f.base_url || Object.values(KIND_PRESET).some((k) => k.base === f.base_url) ? preset.base : f.base_url,
      models: !f.models || Object.values(KIND_PRESET).some((k) => k.models === f.models) ? preset.models : f.models,
    }));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return setFormError("El nombre del proveedor es obligatorio.");
    if (!form.base_url.trim()) return setFormError("La URL base es obligatoria.");
    setSaving(true);
    setFormError(null);
    const body: ProviderUpsert = {
      name: form.name.trim(),
      kind: form.kind,
      base_url: form.base_url.trim(),
      enabled: form.enabled,
      models: form.models.split(",").map((m) => m.trim()).filter(Boolean),
      // En edición, cadena vacía significa «sin cambios»: se envía null/ausente.
      api_key: form.api_key ? form.api_key : null,
    };
    try {
      await api.upsertProvider(editing?.id ?? null, body);
      toast.success(editing ? "Proveedor actualizado" : "Proveedor creado", form.name);
      setDialogOpen(false);
      await listState.reload();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "No se pudo guardar el proveedor.";
      setFormError(msg);
      toast.error("Error al guardar", msg);
    } finally {
      setSaving(false);
    }
  };

  const toggleEnabled = async (p: Provider, enabled: boolean) => {
    setTogglingId(p.id);
    try {
      await api.upsertProvider(p.id, {
        name: p.name,
        kind: p.kind,
        base_url: p.base_url,
        models: p.models,
        enabled,
        api_key: null,
      });
      toast.success(enabled ? "Proveedor activado" : "Proveedor desactivado", p.name);
      await listState.reload();
    } catch (err) {
      toast.error("No se pudo cambiar el estado", err instanceof Error ? err.message : undefined);
    } finally {
      setTogglingId(null);
    }
  };

  const runTest = async (p: Provider) => {
    setTestingId(p.id);
    try {
      const result = await api.testProvider(p.id);
      setTestResults((m) => ({ ...m, [p.id]: result }));
      if (result.ok) toast.success(`Conexión correcta · ${result.latency_ms ?? "?"} ms`, result.message);
      else toast.error("La prueba falló", result.message);
    } catch (err) {
      const result: TestProviderResult = {
        ok: false,
        latency_ms: null,
        message: err instanceof Error ? err.message : "Error de prueba.",
      };
      setTestResults((m) => ({ ...m, [p.id]: result }));
    } finally {
      setTestingId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.deleteProvider(deleteTarget.id);
      toast.success("Proveedor eliminado", deleteTarget.name);
      setDeleteTarget(null);
      await listState.reload();
    } catch (err) {
      toast.error("No se pudo eliminar", err instanceof Error ? err.message : undefined);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Proveedores"
        description="Conecta modelos en la nube u Ollama local. AIProxy enruta cada modelo al proveedor correspondiente y añade las cabeceras de trazabilidad."
        actions={
          <Button onClick={openCreate}>
            <Plus size={16} /> Nuevo proveedor
          </Button>
        }
      />

      {listState.error ? (
        <ErrorState error={listState.error} onRetry={listState.reload} />
      ) : listState.loading && providers.length === 0 ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="skeleton h-[240px] rounded-lg" />
          ))}
        </div>
      ) : providers.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<ServerCog size={22} />}
            title="No hay proveedores configurados"
            description="Añade OpenAI, Ollama o un endpoint compatible con OpenAI para empezar a enrutar."
            action={
              <Button size="sm" onClick={openCreate}>
                <Plus size={15} /> Añadir proveedor
              </Button>
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {providers.map((p) => {
            const kind = KIND_STYLE[p.kind] ?? KIND_STYLE.generic;
            const test = testResults[p.id];
            return (
              <article
                key={p.id}
                className={cn(
                  "card flex flex-col p-5 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-pop",
                  !p.enabled && "opacity-75",
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={cn(
                        "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border",
                        p.enabled
                          ? "border-brand/30 bg-brand/12 text-brand"
                          : "border-line bg-surface2 text-muted",
                      )}
                    >
                      <ServerCog size={19} />
                    </span>
                    <div className="min-w-0">
                      <h2 className="truncate text-[15.5px] font-bold text-ink">{p.name}</h2>
                      <Badge tone={kind.tone} className="mt-0.5">
                        {kind.label}
                      </Badge>
                    </div>
                  </div>
                  <Switch
                    checked={p.enabled}
                    disabled={togglingId === p.id}
                    onCheckedChange={(v) => toggleEnabled(p, v)}
                    aria-label={`Activar proveedor ${p.name}`}
                  />
                </div>

                <div className="mt-4 space-y-2.5 text-[12.5px]">
                  <p className="flex items-center gap-2 text-muted">
                    <Link2 size={13.5} className="shrink-0" />
                    <span className="truncate font-mono text-[11.5px]" title={p.base_url}>
                      {p.base_url}
                    </span>
                  </p>
                  <p className="flex items-center gap-2 text-muted">
                    <KeyRound size={13.5} className="shrink-0" />
                    {p.has_api_key ? (
                      <span className="font-mono text-[11.5px] text-ink/85">
                        clave configurada · {p.api_key_hint ?? "••••"}
                      </span>
                    ) : (
                      <span className="text-[11.5px]">Sin clave (habitual en Ollama local)</span>
                    )}
                  </p>
                  <div className="flex items-start gap-2">
                    <Cpu size={13.5} className="mt-0.5 shrink-0 text-muted" />
                    <div className="flex flex-wrap gap-1">
                      {p.models.length === 0 && <span className="text-[11.5px] text-muted">Sin modelos declarados</span>}
                      {p.models.map((m) => (
                        <code key={m} className="rounded border border-line bg-bg/55 px-1.5 py-0.5 font-mono text-[10.5px] text-ink/85">
                          {m}
                        </code>
                      ))}
                    </div>
                  </div>
                </div>

                {test && (
                  <div
                    className={cn(
                      "mt-3 flex items-start gap-2 rounded-md border px-2.5 py-2 text-[11.5px] leading-4",
                      test.ok
                        ? "border-ok/30 bg-ok/10 text-[#8ff0cf]"
                        : "border-danger/35 bg-danger/10 text-[#ffb4c0]",
                    )}
                  >
                    {test.ok ? <CircleCheck size={14} className="mt-px shrink-0" /> : <CircleX size={14} className="mt-px shrink-0" />}
                    <span>
                      {test.message}
                      {test.latency_ms != null && <span className="ml-1 font-mono">({test.latency_ms} ms)</span>}
                    </span>
                  </div>
                )}

                <div className="mt-4 flex items-center gap-2 border-t border-line/70 pt-3.5">
                  <Button variant="outline" size="sm" onClick={() => runTest(p)} disabled={testingId === p.id}>
                    {testingId === p.id ? <LoaderCircle size={14} className="animate-spin" /> : <Zap size={14} />}
                    Probar
                  </Button>
                  <div className="ml-auto flex gap-1">
                    <Button variant="ghost" size="iconSm" aria-label={`Editar ${p.name}`} onClick={() => openEdit(p)}>
                      <Pencil size={15} />
                    </Button>
                    <Button
                      variant="ghost"
                      size="iconSm"
                      aria-label={`Eliminar ${p.name}`}
                      className="text-danger hover:bg-danger/12"
                      onClick={() => setDeleteTarget(p)}
                    >
                      <Trash2 size={15} />
                    </Button>
                  </div>
                </div>
                <p className="mt-2 text-right text-[10.5px] text-muted/70">
                  actualizado {formatDateTime(p.updated_at)}
                </p>
              </article>
            );
          })}
        </div>
      )}

      {/* Alta / edición */}
      <Dialog
        open={dialogOpen}
        onClose={() => !saving && setDialogOpen(false)}
        size="lg"
        title={editing ? `Editar proveedor · ${editing.name}` : "Nuevo proveedor"}
        description="La clave se guarda cifrada en la base de datos local. Al editar, déjala en blanco para conservar la actual."
        footer={
          <>
            <Button variant="ghost" onClick={() => setDialogOpen(false)} disabled={saving}>
              Cancelar
            </Button>
            <Button type="submit" form="provider-form" disabled={saving}>
              {saving ? <LoaderCircle size={15} className="animate-spin" /> : <Power size={15} />}
              {editing ? "Guardar cambios" : "Crear proveedor"}
            </Button>
          </>
        }
      >
        <form id="provider-form" onSubmit={submit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="prov-name">Nombre *</Label>
            <Input
              id="prov-name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="openai"
            />
          </div>
          <div>
            <Label htmlFor="prov-kind">Tipo</Label>
            <Select id="prov-kind" value={form.kind} onChange={(e) => changeKind(e.target.value)}>
              <option value="openai">OpenAI</option>
              <option value="ollama">Ollama</option>
              <option value="anthropic">Anthropic</option>
              <option value="generic">Genérico compatible</option>
            </Select>
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="prov-url">URL base *</Label>
            <Input
              id="prov-url"
              value={form.base_url}
              onChange={(e) => setForm({ ...form, base_url: e.target.value })}
              placeholder="https://api.openai.com/v1"
              className="font-mono text-[12.5px]"
            />
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="prov-key">Clave API</Label>
            <Input
              id="prov-key"
              type="password"
              value={form.api_key}
              onChange={(e) => setForm({ ...form, api_key: e.target.value })}
              placeholder={editing ? "sin cambios (déjalo vacío)" : "sk-…"}
              className="font-mono text-[12.5px]"
              autoComplete="new-password"
            />
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="prov-models">Modelos (separados por comas)</Label>
            <Input
              id="prov-models"
              value={form.models}
              onChange={(e) => setForm({ ...form, models: e.target.value })}
              placeholder="gpt-4o-mini, gpt-4o"
              className="font-mono text-[12.5px]"
            />
          </div>
          <div className="flex items-center justify-between rounded-md border border-line/70 bg-bg/35 px-3 py-2.5 sm:col-span-2">
            <div>
              <p className="text-[13px] font-bold text-ink">Proveedor habilitado</p>
              <p className="text-[11.5px] text-muted">Si lo desactivas, no recibirá tráfico nuevo.</p>
            </div>
            <Switch checked={form.enabled} onCheckedChange={(v) => setForm({ ...form, enabled: v })} aria-label="Habilitar proveedor" />
          </div>
          {formError && (
            <p role="alert" className="rounded-md border border-danger/35 bg-danger/10 px-3 py-2 text-[12.5px] font-medium text-[#ffc2cd] sm:col-span-2">
              {formError}
            </p>
          )}
        </form>
      </Dialog>

      <ConfirmDialog
        open={!!deleteTarget}
        title="Eliminar proveedor"
        description={
          <>
            Se eliminará <strong>{deleteTarget?.name}</strong> y su configuración de conexión. Las
            claves cifradas asociadas dejarán de estar disponibles.
          </>
        }
        confirmLabel="Eliminar proveedor"
        loading={deleting}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
