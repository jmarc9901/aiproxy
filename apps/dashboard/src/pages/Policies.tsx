import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  ShieldCheck,
  Save,
  RotateCcw,
  Plus,
  Pencil,
  Trash2,
  Regex,
  Info,
  TriangleAlert,
  ScanSearch,
  KeyRound,
  Fingerprint,
  Bug,
  Gauge,
  Wallet,
  Blocks,
} from "lucide-react";
import { useApi } from "@/lib/client";
import { useAsync } from "@/lib/hooks";
import type { CustomRule, PolicyAction, PolicyConfig, Severity, ToolRule } from "@/lib/types";
import { actionLabel, cn } from "@/lib/utils";
import {
  PageHeader,
  Button,
  Input,
  Label,
  Switch,
  Select,
  Textarea,
  Slider,
  Dialog,
  ConfirmDialog,
  useToast,
  Spinner,
  ErrorState,
  SegmentedControl,
  Badge,
} from "@/components/ui";

/* ---------------- Helpers de UI locales ---------------- */

function Section({
  icon: Icon,
  title,
  description,
  children,
  actions,
  className,
}: {
  icon: typeof ShieldCheck;
  title: string;
  description?: string;
  children: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("card-pad", className)}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-brand/25 bg-brand/12 text-brand">
            <Icon size={17} />
          </span>
          <div>
            <h2 className="text-[15px] font-bold text-ink">{title}</h2>
            {description && <p className="mt-0.5 max-w-xl text-[12.5px] leading-5 text-muted">{description}</p>}
          </div>
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

function ActionSelect({
  value,
  onChange,
  options,
  ariaLabel,
}: {
  value: PolicyAction | string;
  onChange: (v: PolicyAction) => void;
  options: PolicyAction[];
  ariaLabel?: string;
}) {
  return (
    <Select
      aria-label={ariaLabel ?? "Acción"}
      value={value}
      onChange={(e) => onChange(e.target.value as PolicyAction)}
      className="w-[150px]"
    >
      {options.map((o) => (
        <option key={o} value={o}>
          {actionLabel(o)}
        </option>
      ))}
    </Select>
  );
}

function ToggleRow({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-md border border-line/70 bg-bg/35 px-3 py-2.5">
      <div className="min-w-0">
        <p className="text-[13px] font-bold text-ink">{label}</p>
        {hint && <p className="text-[11.5px] leading-4 text-muted">{hint}</p>}
      </div>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={label} />
    </div>
  );
}

const ENTITIES: { id: string; label: string; hint: string }[] = [
  { id: "email", label: "Correo electrónico", hint: "user@dominio.com" },
  { id: "phone", label: "Teléfono", hint: "+34 600 000 000" },
  { id: "credit_card", label: "Tarjeta de crédito", hint: "16 dígitos" },
  { id: "iban", label: "IBAN", hint: "ES00 0000…" },
  { id: "dni", label: "DNI / NIE", hint: "12345678Z" },
  { id: "ip", label: "Dirección IP", hint: "IPv4 pública" },
];

const ACTIONS_SECRETS: PolicyAction[] = ["redact", "block", "allow"];
const ACTIONS_PII: PolicyAction[] = ["redact", "block", "warn", "allow"];
const ACTIONS_INJECTION: PolicyAction[] = ["block", "redact", "warn"];
const ACTIONS_MCP: PolicyAction[] = ["allow", "review", "block"];

/* ---------------- Diálogo de regla personalizada ---------------- */

type RuleDraft = CustomRule;
const emptyRule = (): RuleDraft => ({
  id: "",
  description: "",
  pattern: "",
  action: "block",
  scope: "request",
  severity: "high",
  enabled: true,
});

function RuleDialog({
  open,
  onClose,
  onSave,
  initial,
  existingIds,
}: {
  open: boolean;
  onClose: () => void;
  onSave: (rule: CustomRule) => void;
  initial: CustomRule | null;
  existingIds: string[];
}) {
  const [draft, setDraft] = useState<RuleDraft>(initial ?? emptyRule());
  const [regexError, setRegexError] = useState<string | null>(null);
  const [idError, setIdError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setDraft(initial ? structuredClone(initial) : emptyRule());
      setRegexError(null);
      setIdError(null);
    }
  }, [open, initial]);

  const validateRegex = (pattern: string): string | null => {
    if (!pattern.trim()) return "La expresión regular es obligatoria.";
    try {
      // El backend usa la sintaxis regex de Rust; los modificadores en línea (?i)
      // no son válidos en JS, así que se retiran solo para la validación previa.
      const jsPattern = pattern.replace(/\(\?[a-zA-Z-]+\)/g, "");
      // eslint-disable-next-line no-new
      new RegExp(jsPattern);
      return null;
    } catch (e) {
      return `Expresión no válida: ${(e as Error).message}`;
    }
  };

  const submit = () => {
    const rErr = validateRegex(draft.pattern);
    setRegexError(rErr);
    const id = draft.id.trim();
    if (!id) {
      setIdError("El identificador es obligatorio.");
      return;
    }
    if (!/^[a-z0-9][a-z0-9-_]*$/i.test(id)) {
      setIdError("Usa solo letras, números, guiones y guiones bajos (sin espacios).");
      return;
    }
    if (!initial && existingIds.includes(id)) {
      setIdError("Ya existe una regla con ese identificador.");
      return;
    }
    if (rErr) return;
    onSave({
      ...draft,
      id,
      description: draft.description?.trim() || undefined,
      pattern: draft.pattern.trim(),
    });
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title={initial ? "Editar regla personalizada" : "Nueva regla personalizada"}
      description="Las reglas se evalúan con expresiones regulares sobre el contenido de request y response."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={submit}>
            <Save size={15} /> Guardar regla
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <Label htmlFor="rule-id">Identificador *</Label>
          <Input
            id="rule-id"
            value={draft.id}
            invalid={!!idError}
            placeholder="mi-regla-interna"
            className="font-mono"
            onChange={(e) => {
              setDraft({ ...draft, id: e.target.value });
              setIdError(null);
            }}
          />
          {idError && <p className="mt-1 text-[11.5px] font-medium text-danger">{idError}</p>}
        </div>
        <div>
          <Label htmlFor="rule-severity">Severidad</Label>
          <Select
            id="rule-severity"
            value={draft.severity}
            onChange={(e) => setDraft({ ...draft, severity: e.target.value as Severity })}
          >
            <option value="info">Info</option>
            <option value="low">Baja</option>
            <option value="medium">Media</option>
            <option value="high">Alta</option>
            <option value="critical">Crítica</option>
          </Select>
        </div>
        <div className="sm:col-span-2">
          <Label htmlFor="rule-desc">Descripción</Label>
          <Input
            id="rule-desc"
            value={draft.description ?? ""}
            placeholder="Explica qué detecta y por qué"
            onChange={(e) => setDraft({ ...draft, description: e.target.value })}
          />
        </div>
        <div className="sm:col-span-2">
          <Label htmlFor="rule-pattern">Patrón (regex) *</Label>
          <Textarea
            id="rule-pattern"
            value={draft.pattern}
            invalid={!!regexError}
            placeholder="(?i)proyecto f[ée]nix"
            className="min-h-[64px] font-mono text-[12.5px]"
            onChange={(e) => {
              setDraft({ ...draft, pattern: e.target.value });
              setRegexError(null);
            }}
          />
          {regexError ? (
            <p className="mt-1 flex items-center gap-1.5 text-[11.5px] font-medium text-danger">
              <TriangleAlert size={13} /> {regexError}
            </p>
          ) : (
            <p className="mt-1 flex items-center gap-1.5 text-[11.5px] text-muted">
              <Info size={13} /> Sintaxis compatible con Rust regex. Los modificadores como{" "}
              <code className="font-mono">(?i)</code> se envían tal cual al backend.
            </p>
          )}
        </div>
        <div>
          <Label htmlFor="rule-scope">Ámbito</Label>
          <Select
            id="rule-scope"
            value={draft.scope}
            onChange={(e) => setDraft({ ...draft, scope: e.target.value as CustomRule["scope"] })}
          >
            <option value="request">Solo petición</option>
            <option value="response">Solo respuesta</option>
            <option value="both">Petición y respuesta</option>
          </Select>
        </div>
        <div>
          <Label htmlFor="rule-action">Acción</Label>
          <Select
            id="rule-action"
            value={draft.action}
            onChange={(e) => setDraft({ ...draft, action: e.target.value as PolicyAction })}
          >
            {ACTIONS_SECRETS.map((a) => (
              <option key={a} value={a}>
                {actionLabel(a)}
              </option>
            ))}
            <option value="review">Revisar</option>
          </Select>
        </div>
        <div className="flex items-center justify-between rounded-md border border-line/70 bg-bg/35 px-3 py-2.5 sm:col-span-2">
          <div>
            <p className="text-[13px] font-bold text-ink">Regla activa</p>
            <p className="text-[11.5px] text-muted">Si la desactivas, se guarda pero no se evalúa.</p>
          </div>
          <Switch
            checked={draft.enabled !== false}
            onCheckedChange={(v) => setDraft({ ...draft, enabled: v })}
            aria-label="Regla activa"
          />
        </div>
      </div>
    </Dialog>
  );
}

