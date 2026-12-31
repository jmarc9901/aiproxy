import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const esNumber = new Intl.NumberFormat("es-ES");
const esNumber2 = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 2 });

export function formatNumber(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  return esNumber.format(Math.round(n));
}

export function formatDecimal(n: number | null | undefined, digits = 1): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  return new Intl.NumberFormat("es-ES", {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  }).format(n);
}

/**
 * Moneda USD con el formato del contrato visual: 4 decimales si la cantidad es
 * pequeña (`$0.0023`), 2-4 decimales en general. Se usa el separador de miles
 * estadounidense para la parte monetaria; los números de conteo usan es-ES.
 */
export function formatUsd(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  if (n === 0) return "$0.00";
  const fmt = (min: number, max: number) =>
    new Intl.NumberFormat("en-US", {
      minimumFractionDigits: min,
      maximumFractionDigits: max,
    }).format(n);
  if (Math.abs(n) < 0.01) return `$${fmt(4, 4)}`;
  return `$${fmt(2, 4)}`;
}

export function formatPercent(n: number | null | undefined, digits = 1): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  return `${new Intl.NumberFormat("es-ES", {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  }).format(n * 100)}%`;
}

const dateTimeFmt = new Intl.DateTimeFormat("es-ES", {
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

const dateFullFmt = new Intl.DateTimeFormat("es-ES", {
  day: "2-digit",
  month: "long",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

const dayFmt = new Intl.DateTimeFormat("es-ES", { day: "2-digit", month: "short" });
const hourFmt = new Intl.DateTimeFormat("es-ES", { hour: "2-digit", minute: "2-digit" });

export function formatDateTime(ts: string | null | undefined): string {
  if (!ts) return "—";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "—";
  return dateTimeFmt.format(d);
}

export function formatDateTimeFull(ts: string | null | undefined): string {
  if (!ts) return "—";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "—";
  return dateFullFmt.format(d);
}

export function formatDay(ts: string): string {
  return dayFmt.format(new Date(ts));
}

export function formatHour(ts: string): string {
  return hourFmt.format(new Date(ts));
}

/** Tiempo relativo sencillo en español: «hace 5 min». */
export function timeAgo(ts: string | null | undefined): string {
  if (!ts) return "—";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "—";
  const diff = Date.now() - d.getTime();
  const sec = Math.round(diff / 1000);
  if (sec < 45) return "ahora mismo";
  const min = Math.round(sec / 60);
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  const days = Math.round(h / 24);
  if (days < 30) return `hace ${days} d`;
  const months = Math.round(days / 30);
  if (months < 12) return `hace ${months} mes${months === 1 ? "" : "es"}`;
  return `hace ${Math.round(months / 12)} a`;
}

export function truncate(s: string | null | undefined, n: number): string {
  if (!s) return "";
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

export function maskSecret(secret: string): string {
  if (secret.length <= 10) return "••••••••";
  return `${secret.slice(0, 7)}${"•".repeat(10)}${secret.slice(-4)}`;
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* cae al fallback */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function uid(prefix = "id"): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

/** Parsea una fecha de input datetime-local a ISO UTC. */
export function localInputToIso(v: string): string | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** ISO a valor datetime-local. */
export function isoToLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (x: number) => String(x).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function parseCsvList(v: string): string[] {
  return v
    .split(/[,\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function parseArgsText(v: string): string[] {
  const trimmed = v.trim();
  if (!trimmed) return [];
  // Si parece JSON array, respétalo.
  if (trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) return parsed.map((x) => String(x));
    } catch {
      /* continúa con split por espacios */
    }
  }
  // Split sencillo por espacios respetando comillas.
  const out: string[] = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(trimmed))) out.push(m[1] ?? m[2] ?? m[3] ?? "");
  return out;
}

export function parseEnvText(v: string): Record<string, string> {
  const out: Record<string, string> = {};
  const trimmed = v.trim();
  if (!trimmed) return out;
  if (trimmed.startsWith("{")) {
    try {
      const obj = JSON.parse(trimmed);
      if (obj && typeof obj === "object") {
        for (const [k, val] of Object.entries(obj)) out[k] = String(val);
        return out;
      }
    } catch {
      /* formato de pares */
    }
  }
  for (const line of trimmed.split(/\n/)) {
    const idx = line.indexOf("=");
    if (idx > 0) {
      const k = line.slice(0, idx).trim();
      const val = line.slice(idx + 1).trim();
      if (k) out[k] = val;
    }
  }
  return out;
}

export function envToText(env: Record<string, string> | null | undefined): string {
  if (!env) return "";
  return Object.entries(env)
    .map(([k, v]) => `${k}=${v}`)
    .join("\n");
}

export function argsToText(args: string[] | null | undefined): string {
  if (!args || args.length === 0) return "";
  return args
    .map((a) => (/\s/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a))
    .join(" ");
}

export const SEVERITY_ORDER: Record<string, number> = {
  critical: 5,
  high: 4,
  medium: 3,
  low: 2,
  info: 1,
};

export function severityLabel(s: string): string {
  switch (s) {
    case "critical":
      return "Crítica";
    case "high":
      return "Alta";
    case "medium":
      return "Media";
    case "low":
      return "Baja";
    case "info":
      return "Info";
    default:
      return s;
  }
}

export function actionLabel(a: string): string {
  switch (a) {
    case "allow":
      return "Permitir";
    case "redact":
      return "Redactar";
    case "block":
      return "Bloquear";
    case "review":
      return "Revisar";
    case "warn":
      return "Avisar";
    case "deny":
      return "Denegar";
    default:
      return a;
  }
}

export function detectorLabel(d: string): string {
  switch (d) {
    case "secrets":
      return "Secretos";
    case "pii":
      return "Datos personales";
    case "injection":
      return "Inyección";
    case "custom":
      return "Regla propia";
    case "budget":
      return "Presupuesto";
    case "ratelimit":
      return "Límite de tasa";
    case "mcp":
      return "Herramientas MCP";
    default:
      return d;
  }
}
