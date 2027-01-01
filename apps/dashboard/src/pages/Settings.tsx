import { useNavigate } from "react-router-dom";
import {
  Settings as SettingsIcon,
  HeartPulse,
  FolderCog,
  ShieldCheck,
  BookOpen,
  LogOut,
  FlaskConical,
  Database,
  FileCog,
  FolderOpen,
  LayoutDashboard,
  KeyRound,
  RefreshCw,
  Cpu,
  CircleCheck,
  CircleX,
} from "lucide-react";
import { GithubIcon } from "@/components/ui/github-icon";
import { useApi } from "@/lib/client";
import { useAsync } from "@/lib/hooks";
import {
  PageHeader,
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  Button,
  Badge,
  CopyButton,
  ErrorState,
  Spinner,
} from "@/components/ui";
import { LogoLockup } from "@/components/Brand";
import { formatDateTimeFull } from "@/lib/utils";

function PathRow({ icon: Icon, label, value }: { icon: typeof Database; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3 rounded-md border border-line/70 bg-bg/35 px-3 py-2.5">
      <Icon size={16} className="shrink-0 text-muted" />
      <div className="min-w-0 flex-1">
        <p className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-muted">{label}</p>
        <code className="block truncate font-mono text-[12px] text-ink" title={value}>
          {value}
        </code>
      </div>
      <CopyButton value={value} iconOnly label={`Copiar ${label}`} />
    </div>
  );
}