/* ---------------- Página ---------------- */

export default function PoliciesPage() {
  const { api } = useApi();
  const toast = useToast();
  const state = useAsync(() => api.getPolicies(), [api]);
  const [draft, setDraft] = useState<PolicyConfig | null>(null);
  const [saving, setSaving] = useState(false);
  const [ruleDialog, setRuleDialog] = useState<{ open: boolean; rule: CustomRule | null }>({
    open: false,
    rule: null,
  });
  const [deleteRule, setDeleteRule] = useState<CustomRule | null>(null);

  useEffect(() => {
    if (state.data) setDraft(structuredClone(state.data));
  }, [state.data]);

  const dirty = useMemo(
    () => !!draft && !!state.data && JSON.stringify(draft) !== JSON.stringify(state.data),
    [draft, state.data],
  );

  if (state.loading && !draft) {
    return (
      <div className="space-y-4">
        <div className="skeleton h-10 w-64" />
        <div className="grid gap-4 xl:grid-cols-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="skeleton h-56 rounded-lg" />
          ))}
        </div>
      </div>
    );
  }
  if (state.error && !draft) return <ErrorState error={state.error} onRetry={state.reload} />;
  if (!draft) return null;

  const patch = (p: Partial<PolicyConfig>) => setDraft((d) => (d ? { ...d, ...p } : d));

  const save = async () => {
    setSaving(true);
    try {
      const saved = await api.savePolicies(draft);
      setDraft(structuredClone(saved));
      state.setData(saved);
      toast.success("Políticas guardadas", "La nueva configuración se aplica a las siguientes peticiones.");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "No se pudo guardar la política.";
      toast.error("Error al guardar", msg);
    } finally {
      setSaving(false);
    }
  };

  const addOrUpdateRule = (rule: CustomRule) => {
    const exists = draft.custom_rules.some((r) => r.id === rule.id);
    const rules = exists
      ? draft.custom_rules.map((r) => (r.id === rule.id ? rule : r))
      : [...draft.custom_rules, rule];
    patch({ custom_rules: rules });
    setRuleDialog({ open: false, rule: null });
    toast.info(exists ? "Regla actualizada" : "Regla añadida al borrador", "Guarda los cambios para aplicarlos.");
  };

  const confirmDeleteRule = () => {
    if (!deleteRule) return;
    patch({ custom_rules: draft.custom_rules.filter((r) => r.id !== deleteRule.id) });
    setDeleteRule(null);
    toast.info("Regla eliminada del borrador");
  };

  const updateToolRule = (i: number, p: Partial<ToolRule>) => {
    const rules = draft.mcp.tool_rules.map((r, idx) => (idx === i ? { ...r, ...p } : r));
    patch({ mcp: { ...draft.mcp, tool_rules: rules } });
  };
  const addToolRule = () =>
    patch({
      mcp: { ...draft.mcp, tool_rules: [...draft.mcp.tool_rules, { match: "", action: "review" }] },
    });
  const removeToolRule = (i: number) =>
    patch({
      mcp: { ...draft.mcp, tool_rules: draft.mcp.tool_rules.filter((_, idx) => idx !== i) },
    });

  const toggleEntity = (id: string) => {
    const has = draft.pii.entities.includes(id);
    patch({
      pii: {
        ...draft.pii,
        entities: has ? draft.pii.entities.filter((e) => e !== id) : [...draft.pii.entities, id],
      },
    });
  };

  const toggleAlertAt = (v: number) => {
    const has = draft.budget.alert_at.includes(v);
    patch({
      budget: {
        ...draft.budget,
        alert_at: has ? draft.budget.alert_at.filter((x) => x !== v) : [...draft.budget.alert_at, v].sort(),
      },
    });
  };

  return (
    <div>
      <PageHeader
        title="Políticas"
        description="Define qué se inspecciona, qué se redacta y qué se bloquea. La configuración se valida en el servidor al guardar."
        actions={
          <>
            <Button variant="outline" onClick={() => state.data && setDraft(structuredClone(state.data))} disabled={!dirty || saving}>
              <RotateCcw size={15} /> Descartar
            </Button>
            <Button onClick={save} disabled={!dirty || saving}>
              {saving ? <Spinner size={15} className="text-white" /> : <Save size={15} />}
              Guardar cambios
            </Button>
          </>
        }
      />

      {dirty && (
        <div className="mb-4 flex items-center gap-2.5 rounded-lg border border-warn/35 bg-warn/10 px-4 py-2.5 text-[13px] font-semibold text-[#ffd99a]">
          <span className="h-2 w-2 shrink-0 rounded-full bg-warn animate-pulse-dot" />
          Tienes cambios sin guardar. Se aplicarán en cuanto pulses «Guardar cambios».
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {/* MODO */}
        <Section
          icon={ShieldCheck}
          title="Modo de aplicación"
          description="En modo auditoría las detecciones se registran pero no se bloquea ni redacta tráfico."
        >
          <div className="space-y-3">
            <SegmentedControl
              ariaLabel="Modo de política"
              value={draft.mode}
              onChange={(v) => patch({ mode: v })}
              options={[
                { value: "enforce", label: "Aplicar (enforce)" },
                { value: "audit", label: "Auditoría (audit)" },
              ]}
            />
            {draft.mode === "audit" && (
              <div className="flex items-start gap-2.5 rounded-md border border-warn/35 bg-warn/10 p-3 text-[12.5px] leading-5 text-[#ffd99a]">
                <TriangleAlert size={16} className="mt-0.5 shrink-0" />
                <span>
                  El modo <strong>audit</strong> solo observa: las acciones block/redact se
                  registrarán como simuladas y el contenido seguirá su curso. Vuelve a{" "}
                  <strong>enforce</strong> para proteger de verdad.
                </span>
              </div>
            )}
            <ToggleRow
              label="Escanear respuestas"
              hint="Inspecciona también el contenido devuelto por el proveedor (respuestas y streaming)."
              checked={draft.scan_responses}
              onChange={(v) => patch({ scan_responses: v })}
            />
          </div>
        </Section>

        {/* RATE LIMIT */}
        <Section
          icon={Gauge}
          title="Límite de tasa"
          description="Peticiones por minuto permitidas por cada clave virtual."
        >
          <div className="max-w-xs">
            <Label htmlFor="rpm">Peticiones por minuto (RPM)</Label>
            <Input
              id="rpm"
              type="number"
              min={1}
              value={draft.rate_limit.default_rpm}
              onChange={(e) =>
                patch({ rate_limit: { default_rpm: Math.max(1, Number(e.target.value) || 0) } })
              }
            />
            <p className="mt-1.5 text-[11.5px] text-muted">
              Las claves pueden sobrescribir este valor con su propio límite.
            </p>
          </div>
        </Section>

        {/* SECRETOS */}
        <Section
          icon={KeyRound}
          title="Secretos y credenciales"
          description="Detecta claves API, tokens y credenciales antes de que salgan de tu equipo."
          actions={
            <ActionSelect
              value={draft.secrets.action}
              onChange={(a) => patch({ secrets: { ...draft.secrets, action: a } })}
              options={ACTIONS_SECRETS}
              ariaLabel="Acción para secretos"
            />
          }
        >
          <ToggleRow
            label="Detector de secretos"
            hint="OpenAI, AWS, GitHub, tokens Bearer y patrones de alta entropía."
            checked={draft.secrets.enabled}
            onChange={(v) => patch({ secrets: { ...draft.secrets, enabled: v } })}
          />
        </Section>

        {/* PII */}
        <Section
          icon={Fingerprint}
          title="Datos personales (PII)"
          description="Localiza y protege datos personales y financieros en prompts y respuestas."
          actions={
            <ActionSelect
              value={draft.pii.action}
              onChange={(a) => patch({ pii: { ...draft.pii, action: a } })}
              options={ACTIONS_PII}
              ariaLabel="Acción para PII"
            />
          }
        >
          <div className="space-y-3">
            <ToggleRow
              label="Detector de PII"
              checked={draft.pii.enabled}
              onChange={(v) => patch({ pii: { ...draft.pii, enabled: v } })}
            />
            <fieldset>
              <legend className="mb-2 text-[11px] font-bold uppercase tracking-[0.08em] text-muted">
                Entidades monitorizadas
              </legend>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {ENTITIES.map((ent) => {
                  const checked = draft.pii.entities.includes(ent.id);
                  return (
                    <label
                      key={ent.id}
                      className={cn(
                        "flex cursor-pointer items-start gap-2.5 rounded-md border px-3 py-2 transition-colors",
                        checked
                          ? "border-brand/45 bg-brand/10"
                          : "border-line/70 bg-bg/35 hover:border-[#33406a]",
                      )}
                    >
                      <input
                        type="checkbox"
                        className="mt-0.5 h-4 w-4 accent-[#3B82F6]"
                        checked={checked}
                        onChange={() => toggleEntity(ent.id)}
                      />
                      <span>
                        <span className="block text-[12.5px] font-bold text-ink">{ent.label}</span>
                        <span className="block font-mono text-[10.5px] text-muted">{ent.hint}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          </div>
        </Section>

        {/* INYECCIÓN */}
        <Section
          icon={Bug}
          title="Inyección de prompt"
          description="Modelo de reglas y puntuación para detectar intentos de jailbreak y exfiltración."
          actions={
            <ActionSelect
              value={draft.injection.action}
              onChange={(a) => patch({ injection: { ...draft.injection, action: a } })}
              options={ACTIONS_INJECTION}
              ariaLabel="Acción para inyección"
            />
          }
        >
          <div className="space-y-4">
            <ToggleRow
              label="Detector de inyección"
              checked={draft.injection.enabled}
              onChange={(v) => patch({ injection: { ...draft.injection, enabled: v } })}
            />
            <div>
              <div className="mb-2 flex items-center justify-between">
                <Label htmlFor="threshold" className="mb-0!">
                  Umbral de puntuación
                </Label>
                <span className="rounded-md border border-line bg-bg/60 px-2 py-0.5 font-mono text-[12.5px] font-bold text-brand-cyan">
                  {draft.injection.threshold.toFixed(2)}
                </span>
              </div>
              <Slider
                value={draft.injection.threshold}
                min={0}
                max={1}
                step={0.01}
                onChange={(v) => patch({ injection: { ...draft.injection, threshold: v } })}
                aria-label="Umbral de inyección"
              />
              <div className="mt-1 flex justify-between font-mono text-[10.5px] text-muted">
                <span>0 · permisivo</span>
                <span>0,60 recomendado</span>
                <span>1 · estricto</span>
              </div>
              <p className="mt-2 text-[11.5px] leading-5 text-muted">
                Las señales por encima del umbral aplican la acción configurada. Valores bajos
                aumentan los falsos positivos.
              </p>
            </div>
          </div>
        </Section>

        {/* PRESUPUESTO */}
        <Section
          icon={Wallet}
          title="Presupuesto y alertas"
          description="Límite de gasto mensual por defecto para las claves virtuales."
        >
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="budget">Presupuesto mensual (USD)</Label>
                <Input
                  id="budget"
                  type="number"
                  min={0}
                  step="0.5"
                  value={draft.budget.default_monthly_usd ?? ""}
                  placeholder="Sin límite"
                  onChange={(e) =>
                    patch({
                      budget: {
                        ...draft.budget,
                        default_monthly_usd: e.target.value === "" ? null : Number(e.target.value),
                      },
                    })
                  }
                />
              </div>
              <div>
                <Label>Al superar el presupuesto</Label>
                <SegmentedControl
                  ariaLabel="Comportamiento al exceder"
                  value={draft.budget.on_exceed}
                  onChange={(v) => patch({ budget: { ...draft.budget, on_exceed: v } })}
                  options={[
                    { value: "block", label: "Bloquear" },
                    { value: "warn", label: "Solo avisar" },
                  ]}
                />
              </div>
            </div>
            <fieldset>
              <legend className="mb-2 text-[11px] font-bold uppercase tracking-[0.08em] text-muted">
                Avisar en umbrales de consumo
              </legend>
              <div className="flex flex-wrap gap-2">
                {[0.5, 0.8, 1].map((v) => {
                  const active = draft.budget.alert_at.includes(v);
                  return (
                    <button
                      key={v}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleAlertAt(v)}
                      className={cn(
                        "focus-ring rounded-full border px-3.5 py-1.5 text-[12.5px] font-bold transition-all",
                        active
                          ? "border-warn/60 bg-warn/15 text-[#ffd99a]"
                          : "border-line bg-bg/40 text-muted hover:border-[#3a476e] hover:text-ink",
                      )}
                    >
                      {Math.round(v * 100)} %
                    </button>
                  );
                })}
              </div>
            </fieldset>
          </div>
        </Section>

        {/* REGLAS PERSONALIZADAS */}
        <Section
          icon={Regex}
          title="Reglas personalizadas"
          description="Patrones regex propios para detectar información interna o comportamientos específicos."
          className="xl:col-span-2"
          actions={
            <Button size="sm" onClick={() => setRuleDialog({ open: true, rule: null })}>
              <Plus size={15} /> Nueva regla
            </Button>
          }
        >
          {draft.custom_rules.length === 0 ? (
            <div className="rounded-lg border border-dashed border-line bg-bg/30 px-4 py-10 text-center">
              <Regex size={22} className="mx-auto mb-2 text-muted" />
              <p className="text-sm font-semibold text-ink">Aún no hay reglas personalizadas</p>
              <p className="mx-auto mt-1 max-w-md text-[12.5px] text-muted">
                Crea una expresión regular para bloquear o redactar menciones a proyectos internos,
                formatos propietarios o cualquier patrón de tu organización.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-line">
              <table className="w-full min-w-[760px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-line bg-bg/50 text-left text-[10.5px] uppercase tracking-[0.08em] text-muted">
                    <th className="px-3 py-2 font-bold">ID / descripción</th>
                    <th className="px-3 py-2 font-bold">Patrón</th>
                    <th className="px-3 py-2 font-bold">Ámbito</th>
                    <th className="px-3 py-2 font-bold">Severidad</th>
                    <th className="px-3 py-2 font-bold">Acción</th>
                    <th className="px-3 py-2 font-bold">Estado</th>
                    <th className="px-3 py-2 text-right font-bold">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {draft.custom_rules.map((r) => (
                    <tr key={r.id} className="border-b border-line/60 last:border-0 hover:bg-surface2/50">
                      <td className="px-3 py-2.5">
                        <p className="font-mono text-[12.5px] font-bold text-ink">{r.id}</p>
                        {r.description && (
                          <p className="max-w-[220px] truncate text-[11.5px] text-muted" title={r.description}>
                            {r.description}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <code className="block max-w-[240px] truncate rounded bg-[#070B16] px-2 py-1 font-mono text-[11px] text-[#9cc2ff]" title={r.pattern}>
                          {r.pattern}
                        </code>
                      </td>
                      <td className="px-3 py-2.5 text-[12px] text-muted">
                        {r.scope === "both" ? "Ambos" : r.scope === "request" ? "Request" : "Response"}
                      </td>
                      <td className="px-3 py-2.5">
                        <Badge
                          tone={
                            r.severity === "critical" || r.severity === "high"
                              ? "danger"
                              : r.severity === "medium"
                                ? "warning"
                                : "neutral"
                          }
                        >
                          {r.severity}
                        </Badge>
                      </td>
                      <td className="px-3 py-2.5">
                        <Badge tone={r.action === "block" ? "danger" : r.action === "redact" ? "warning" : "success"}>
                          {actionLabel(r.action)}
                        </Badge>
                      </td>
                      <td className="px-3 py-2.5">
                        <Switch
                          checked={r.enabled !== false}
                          onCheckedChange={(v) =>
                            patch({
                              custom_rules: draft.custom_rules.map((x) =>
                                x.id === r.id ? { ...x, enabled: v } : x,
                              ),
                            })
                          }
                          aria-label={`Activar regla ${r.id}`}
                        />
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex justify-end gap-1">
                          <Button
                            variant="ghost"
                            size="iconSm"
                            aria-label={`Editar regla ${r.id}`}
                            onClick={() => setRuleDialog({ open: true, rule: r })}
                          >
                            <Pencil size={14} />
                          </Button>
                          <Button
                            variant="ghost"
                            size="iconSm"
                            aria-label={`Eliminar regla ${r.id}`}
                            className="text-danger hover:bg-danger/12"
                            onClick={() => setDeleteRule(r)}
                          >
                            <Trash2 size={14} />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>

        {/* MCP */}
        <Section
          icon={Blocks}
          title="Herramientas MCP"
          description="Política por defecto y reglas por herramienta para servidores MCP y agentes."
          className="xl:col-span-2"
          actions={
            <ActionSelect
              value={draft.mcp.default_action}
              onChange={(a) => patch({ mcp: { ...draft.mcp, default_action: a } })}
              options={ACTIONS_MCP}
              ariaLabel="Acción por defecto MCP"
            />
          }
        >
          <div className="space-y-4">
            <ToggleRow
              label="Inspección MCP activa"
              hint="Evalúa las llamadas a herramientas de los servidores MCP contra las reglas."
              checked={draft.mcp.enabled}
              onChange={(v) => patch({ mcp: { ...draft.mcp, enabled: v } })}
            />

            <div className="rounded-md border border-info/25 bg-info/[0.07] p-3 text-[12px] leading-5 text-[#bfe9fb]">
              <p className="mb-1 flex items-center gap-1.5 font-bold">
                <Info size={14} /> Cómo coinciden las reglas
              </p>
              Usa el nombre exacto de la herramienta (<code className="font-mono">filesystem.write_file</code>)
              o prefijos con comodín: <code className="font-mono">servidor.*</code> para todas las
              herramientas de un servidor y <code className="font-mono">*.read_*</code> para un patrón
              entre servidores. La primera regla que coincide decide; si ninguna coincide, se aplica la
              acción por defecto.
            </div>

            <div className="space-y-2">
              {draft.mcp.tool_rules.map((rule, i) => (
                <div key={i} className="flex flex-col gap-2 rounded-lg border border-line/70 bg-bg/35 p-2.5 sm:flex-row sm:items-center">
                  <span className="hidden w-6 text-center font-mono text-[11px] text-muted sm:block">{i + 1}</span>
                  <Input
                    value={rule.match}
                    placeholder="servidor.herramienta o servidor.*"
                    className="flex-1 font-mono text-[12.5px]"
                    aria-label={`Patrón de herramienta ${i + 1}`}
                    onChange={(e) => updateToolRule(i, { match: e.target.value })}
                  />
                  <div className="flex items-center gap-2">
                    <Select
                      value={rule.action}
                      aria-label={`Acción para ${rule.match || "regla"}`}
                      className="w-[140px]"
                      onChange={(e) => updateToolRule(i, { action: e.target.value as PolicyAction })}
                    >
                      {ACTIONS_MCP.map((a) => (
                        <option key={a} value={a}>
                          {actionLabel(a)}
                        </option>
                      ))}
                    </Select>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Quitar regla"
                      className="text-danger hover:bg-danger/12"
                      onClick={() => removeToolRule(i)}
                    >
                      <Trash2 size={15} />
                    </Button>
                  </div>
                </div>
              ))}
              <Button variant="outline" size="sm" onClick={addToolRule}>
                <Plus size={14} /> Añadir regla de herramienta
              </Button>
            </div>
          </div>
        </Section>
      </div>

      <RuleDialog
        open={ruleDialog.open}
        initial={ruleDialog.rule}
        existingIds={draft.custom_rules.map((r) => r.id)}
        onClose={() => setRuleDialog({ open: false, rule: null })}
        onSave={addOrUpdateRule}
      />
      <ConfirmDialog
        open={!!deleteRule}
        title="Eliminar regla personalizada"
        description={
          <>
            ¿Eliminar <strong className="font-mono">{deleteRule?.id}</strong>? Esta acción se
            confirmará al guardar la política.
          </>
        }
        confirmLabel="Eliminar"
        onClose={() => setDeleteRule(null)}
        onConfirm={confirmDeleteRule}
      />
    </div>
  );
}
