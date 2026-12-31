import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { HttpApi, TOKEN_KEY, DEMO_KEY, setUnauthorizedHandler } from "./api";
import { MockApi } from "./mock";
import type { ApiClient, SessionInfo } from "./types";

type AuthStatus = "loading" | "authed" | "demo" | "anon";

interface ApiContextValue {
  api: ApiClient;
  status: AuthStatus;
  token: string | null;
  session: SessionInfo | null;
  demo: boolean;
  loginWithToken: (token: string) => Promise<SessionInfo>;
  enterDemo: () => void;
  logout: () => void;
}

const ApiContext = createContext<ApiContextValue | null>(null);

function isDemoForced(): boolean {
  if (import.meta.env.VITE_USE_MOCK === "true") return true;
  try {
    if (sessionStorage.getItem(DEMO_KEY) === "1") return true;
    // Permite enlazar directamente al modo demo con `?demo=1` (y lo persiste
    // en la sesión para que la navegación por rutas no lo pierda).
    if (new URLSearchParams(window.location.search).get("demo") === "1") {
      sessionStorage.setItem(DEMO_KEY, "1");
      return true;
    }
  } catch {
    /* almacenamiento no disponible */
  }
  return false;
}

export function ApiProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  });
  const [demo, setDemo] = useState<boolean>(() => isDemoForced());
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [status, setStatus] = useState<AuthStatus>("loading");

  const httpRef = useRef<HttpApi | null>(null);
  if (!httpRef.current) httpRef.current = new HttpApi(token);
  const mockRef = useRef<MockApi | null>(null);
  if (!mockRef.current) mockRef.current = new MockApi();

  // El cliente activo: mock si el modo demo está activo; si no, HTTP.
  const api: ApiClient = useMemo(() => {
    if (demo) return mockRef.current!;
    httpRef.current!.setToken(token);
    return httpRef.current!;
  }, [demo, token]);

  const logout = useCallback(() => {
    try {
      localStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(DEMO_KEY);
    } catch {
      /* almacenamiento no disponible */
    }
    setToken(null);
    setDemo(false);
    setSession(null);
    setStatus("anon");
  }, []);

  // Ante un 401 de cualquier llamada HTTP, volver al estado anónimo.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      try {
        localStorage.removeItem(TOKEN_KEY);
      } catch {
        /* noop */
      }
      setToken(null);
      setSession(null);
      setStatus("anon");
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  // Validación inicial de sesión.
  useEffect(() => {
    let cancelled = false;
    async function bootstrap() {
      if (demo) {
        try {
          const s = await mockRef.current!.getSession();
          if (!cancelled) {
            setSession(s);
            setStatus("demo");
          }
        } catch {
          if (!cancelled) setStatus("anon");
        }
        return;
      }
      if (!token) {
        setStatus("anon");
        return;
      }
      try {
        const s = await httpRef.current!.getSession();
        if (!cancelled) {
          setSession(s);
          setStatus("authed");
        }
      } catch {
        if (!cancelled) {
          setSession(null);
          setStatus("anon");
        }
      }
    }
    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, [demo, token]);

  const loginWithToken = useCallback(async (newToken: string) => {
    const clean = newToken.trim();
    const client = new HttpApi(clean);
    const s = await client.getSession();
    try {
      localStorage.setItem(TOKEN_KEY, clean);
      sessionStorage.removeItem(DEMO_KEY);
    } catch {
      /* noop */
    }
    httpRef.current = client;
    setToken(clean);
    setDemo(false);
    setSession(s);
    setStatus("authed");
    return s;
  }, []);

  const enterDemo = useCallback(() => {
    try {
      sessionStorage.setItem(DEMO_KEY, "1");
    } catch {
      /* noop */
    }
    setDemo(true);
  }, []);

  const value = useMemo<ApiContextValue>(
    () => ({ api, status, token, session, demo, loginWithToken, enterDemo, logout }),
    [api, status, token, session, demo, loginWithToken, enterDemo, logout],
  );

  return <ApiContext.Provider value={value}>{children}</ApiContext.Provider>;
}

export function useApi(): ApiContextValue {
  const ctx = useContext(ApiContext);
  if (!ctx) throw new Error("useApi debe usarse dentro de <ApiProvider>");
  return ctx;
}
