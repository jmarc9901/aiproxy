import { useEffect, useMemo, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  ArrowLeftRight,
  ShieldCheck,
  KeyRound,
  ServerCog,
  Bot,
  Bell,
  ScrollText,
  Settings,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  Moon,
  LogOut,
  FlaskConical,
  X,
} from "lucide-react";
import { GithubIcon } from "@/components/ui/github-icon";
import { cn } from "@/lib/utils";
import { useApi } from "@/lib/client";
import { useTheme, useAsync, usePolling } from "@/lib/hooks";
import { LogoLockup, Mark } from "@/components/Brand";
import { Tooltip } from "@/components/ui/tooltip";
import { DropdownMenu, DropdownItem, DropdownSeparator, DropdownLabel } from "@/components/ui/dropdown-menu";
import { Badge } from "@/components/ui/badge";

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  end?: boolean;
  group: string;
}

const NAV: NavItem[] = [
  { to: "/", label: "Resumen", icon: LayoutDashboard, end: true, group: "General" },
  { to: "/traffic", label: "Tráfico", icon: ArrowLeftRight, group: "General" },
  { to: "/policies", label: "Políticas", icon: ShieldCheck, group: "Gobierno" },
  { to: "/keys", label: "Claves virtuales", icon: KeyRound, group: "Gobierno" },
  { to: "/providers", label: "Proveedores", icon: ServerCog, group: "Conexiones" },
  { to: "/agents", label: "Agentes y MCP", icon: Bot, group: "Conexiones" },
  { to: "/alerts", label: "Alertas", icon: Bell, group: "Operación" },
  { to: "/audit", label: "Auditoría", icon: ScrollText, group: "Operación" },
  { to: "/settings", label: "Ajustes", icon: Settings, group: "Sistema" },
];

const TITLES: Record<string, { title: string; subtitle: string }> = {
  "/": { title: "Resumen de seguridad", subtitle: "Visión general del tráfico, bloqueos y hallazgos." },
  "/traffic": { title: "Tráfico de IA", subtitle: "Cada petición y respuesta, inspeccionada." },
  "/policies": { title: "Políticas de seguridad", subtitle: "Inspección, acciones, presupuesto y reglas MCP." },
  "/keys": { title: "Claves virtuales", subtitle: "Credenciales con presupuesto, modelos y límites." },
  "/providers": { title: "Proveedores", subtitle: "Modelos locales y en la nube tras un único endpoint." },
  "/agents": { title: "Agentes y MCP", subtitle: "Servidores de herramientas, reglas y aprobaciones." },
  "/alerts": { title: "Alertas", subtitle: "Incidentes de seguridad y presupuesto." },
  "/audit": { title: "Auditoría", subtitle: "Registro inmutable de acciones administrativas." },
  "/settings": { title: "Ajustes", subtitle: "Estado de la consola, rutas y sesión." },
};

const COLLAPSE_KEY = "aiproxy.sidebar-collapsed";

