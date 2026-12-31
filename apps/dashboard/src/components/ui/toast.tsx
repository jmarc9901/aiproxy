import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, AlertTriangle, Info, XCircle, X } from "lucide-react";
import { cn } from "@/lib/utils";

type ToastKind = "success" | "error" | "info" | "warning";
interface Toast {
  id: number;
  kind: ToastKind;
  title: string;
  description?: string;
}

interface ToastApi {
  toast: (t: Omit<Toast, "id">) => void;
  success: (title: string, description?: string) => void;
  error: (title: string, description?: string) => void;
  info: (title: string, description?: string) => void;
  warning: (title: string, description?: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

const ICONS: Record<ToastKind, ReactNode> = {
  success: <CheckCircle2 size={18} className="text-ok" />,
  error: <XCircle size={18} className="text-danger" />,
  warning: <AlertTriangle size={18} className="text-warn" />,
  info: <Info size={18} className="text-info" />,
};

const ACCENT: Record<ToastKind, string> = {
  success: "before:bg-ok",
  error: "before:bg-danger",
  warning: "before:bg-warn",
  info: "before:bg-info",
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const idRef = useRef(0);

  const dismiss = useCallback((id: number) => {
    setToasts((list) => list.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback(
    (t: Omit<Toast, "id">) => {
      const id = ++idRef.current;
      setToasts((list) => [...list.slice(-3), { ...t, id }]);
      window.setTimeout(() => dismiss(id), t.kind === "error" ? 6500 : 4200);
    },
    [dismiss],
  );

  const api: ToastApi = {
    toast,
    success: (title, description) => toast({ kind: "success", title, description }),
    error: (title, description) => toast({ kind: "error", title, description }),
    info: (title, description) => toast({ kind: "info", title, description }),
    warning: (title, description) => toast({ kind: "warning", title, description }),
  };

  return (
    <ToastContext.Provider value={api}>
      {children}
      {createPortal(
        <div
          aria-live="polite"
          aria-atomic="false"
          className="pointer-events-none fixed inset-x-3 bottom-3 z-[100] flex flex-col-reverse items-stretch gap-2 sm:inset-x-auto sm:bottom-4 sm:right-4 sm:w-[380px] sm:flex-col"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              role={t.kind === "error" ? "alert" : "status"}
              className={cn(
                "pointer-events-auto relative flex items-start gap-3 overflow-hidden rounded-lg border border-line bg-surface/95 p-3.5 pl-4 shadow-pop backdrop-blur animate-slide-up",
                "before:absolute before:inset-y-0 before:left-0 before:w-[3px] before:content-['']",
                ACCENT[t.kind],
              )}
            >
              <span className="mt-0.5 shrink-0">{ICONS[t.kind]}</span>
              <div className="min-w-0 flex-1">
                <p className="text-[13.5px] font-bold leading-5 text-ink">{t.title}</p>
                {t.description && (
                  <p className="mt-0.5 break-words text-[12.5px] leading-5 text-muted">
                    {t.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                aria-label="Cerrar aviso"
                onClick={() => dismiss(t.id)}
                className="focus-ring -mr-1 -mt-1 shrink-0 rounded p-1 text-muted hover:bg-surface2 hover:text-ink"
              >
                <X size={15} />
              </button>
            </div>
          ))}
        </div>,
        document.body,
      )}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast debe usarse dentro de ToastProvider");
  return ctx;
}
