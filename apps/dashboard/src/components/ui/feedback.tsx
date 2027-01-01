import type { ReactNode } from "react";
import { TriangleAlert, Inbox, RefreshCw, Copy, Check, LoaderCircle } from "lucide-react";
import { useState } from "react";
import { cn, copyToClipboard } from "@/lib/utils";
import { Button } from "./button";
import { Dialog } from "./dialog";

/* ---------- Spinner ---------- */
export function Spinner({ size = 18, className }: { size?: number; className?: string }) {
  return <LoaderCircle size={size} className={cn("animate-spin text-brand", className)} aria-hidden />;
}

export function PageLoader({ label = "Cargando…" }: { label?: string }) {
  return (
    <div className="flex min-h-[46vh] flex-col items-center justify-center gap-3 text-muted">
      <Spinner size={28} />
      <p className="text-sm font-medium">{label}</p>
    </div>
  );
}

/* ---------- Esqueletos ---------- */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton rounded-md", className)} aria-hidden />;
}

export function TableSkeleton({ rows = 8, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="space-y-2 p-4" aria-label="Cargando tabla">
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="flex items-center gap-3">
          {Array.from({ length: cols }).map((__, c) => (
            <Skeleton
              key={c}
              className={cn("h-8", c === 0 ? "w-24" : c === cols - 1 ? "w-16" : "flex-1")}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

export function CardsSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
      {Array.from({ length: count }).map((_, i) => (
        <Skeleton key={i} className="h-[104px] rounded-lg" />
      ))}
    </div>
  );
}

/* ---------- Estado vacío ---------- */
export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-2 px-6 py-14 text-center",
        className,
      )}
    >
      <div className="mb-1 flex h-12 w-12 items-center justify-center rounded-xl border border-line bg-surface2 text-muted">
        {icon ?? <Inbox size={22} />}
      </div>
      <h3 className="text-[15px] font-bold text-ink">{title}</h3>
      {description && <p className="max-w-sm text-[13px] leading-5 text-muted">{description}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

/* ---------- Estado de error ---------- */
export function ErrorState({
  error,
  onRetry,
  title = "No se pudo cargar la información",
}: {
  error: unknown;
  onRetry?: () => void;
  title?: string;
}) {
  const message =
    error instanceof Error ? error.message : "Ocurrió un error inesperado al consultar la API.";
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-danger/30 bg-danger/[0.06] px-6 py-12 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-danger/30 bg-danger/10 text-danger">
        <TriangleAlert size={22} />
      </div>
      <h3 className="text-[15px] font-bold text-ink">{title}</h3>
      <p className="max-w-md text-[13px] leading-5 text-muted">{message}</p>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry} className="mt-1">
          <RefreshCw size={14} /> Reintentar
        </Button>
      )}
    </div>
  );
}

/* ---------- Cabecera de página ---------- */
export function PageHeader({
  title,
  description,
  actions,
  icon,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  icon?: ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:mb-6 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <div className="flex items-center gap-2.5">
          {icon && (
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line bg-surface2 text-brand-cyan [&_svg]:size-[18px]">
              {icon}
            </span>
          )}
          <h1 className="truncate text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
            {title}
          </h1>
        </div>
        {description && (
          <div className="mt-1.5 max-w-2xl text-[13px] leading-5 text-muted sm:text-sm">
            {description}
          </div>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/* ---------- Botón copiar ---------- */
export function CopyButton({
  value,
  label = "Copiar",
  copiedLabel = "Copiado",
  size = "sm",
  variant = "outline",
  className,
  iconOnly,
}: {
  value: string;
  label?: string;
  copiedLabel?: string;
  size?: "sm" | "md" | "iconSm";
  variant?: "outline" | "ghost" | "secondary";
  className?: string;
  iconOnly?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      variant={variant}
      size={iconOnly ? "iconSm" : size}
      className={className}
      aria-label={iconOnly ? label : undefined}
      onClick={async () => {
        const ok = await copyToClipboard(value);
        if (ok) {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1600);
        }
      }}
    >
      {copied ? <Check size={14} className="text-ok" /> : <Copy size={14} />}
      {!iconOnly && (copied ? copiedLabel : label)}
    </Button>
  );
}

/* ---------- Diálogo de confirmación ---------- */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = "Confirmar",
  cancelLabel = "Cancelar",
  danger = true,
  loading = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  title: string;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  loading?: boolean;
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="sm"
      title={title}
      description={description}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button
            variant={danger ? "danger" : "primary"}
            disabled={loading}
            onClick={() => void onConfirm()}
          >
            {loading && <Spinner size={15} className="text-white" />}
            {confirmLabel}
          </Button>
        </>
      }
    >
      {typeof description === "string" ? (
        <p className="text-sm leading-6 text-muted">{description}</p>
      ) : (
        description
      )}
    </Dialog>
  );
}

/* ---------- Segmented control ---------- */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  size = "md",
  ariaLabel,
}: {
  options: { value: T; label: ReactNode; title?: string }[];
  value: T;
  onChange: (v: T) => void;
  size?: "sm" | "md";
  ariaLabel?: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className="inline-flex max-w-full items-center gap-0.5 rounded-lg border border-line bg-bg/50 p-0.5"
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            title={o.title}
            onClick={() => onChange(o.value)}
            className={cn(
              "focus-ring inline-flex items-center gap-1.5 whitespace-nowrap rounded-md font-semibold transition-all",
              size === "sm" ? "h-7 px-2.5 text-[12.5px]" : "h-8 px-3.5 text-[13px]",
              active
                ? "bg-brand text-white shadow-[0_4px_14px_-6px_rgba(59,130,246,.9)]"
                : "text-muted hover:bg-surface2 hover:text-ink",
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
