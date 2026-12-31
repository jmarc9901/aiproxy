import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export type BadgeTone =
  | "neutral"
  | "brand"
  | "cyan"
  | "violet"
  | "success"
  | "warning"
  | "danger"
  | "info"
  | "outline";

const tones: Record<BadgeTone, string> = {
  neutral: "border-line bg-surface2 text-muted",
  brand: "border-brand/35 bg-brand/15 text-[#9cc2ff]",
  cyan: "border-brand-cyan/35 bg-brand-cyan/10 text-[#7ce7f5]",
  violet: "border-brand-violet/40 bg-brand-violet/15 text-[#c4b0ff]",
  success: "border-ok/35 bg-ok/12 text-[#5fe3b8]",
  warning: "border-warn/40 bg-warn/12 text-[#ffcf7a]",
  danger: "border-danger/40 bg-danger/12 text-[#ff93a6]",
  info: "border-info/35 bg-info/12 text-[#93ddfd]",
  outline: "border-line bg-transparent text-muted",
};

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  dot?: boolean;
}

export function Badge({ className, tone = "neutral", dot, children, ...props }: BadgeProps) {
  return (
    <span className={cn("chip", tones[tone], className)} {...props}>
      {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />}
      {children}
    </span>
  );
}
