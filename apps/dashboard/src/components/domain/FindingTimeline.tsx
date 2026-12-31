import { MapPin, ScanText } from "lucide-react";
import type { Finding } from "@/lib/types";
import { cn, formatDateTimeFull } from "@/lib/utils";
import { DetectorIcon, SeverityBadge } from "./badges";
import { detectorColor } from "@/lib/visual";

export function FindingTimeline({ findings, emptyText }: { findings: Finding[]; emptyText?: string }) {
  if (!findings || findings.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-line bg-bg/30 px-4 py-10 text-center">
        <ScanText size={22} className="text-muted" />
        <p className="text-[13px] font-medium text-muted">
          {emptyText ?? "Sin hallazgos: la inspección no detectó riesgos en esta interacción."}
        </p>
      </div>
    );
  }

  return (
    <ol className="relative space-y-3 before:absolute before:bottom-2 before:left-[15px] before:top-2 before:w-px before:bg-line">
      {findings.map((f) => {
        const color = detectorColor(f.detector);
        return (
          <li key={f.id} className="relative flex gap-3 pl-0">
            <span
              className="z-10 mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border bg-surface"
              style={{ borderColor: `${color}66`, color }}
            >
              <DetectorIcon detector={f.detector} size={15} />
            </span>
            <div className="min-w-0 flex-1 rounded-lg border border-line bg-bg/40 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[13px] font-bold text-ink">{f.message}</span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <SeverityBadge severity={f.severity} />
                <span
                  className="chip border-line bg-surface2 font-mono text-[10.5px]"
                  style={{ color }}
                >
                  {f.detector}
                  {f.rule_id ? ` · ${f.rule_id}` : ""}
                </span>
                {f.score !== null && f.score !== undefined && (
                  <span className="chip border-line bg-surface2 font-mono text-[10.5px] text-muted">
                    score {f.score.toFixed(2)}
                  </span>
                )}
              </div>
              {f.location && (
                <p className="mt-2 flex items-center gap-1.5 text-[11.5px] text-muted">
                  <MapPin size={12.5} className="shrink-0" />
                  <span className="font-mono">{f.location}</span>
                </p>
              )}
              {f.matched && (
                <p className="mt-1.5">
                  <code
                    className={cn(
                      "inline-block max-w-full break-all rounded border border-line bg-[#070B16] px-2 py-1 font-mono text-[11.5px] text-[#ffb4c0]",
                    )}
                  >
                    {f.matched}
                  </code>
                </p>
              )}
              <p className="mt-2 text-[10.5px] text-muted/70">{formatDateTimeFull(f.ts)}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
