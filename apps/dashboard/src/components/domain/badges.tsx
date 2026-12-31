import {
  KeyRound,
  Fingerprint,
  Bug,
  Regex,
  Wallet,
  Gauge,
  Blocks,
  ShieldAlert,
  type LucideIcon,
} from "lucide-react";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { decisionStyle, detectorColor, severityStyle } from "@/lib/visual";
import { actionLabel, detectorLabel, severityLabel } from "@/lib/utils";
import type { PolicyAction, Severity } from "@/lib/types";

export function DecisionBadge({
  decision,
  blocked,
  withIcon = true,
}: {
  decision: PolicyAction | string | null | undefined;
  blocked?: boolean;
  withIcon?: boolean;
}) {
  const style = decisionStyle(decision);
  const label = blocked && decision === "allow" ? "Bloqueada" : actionLabel(decision ?? "allow");
  return (
    <Badge tone={style.tone as BadgeTone} dot={withIcon}>
      {label}
    </Badge>
  );
}

export function SeverityBadge({
  severity,
  withDot = true,
}: {
  severity: Severity | string;
  withDot?: boolean;
}) {
  const s = severityStyle(severity);
  return (
    <Badge tone={s.tone as BadgeTone} dot={withDot}>
      {severityLabel(severity)}
    </Badge>
  );
}

const DETECTOR_ICONS: Record<string, LucideIcon> = {
  secrets: KeyRound,
  pii: Fingerprint,
  injection: Bug,
  custom: Regex,
  budget: Wallet,
  ratelimit: Gauge,
  mcp: Blocks,
};

export function detectorIcon(detector: string): LucideIcon {
  return DETECTOR_ICONS[detector] ?? ShieldAlert;
}

export function DetectorIcon({
  detector,
  size = 15,
  className,
}: {
  detector: string;
  size?: number;
  className?: string;
}) {
  const Icon = detectorIcon(detector);
  return <Icon size={size} className={className} aria-hidden />;
}

export function DetectorBadge({ detector, index = 0 }: { detector: string; index?: number }) {
  const color = detectorColor(detector, index);
  const Icon = detectorIcon(detector);
  return (
    <span
      className="chip border-line bg-surface2 text-ink/85"
      style={{ borderColor: `${color}55`, background: `${color}14` }}
    >
      <Icon size={12.5} style={{ color }} />
      {detectorLabel(detector)}
    </span>
  );
}
