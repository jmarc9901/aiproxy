import type { PolicyAction, Severity } from "./types";

export const DECISION_STYLE: Record<
  string,
  { label: string; tone: "success" | "warning" | "danger" | "info" | "brand" | "neutral"; color: string }
> = {
  allow: { label: "Permitida", tone: "success", color: "#10B981" },
  redact: { label: "Redactada", tone: "warning", color: "#F59E0B" },
  block: { label: "Bloqueada", tone: "danger", color: "#F43F5E" },
  review: { label: "Revisión", tone: "brand", color: "#3B82F6" },
  warn: { label: "Aviso", tone: "warning", color: "#F59E0B" },
  deny: { label: "Denegada", tone: "danger", color: "#F43F5E" },
};

export function decisionStyle(d: PolicyAction | string | null | undefined) {
  return (d && DECISION_STYLE[d]) || { label: d ?? "—", tone: "neutral" as const, color: "#93A0C4" };
}

export const SEVERITY_STYLE: Record<
  Severity | string,
  { label: string; tone: "danger" | "warning" | "info" | "neutral" | "brand"; color: string }
> = {
  critical: { label: "Crítica", tone: "danger", color: "#F43F5E" },
  high: { label: "Alta", tone: "danger", color: "#FB7185" },
  medium: { label: "Media", tone: "warning", color: "#F59E0B" },
  low: { label: "Baja", tone: "info", color: "#38BDF8" },
  info: { label: "Info", tone: "neutral", color: "#93A0C4" },
};

export function severityStyle(s: string) {
  return SEVERITY_STYLE[s] ?? { label: s, tone: "neutral" as const, color: "#93A0C4" };
}

export const DETECTOR_COLORS: Record<string, string> = {
  secrets: "#F43F5E",
  pii: "#F59E0B",
  injection: "#8B5CF6",
  custom: "#22D3EE",
  budget: "#3B82F6",
  ratelimit: "#38BDF8",
  mcp: "#10B981",
};

export const DETECTOR_PALETTE = ["#3B82F6", "#22D3EE", "#8B5CF6", "#10B981", "#F59E0B", "#F43F5E", "#38BDF8", "#A78BFA"];

export function detectorColor(d: string, index = 0): string {
  return DETECTOR_COLORS[d] ?? DETECTOR_PALETTE[index % DETECTOR_PALETTE.length];
}

export const KIND_STYLE: Record<string, { tone: "brand" | "success" | "violet" | "cyan" | "neutral"; label: string }> = {
  openai: { tone: "success", label: "OpenAI" },
  ollama: { tone: "cyan", label: "Ollama" },
  anthropic: { tone: "violet", label: "Anthropic" },
  generic: { tone: "neutral", label: "Genérico" },
};