export default function SettingsPage() {
  const { api, demo, session, logout } = useApi();
  const navigate = useNavigate();
  const settings = useAsync(() => api.getSettings(), [api]);
  const health = useAsync(() => api.getHealth(), [api]);

  const s = settings.data;
  const h = health.data;

  const doLogout = () => {
    logout();
    navigate("/login", { replace: true });
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Ajustes"
        description="Información de la instalación, estado del servicio, rutas de datos y gestión de sesión."
        actions={
          <Button variant="outline" size="sm" onClick={() => { settings.reload(); health.reload(); }}>
            <RefreshCw size={14} /> Recargar estado
          </Button>
        }
      />

      {(settings.error || health.error) && (
        <ErrorState
          error={settings.error ?? health.error}
          onRetry={() => {
            settings.reload();
            health.reload();
          }}
        />
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {/* Estado de conexión */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <HeartPulse size={18} className="text-ok" /> Estado del servicio
            </CardTitle>
            <CardDescription>Comprobación pública de salud y proveedores configurados.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {health.loading && !h ? (
              <div className="space-y-2">
                <div className="skeleton h-10 w-full rounded-md" />
                <div className="skeleton h-20 w-full rounded-md" />
              </div>
            ) : h ? (
              <>
                <div className="flex flex-wrap items-center gap-2 rounded-md border border-ok/30 bg-ok/[0.08] px-3 py-2.5">
                  <CircleCheck size={17} className="text-ok" />
                  <span className="text-[13.5px] font-bold text-ink">Servicio operativo</span>
                  <Badge tone="success" className="ml-auto font-mono">
                    {h.status}
                  </Badge>
                </div>
                <dl className="grid grid-cols-2 gap-2 text-[12.5px]">
                  <div className="rounded-md border border-line/70 bg-bg/35 px-3 py-2">
                    <dt className="text-[10.5px] font-bold uppercase tracking-wider text-muted">Versión</dt>
                    <dd className="font-mono font-semibold text-ink">{h.version}</dd>
                  </div>
                  <div className="rounded-md border border-line/70 bg-bg/35 px-3 py-2">
                    <dt className="text-[10.5px] font-bold uppercase tracking-wider text-muted">Modo</dt>
                    <dd className="font-mono font-semibold text-ink">{h.mode}</dd>
                  </div>
                  <div className="col-span-2 rounded-md border border-line/70 bg-bg/35 px-3 py-2">
                    <dt className="text-[10.5px] font-bold uppercase tracking-wider text-muted">Base de datos</dt>
                    <dd className="truncate font-mono text-[12px] text-ink">{h.db}</dd>
                  </div>
                  <div className="col-span-2 rounded-md border border-line/70 bg-bg/35 px-3 py-2">
                    <dt className="text-[10.5px] font-bold uppercase tracking-wider text-muted">Hora del servidor</dt>
                    <dd className="font-mono text-[12px] text-ink">{formatDateTimeFull(h.time)}</dd>
                  </div>
                </dl>
                <div>
                  <p className="mb-1.5 text-[10.5px] font-bold uppercase tracking-[0.1em] text-muted">
                    Proveedores ({h.providers.length})
                  </p>
                  <ul className="space-y-1.5">
                    {h.providers.map((p) => (
                      <li key={p.name} className="flex items-center gap-2.5 rounded-md border border-line/60 bg-bg/30 px-3 py-2">
                        <Cpu size={15} className="text-muted" />
                        <span className="font-mono text-[12.5px] font-semibold text-ink">{p.name}</span>
                        <Badge tone="outline" className="font-mono">{p.kind}</Badge>
                        {p.enabled ? (
                          <span className="ml-auto inline-flex items-center gap-1 text-[11.5px] font-bold text-ok">
                            <span className="h-1.5 w-1.5 rounded-full bg-ok" /> activo
                          </span>
                        ) : (
                          <span className="ml-auto inline-flex items-center gap-1 text-[11.5px] font-bold text-muted">
                            <CircleX size={13} /> inactivo
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              </>
            ) : (
              <p className="text-[13px] text-muted">No se pudo obtener el estado de salud.</p>
            )}
          </CardContent>
        </Card>

        {/* Sesión y seguridad */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck size={18} className="text-brand" /> Sesión y seguridad
            </CardTitle>
            <CardDescription>Tu conexión actual con la API de gestión.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center gap-3 rounded-md border border-line/70 bg-bg/35 px-3 py-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-linear-to-br from-brand-cyan via-brand to-brand-violet text-sm font-extrabold text-white">
                AD
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-bold text-ink">Administrador</p>
                <p className="truncate font-mono text-[11.5px] text-muted">
                  {demo ? "sesión demo · MockApi en navegador" : `rol ${session?.role ?? "admin"} · ${session?.version ?? ""}`}
                </p>
              </div>
              {demo && (
                <Badge tone="violet">
                  <FlaskConical size={12} /> Demo
                </Badge>
              )}
            </div>

            {s && (
              <div className="grid grid-cols-1 gap-2">
                <div className="flex items-center justify-between rounded-md border border-line/70 bg-bg/35 px-3 py-2.5">
                  <span className="flex items-center gap-2 text-[12.5px] font-semibold text-ink">
                    <KeyRound size={15} className="text-muted" /> Token admin configurado
                  </span>
                  {s.admin_token_configured ? <Badge tone="success">Sí</Badge> : <Badge tone="warning">Generado al arrancar</Badge>}
                </div>
                <div className="flex items-center justify-between rounded-md border border-line/70 bg-bg/35 px-3 py-2.5">
                  <span className="flex items-center gap-2 text-[12.5px] font-semibold text-ink">
                    <ShieldCheck size={15} className="text-muted" /> Exigir clave virtual en /v1
                  </span>
                  {s.require_virtual_key ? <Badge tone="success">Activado</Badge> : <Badge tone="warning">Permite local sin clave</Badge>}
                </div>
              </div>
            )}

            <div className="flex flex-col gap-2 pt-1 sm:flex-row">
              <Button variant="dangerOutline" className="flex-1" onClick={doLogout}>
                <LogOut size={15} /> Cerrar sesión
              </Button>
              <Button variant="outline" className="flex-1" onClick={() => navigate("/keys")}>
                <KeyRound size={15} /> Gestionar claves
              </Button>
            </div>
            {demo && (
              <p className="rounded-md border border-brand-violet/30 bg-brand-violet/10 px-3 py-2 text-[12px] leading-5 text-[#d6c9ff]">
                Estás en modo demo: los cambios se guardan solo en memoria del navegador y se
                reinician al recargar. Para usar tu servidor, cierra sesión y conéctate con el token
                de administrador.
              </p>
            )}
          </CardContent>
        </Card>

        {/* Rutas */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FolderCog size={18} className="text-brand-cyan" /> Rutas de la instalación
            </CardTitle>
            <CardDescription>Ubicaciones que el proceso de AIProxy está utilizando.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {settings.loading && !s ? (
              <>
                <div className="skeleton h-12 w-full rounded-md" />
                <div className="skeleton h-12 w-full rounded-md" />
                <div className="skeleton h-12 w-full rounded-md" />
              </>
            ) : s ? (
              <>
                <PathRow icon={FileCog} label="Archivo de configuración" value={s.config_path} />
                <PathRow icon={Database} label="Base de datos" value={s.db_path} />
                <PathRow icon={FolderOpen} label="Directorio de datos" value={s.data_dir} />
                <PathRow icon={LayoutDashboard} label="Dashboard servido" value={s.dashboard_dir} />
              </>
            ) : (
              <p className="text-[13px] text-muted">No se pudo obtener la configuración.</p>
            )}
          </CardContent>
        </Card>

        {/* Documentación */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BookOpen size={18} className="text-warn" /> Documentación y comunidad
            </CardTitle>
            <CardDescription>Contrato de API, configuración y código fuente.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            <a
              href="https://github.com/jmarc9901/aiproxy"
              target="_blank"
              rel="noreferrer noopener"
              className="group flex items-center gap-3 rounded-md border border-line/70 bg-bg/35 px-3 py-3 transition-colors hover:border-brand/50 hover:bg-brand/[0.07]"
            >
              <GithubIcon size={19} className="shrink-0 text-ink" />
              <span className="min-w-0 flex-1">
                <span className="block text-[13.5px] font-bold text-ink">Repositorio en GitHub</span>
                <span className="block truncate font-mono text-[11.5px] text-muted">github.com/jmarc9901/aiproxy</span>
              </span>
              <span className="text-[12px] font-bold text-brand-cyan opacity-0 transition-opacity group-hover:opacity-100">
                Abrir ↗
              </span>
            </a>
            <a
              href="https://github.com/jmarc9901/aiproxy/tree/main/docs"
              target="_blank"
              rel="noreferrer noopener"
              className="group flex items-center gap-3 rounded-md border border-line/70 bg-bg/35 px-3 py-3 transition-colors hover:border-brand/50 hover:bg-brand/[0.07]"
            >
              <BookOpen size={19} className="shrink-0 text-ink" />
              <span className="min-w-0 flex-1">
                <span className="block text-[13.5px] font-bold text-ink">Documentación y contrato de API</span>
                <span className="block truncate text-[11.5px] text-muted">
                  Guía de configuración, endpoints y tipos de datos
                </span>
              </span>
            </a>
            <div className="flex items-center gap-3 rounded-md border border-line/70 bg-bg/35 px-3 py-3">
              <SettingsIcon size={18} className="shrink-0 text-muted" />
              <p className="text-[12px] leading-5 text-muted">
                El proxy compatible con OpenAI escucha en <code className="font-mono text-ink">/v1</code> y
                la API de gestión en <code className="font-mono text-ink">/api/v1</code>. En desarrollo,
                Vite redirige ambos prefijos a <code className="font-mono text-ink">127.0.0.1:8080</code>.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Acerca de */}
      <Card className="overflow-hidden">
        <div className="relative flex flex-col items-start gap-5 p-6 sm:flex-row sm:items-center sm:p-8">
          <div className="pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full bg-brand/15 blur-3xl" aria-hidden />
          <LogoLockup size={56} />
          <div className="relative min-w-0 flex-1">
            <h2 className="text-xl font-extrabold tracking-tight text-ink">
              AIProxy · <span className="bg-linear-to-r from-brand-cyan via-brand to-brand-violet bg-clip-text text-transparent">Tu IA, bajo control</span>
            </h2>
            <p className="mt-1.5 max-w-3xl text-[13.5px] leading-6 text-muted">
              Firewall y centro de control local para IAs. Se sitúa entre tus aplicaciones/agentes y
              cualquier modelo (nube u Ollama local) para inspeccionar, gobernar, presupuestar y
              auditar cada interacción. Cada prompt, cada respuesta, cada herramienta: inspeccionados.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Badge tone="brand">Versión {s?.version ?? h?.version ?? "0.1.0"}</Badge>
              <Badge tone="outline">Licencia AGPL-3.0-only</Badge>
              <Badge tone="outline">Doble licencia comercial</Badge>
              <Badge tone="cyan">Local-first</Badge>
            </div>
            <p className="mt-3 text-[12.5px] leading-6 text-muted">
              Creado por <strong className="font-semibold text-ink">Juan Marcos Bravo Medina — JMarc</strong>
              {" · "}Hecho en Santiago de Cuba 🇨🇺
            </p>
          </div>
        </div>
      </Card>
    </div>
  );
}
