import { useEffect, useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ShieldCheck, KeyRound, FlaskConical, TriangleAlert, ArrowRight, Sun, Moon, Lock } from "lucide-react";
import { useApi } from "@/lib/client";
import { useTheme } from "@/lib/hooks";
import { ApiError } from "@/lib/api";
import { Mark, Wordmark } from "@/components/Brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/feedback";

export default function LoginPage() {
  const { status, loginWithToken, enterDemo } = useApi();
  const { theme, toggle } = useTheme();
  const navigate = useNavigate();
  const location = useLocation() as { state?: { from?: string } };
  const [token, setToken] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const from = location.state?.from && location.state.from !== "/login" ? location.state.from : "/";

  useEffect(() => {
    if (status === "authed" || status === "demo") navigate(from, { replace: true });
  }, [status, navigate, from]);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!token.trim()) {
      setError("Introduce el token de administrador que configuraste en AIProxy.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await loginWithToken(token);
      navigate(from, { replace: true });
    } catch (err) {
      if (err instanceof ApiError && err.status === 0) {
        setError(
          "No se puede contactar con el servidor (127.0.0.1:8080). Arranca AIProxy o entra en modo demo para explorar la consola.",
        );
      } else if (err instanceof ApiError && err.status === 401) {
        setError("Token no válido. Revisa el valor de admin_token en config/aiproxy.yaml o la variable AIPROXY_ADMIN_TOKEN.");
      } else {
        setError(err instanceof Error ? err.message : "No se pudo validar el token.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  const onDemo = () => {
    enterDemo();
    navigate("/", { replace: true });
  };

  return (
    <div className="app-shell-bg relative flex min-h-dvh flex-col">
      <div className="absolute right-4 top-4 sm:right-6 sm:top-6">
        <button
          type="button"
          onClick={toggle}
          aria-label="Cambiar tema"
          className="focus-ring inline-flex h-10 w-10 items-center justify-center rounded-lg border border-line bg-surface/80 text-muted backdrop-blur transition-colors hover:text-ink"
        >
          {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
        </button>
      </div>

      <div className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-[430px] animate-slide-up">
          <div className="mb-7 flex flex-col items-center text-center">
            <div className="relative mb-4">
              <div className="absolute inset-0 -z-10 rounded-2xl bg-brand/30 blur-2xl" aria-hidden />
              <Mark size={64} />
            </div>
            <div className="flex items-baseline gap-2">
              <Wordmark className="text-3xl" />
            </div>
            <p className="mt-2.5 max-w-[340px] text-sm leading-6 text-muted">
              La consola de seguridad local para toda tu IA. Inspecciona, gobierna y audita cada
              petición a tus modelos.
            </p>
          </div>

          <div className="card p-5 shadow-pop sm:p-7">
            <div className="mb-5 flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand/15 text-brand">
                <Lock size={17} />
              </span>
              <div>
                <h1 className="text-base font-bold text-ink">Conectar con AIProxy</h1>
                <p className="text-[12.5px] text-muted">Autenticación de administrador</p>
              </div>
            </div>

            <form onSubmit={onSubmit} className="space-y-4" noValidate>
              <div>
                <Label htmlFor="admin-token">Token de administrador</Label>
                <div className="relative">
                  <KeyRound
                    size={15}
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted"
                  />
                  <Input
                    id="admin-token"
                    type="password"
                    autoComplete="current-password"
                    placeholder="Pega tu admin_token"
                    value={token}
                    onChange={(e) => setToken(e.target.value)}
                    className="pl-9 font-mono"
                    aria-invalid={!!error}
                    aria-describedby={error ? "login-error" : undefined}
                  />
                </div>
              </div>

              {error && (
                <div
                  id="login-error"
                  role="alert"
                  className="flex items-start gap-2.5 rounded-md border border-danger/35 bg-danger/10 p-3 text-[12.5px] leading-5 text-[#ffc2cd]"
                >
                  <TriangleAlert size={16} className="mt-0.5 shrink-0 text-danger" />
                  <span>{error}</span>
                </div>
              )}

              <Button type="submit" size="lg" className="w-full" disabled={submitting}>
                {submitting ? (
                  <>
                    <Spinner size={17} className="text-white" /> Validando…
                  </>
                ) : (
                  <>
                    <ShieldCheck size={17} /> Conectar
                    <ArrowRight size={16} className="opacity-80" />
                  </>
                )}
              </Button>
            </form>

            <div className="my-5 flex items-center gap-3 text-[11px] font-bold uppercase tracking-[0.14em] text-muted/70">
              <span className="h-px flex-1 bg-line" />o<span className="h-px flex-1 bg-line" />
            </div>

            <Button variant="secondary" size="lg" className="w-full" onClick={onDemo}>
              <FlaskConical size={17} className="text-brand-violet" />
              Entrar en modo demo
            </Button>
            <p className="mt-3 text-center text-[11.5px] leading-5 text-muted">
              El modo demo usa datos ficticios en tu navegador y no necesita backend.
            </p>
          </div>

          <p className="mt-6 text-center text-[11.5px] leading-5 text-muted">
            AIProxy se ejecuta localmente. Tus claves y datos no salen de tu máquina salvo a los
            proveedores que tú configuras.
          </p>
          <p className="mt-3 text-center text-[11px] font-medium leading-5 text-muted/80">
            Hecho en Santiago de Cuba 🇨🇺 · Juan Marcos Bravo Medina — <span className="font-mono">JMarc</span>
          </p>
        </div>
      </div>
    </div>
  );
}
