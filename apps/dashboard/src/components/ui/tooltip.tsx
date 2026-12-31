import { useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Tooltip sencillo por CSS (sin portal), suficiente para iconos de tabla. */
const SIDE_CLASSES: Record<NonNullable<TooltipProps["side"]>, string> = {
  top: "bottom-[calc(100%_+_6px)] left-1/2 -translate-x-1/2",
  bottom: "top-[calc(100%_+_6px)] left-1/2 -translate-x-1/2",
  right: "left-[calc(100%_+_8px)] top-1/2 -translate-y-1/2",
};

interface TooltipProps {
  label: ReactNode;
  children: ReactNode;
  side?: "top" | "bottom" | "right";
  className?: string;
}

export function Tooltip({ label, children, side = "top", className }: TooltipProps) {
  const [show, setShow] = useState(false);
  return (
    <span
      className="relative inline-flex"
      onMouseEnter={() => setShow(true)}
      onMouseLeave={() => setShow(false)}
      onFocus={() => setShow(true)}
      onBlur={() => setShow(false)}
    >
      {children}
      {show && (
        <span
          role="tooltip"
          className={cn(
            "pointer-events-none absolute z-[90] w-max max-w-[240px] rounded-md border border-line bg-[#0b1120] px-2 py-1 text-[11.5px] font-medium leading-4 text-[#dbe6ff] shadow-pop animate-fade-in",
            SIDE_CLASSES[side],
            className,
          )}
        >
          {label}
        </span>
      )}
    </span>
  );
}