export function AppLayout() {
  const { api, demo, session, logout } = useApi();
  const { theme, toggle } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(COLLAPSE_KEY) === "1";
    } catch {
      return false;
    }
  });

  const alertsState = useAsync(() => api.listAlerts({ status: "open" }), [api]);
  usePolling(alertsState.reload, 20000);
  const openAlerts = alertsState.data?.total ?? 0;

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    try {
      localStorage.setItem(COLLAPSE_KEY, collapsed ? "1" : "0");
    } catch {
      /* noop */
    }
  }, [collapsed]);

  // Cerrar drawer con Escape.
  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMobileOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [mobileOpen]);

  const current = useMemo(() => {
    const exact = TITLES[location.pathname];
    if (exact) return exact;
    const root = `/${location.pathname.split("/")[1]}`;
    return TITLES[root] ?? { title: "AIProxy", subtitle: "" };
  }, [location.pathname]);

  const groups = useMemo(() => {
    const map = new Map<string, NavItem[]>();
    for (const item of NAV) {
      if (!map.has(item.group)) map.set(item.group, []);
      map.get(item.group)!.push(item);
    }
    return [...map.entries()];
  }, []);

  const handleLogout = () => {
    logout();
    navigate("/login", { replace: true });
  };

  const sidebarContent = (mobile: boolean) => (
    <div className="flex h-full flex-col">
      <div
        className={cn(
          "flex h-16 shrink-0 items-center border-b border-line px-4",
          collapsed && !mobile ? "justify-center px-0" : "justify-between",
        )}
      >
        {collapsed && !mobile ? (
          <Mark size={32} />
        ) : (
          <LogoLockup size={32} />
        )}
        {mobile && (
          <button
            type="button"
            aria-label="Cerrar menú"
            onClick={() => setMobileOpen(false)}
            className="focus-ring rounded-md p-1.5 text-muted hover:bg-surface2 hover:text-ink lg:hidden"
          >
            <X size={20} />
          </button>
        )}
      </div>

      <nav aria-label="Navegación principal" className="flex-1 overflow-y-auto overflow-x-hidden px-3 py-4">
        {groups.map(([group, items]) => (
          <div key={group} className="mb-4">
            {(!collapsed || mobile) && (
              <p className="mb-1.5 px-2.5 text-[10px] font-bold uppercase tracking-[0.16em] text-muted/70">
                {group}
              </p>
            )}
            {collapsed && !mobile && <div className="mx-2 mb-2 h-px bg-line" />}
            <ul className="space-y-0.5">
              {items.map((item) => {
                const Icon = item.icon;
                const link = (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    title={collapsed && !mobile ? item.label : undefined}
                    className={({ isActive }) =>
                      cn(
                        "nav-link",
                        isActive && "active",
                        collapsed && !mobile && "justify-center px-0",
                      )
                    }
                  >
                    <Icon size={18} className="shrink-0" aria-hidden />
                    {(!collapsed || mobile) && <span className="truncate">{item.label}</span>}
                    {item.to === "/alerts" && openAlerts > 0 && (!collapsed || mobile) && (
                      <span className="ml-auto inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-danger px-1.5 font-mono text-[10.5px] font-bold text-white">
                        {openAlerts > 99 ? "99+" : openAlerts}
                      </span>
                    )}
                    {item.to === "/alerts" && openAlerts > 0 && collapsed && !mobile && (
                      <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-danger ring-2 ring-surface" />
                    )}
                  </NavLink>
                );
                return (
                  <li key={item.to}>
                    {collapsed && !mobile ? (
                      <Tooltip label={item.label} side="right" className="left-[calc(100%_+_10px)]! top-1/2! flex! w-full! -translate-y-1/2! translate-x-0!">
                        {link}
                      </Tooltip>
                    ) : (
                      link
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="shrink-0 border-t border-line p-3">
        {(!collapsed || mobile) ? (
          <a
            href="https://github.com/jmarc9901/aiproxy"
            target="_blank"
            rel="noreferrer noopener"
            className="nav-link text-[12.5px]"
          >
            <GithubIcon size={17} />
            <span>Documentación y GitHub</span>
          </a>
        ) : (
          <Tooltip label="GitHub / documentación" side="right" className="left-[calc(100%_+_10px)]! top-1/2! flex! w-full! -translate-y-1/2! translate-x-0!">
            <a
              href="https://github.com/jmarc9901/aiproxy"
              target="_blank"
              rel="noreferrer noopener"
              aria-label="GitHub y documentación"
              className="nav-link justify-center px-0"
            >
              <GithubIcon size={18} />
            </a>
          </Tooltip>
        )}
        {(!collapsed || mobile) && (
          <p className="mt-2.5 px-1 text-[10.5px] leading-4 text-muted/75">
            Hecho en Santiago de Cuba 🇨🇺
            <br />
            Juan Marcos Bravo Medina · <span className="font-mono">JMarc</span>
          </p>
        )}
      </div>
    </div>
  );

  return (
    <div className="app-shell-bg min-h-dvh">
      {/* Sidebar escritorio */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 hidden border-r border-line bg-surface/85 backdrop-blur-xl transition-[width] duration-200 lg:block",
          collapsed ? "w-[72px]" : "w-[248px]",
        )}
      >
        {sidebarContent(false)}
      </aside>

      {/* Drawer móvil */}
      {mobileOpen && (
        <div className="fixed inset-0 z-[70] lg:hidden">
          <div
            className="absolute inset-0 bg-[#04070f]/70 backdrop-blur-[2px] animate-fade-in"
            onClick={() => setMobileOpen(false)}
            aria-hidden
          />
          <aside className="absolute inset-y-0 left-0 w-[280px] max-w-[85vw] border-r border-line bg-surface shadow-pop animate-slide-in-right" style={{ animationName: "slide-in-right" }}>
            {sidebarContent(true)}
          </aside>
        </div>
      )}

      <div className={cn("flex min-h-dvh flex-col transition-[padding] duration-200", collapsed ? "lg:pl-[72px]" : "lg:pl-[248px]")}>
        {/* Topbar */}
        <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-line bg-bg/80 px-3 backdrop-blur-xl sm:gap-3 sm:px-5 lg:px-7">
          <button
            type="button"
            aria-label="Abrir menú de navegación"
            onClick={() => setMobileOpen(true)}
            className="focus-ring rounded-md p-2 text-muted hover:bg-surface2 hover:text-ink lg:hidden"
          >
            <Menu size={20} />
          </button>
          <button
            type="button"
            aria-label={collapsed ? "Expandir barra lateral" : "Contraer barra lateral"}
            onClick={() => setCollapsed((v) => !v)}
            className="focus-ring hidden rounded-md p-2 text-muted hover:bg-surface2 hover:text-ink lg:inline-flex"
          >
            {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </button>

          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[15px] font-bold leading-5 tracking-tight text-ink sm:text-base">
              {current.title}
            </h1>
            <p className="hidden truncate text-[11.5px] leading-4 text-muted sm:block">
              {current.subtitle}
            </p>
          </div>

          {demo && (
            <Badge tone="violet" dot className="hidden sm:inline-flex">
              <FlaskConical size={12} /> Modo demo
            </Badge>
          )}

          <Tooltip label={theme === "dark" ? "Cambiar a tema claro" : "Cambiar a tema oscuro"}>
            <button
              type="button"
              onClick={toggle}
              aria-label="Cambiar tema"
              className="focus-ring inline-flex h-9 w-9 items-center justify-center rounded-md border border-line bg-surface text-muted transition-colors hover:bg-surface2 hover:text-ink"
            >
              {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
            </button>
          </Tooltip>

          <DropdownMenu
            trigger={
              <button
                type="button"
                className="focus-ring flex h-9 items-center gap-2 rounded-md border border-line bg-surface py-1 pl-1 pr-2 transition-colors hover:bg-surface2 sm:pr-2.5"
                aria-label="Menú de sesión"
              >
                <span className="flex h-7 w-7 items-center justify-center rounded-[6px] bg-linear-to-br from-brand-cyan via-brand to-brand-violet text-[11px] font-extrabold text-white">
                  AD
                </span>
                <span className="hidden text-left leading-tight sm:block">
                  <span className="block text-[12.5px] font-bold text-ink">Admin</span>
                  <span className="block max-w-[110px] truncate text-[10.5px] text-muted">
                    {demo ? "demo local" : session?.role ?? "administrador"}
                  </span>
                </span>
              </button>
            }
          >
            <DropdownLabel>Sesión</DropdownLabel>
            <div className="px-2.5 pb-1.5 pt-0.5">
              <p className="truncate font-mono text-[11px] text-muted">
                {demo ? "MockApi · datos ficticios" : `v${session?.version ?? "—"}`}
              </p>
            </div>
            <DropdownSeparator />
            <DropdownItem
              icon={<Settings size={15} />}
              onClick={() => navigate("/settings")}
            >
              Ajustes
            </DropdownItem>
            <DropdownItem
              icon={<GithubIcon size={15} />}
              onClick={() => window.open("https://github.com/jmarc9901/aiproxy", "_blank", "noopener")}
            >
              Repositorio
            </DropdownItem>
            <DropdownSeparator />
            <DropdownItem danger icon={<LogOut size={15} />} onClick={handleLogout}>
              Cerrar sesión
            </DropdownItem>
          </DropdownMenu>
        </header>

        {/* Contenido */}
        <main className="mx-auto w-full max-w-[1560px] flex-1 px-3 py-5 sm:px-5 sm:py-6 lg:px-7 lg:py-7">
          <Outlet />
        </main>

        <footer className="border-t border-line/60 px-5 py-4 text-center text-[11.5px] text-muted lg:px-7">
          AIProxy · Firewall local para IAs ·{" "}
          <a
            href="https://github.com/jmarc9901/aiproxy"
            target="_blank"
            rel="noreferrer noopener"
            className="font-medium text-muted underline-offset-2 hover:text-brand-cyan hover:underline"
          >
            github.com/jmarc9901/aiproxy
          </a>
        </footer>
      </div>
    </div>
  );
}
