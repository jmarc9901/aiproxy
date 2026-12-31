import type {
  Alert,
  AlertQuery,
  ApiClient,
  ApiKey,
  ApiKeyCreateRequest,
  ApiKeyCreated,
  Approval,
  ApprovalQuery,
  AuditEvent,
  AuditQuery,
  Finding,
  FindingQuery,
  HealthInfo,
  ListEnvelope,
  McpServer,
  McpServerUpsert,
  OkResult,
  Overview,
  PolicyConfig,
  Provider,
  ProviderUpsert,
  RequestDetail,
  RequestQuery,
  RequestSummary,
  SessionInfo,
  SettingsInfo,
  TestProviderResult,
} from "./types";

export const TOKEN_KEY = "aiproxy.token";
export const DEMO_KEY = "aiproxy.demo";

export class ApiError extends Error {
  status: number;
  body: unknown;
  constructor(status: number, body: unknown, message?: string) {
    super(message ?? extractMessage(body) ?? `Error de API (${status})`);
    this.name = "ApiError";
    this.status = status;
    this.body = body;
  }
}

function extractMessage(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  if (typeof b.message === "string") return b.message;
  const err = b.error as Record<string, unknown> | undefined;
  if (err && typeof err.message === "string") return err.message;
  return null;
}

type UnauthorizedHandler = () => void;
let unauthorizedHandler: UnauthorizedHandler | null = null;

/** El proveedor de sesión registra qué hacer ante un 401 (volver a login). */
export function setUnauthorizedHandler(fn: UnauthorizedHandler | null) {
  unauthorizedHandler = fn;
}

const BASE = (import.meta.env.VITE_API_BASE ?? "").replace(/\/$/, "");

function buildQuery(query?: object): string {
  if (!query) return "";
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query as Record<string, unknown>)) {
    if (v === undefined || v === null || v === "") continue;
    params.append(k, String(v));
  }
  const s = params.toString();
  return s ? `?${s}` : "";
}

export class HttpApi implements ApiClient {
  private token: string | null;

  constructor(token: string | null) {
    this.token = token;
  }

  setToken(token: string | null) {
    this.token = token;
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (this.token) headers.Authorization = `Bearer ${this.token}`;

    let res: Response;
    try {
      res = await fetch(`${BASE}${path}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch (e) {
      throw new ApiError(0, null, "No se pudo conectar con el servidor de AIProxy. ¿Está arrancado en el puerto 8080?");
    }

    if (res.status === 401) {
      unauthorizedHandler?.();
      let parsed: unknown = null;
      try {
        parsed = await res.json();
      } catch {
        /* sin cuerpo */
      }
      throw new ApiError(401, parsed, "Token de administrador no válido o sesión caducada.");
    }

    const text = await res.text();
    let parsed: unknown = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = text;
      }
    }

    if (!res.ok) {
      throw new ApiError(res.status, parsed);
    }
    return parsed as T;
  }

  getHealth() {
    return this.request<HealthInfo>("GET", "/api/v1/health");
  }
  getSession() {
    return this.request<SessionInfo>("GET", "/api/v1/session");
  }
  getOverview(range = "24h") {
    return this.request<Overview>("GET", `/api/v1/stats/overview${buildQuery({ range })}`);
  }
  listRequests(query?: RequestQuery) {
    return this.request<ListEnvelope<RequestSummary>>(
      "GET",
      `/api/v1/requests${buildQuery(query as Record<string, unknown>)}`,
    );
  }
  getRequest(id: string) {
    return this.request<RequestDetail>("GET", `/api/v1/requests/${encodeURIComponent(id)}`);
  }
  listFindings(query?: FindingQuery) {
    return this.request<ListEnvelope<Finding>>(
      "GET",
      `/api/v1/findings${buildQuery(query as Record<string, unknown>)}`,
    );
  }
  listKeys() {
    return this.request<ListEnvelope<ApiKey>>("GET", "/api/v1/keys");
  }
  createKey(body: ApiKeyCreateRequest) {
    return this.request<ApiKeyCreated>("POST", "/api/v1/keys", body);
  }
  revokeKey(id: string) {
    return this.request<ApiKey>("POST", `/api/v1/keys/${encodeURIComponent(id)}/revoke`);
  }
  deleteKey(id: string) {
    return this.request<OkResult>("DELETE", `/api/v1/keys/${encodeURIComponent(id)}`);
  }
  listProviders() {
    return this.request<ListEnvelope<Provider>>("GET", "/api/v1/providers");
  }
  upsertProvider(id: string | null, body: ProviderUpsert) {
    if (id) return this.request<Provider>("PUT", `/api/v1/providers/${encodeURIComponent(id)}`, body);
    return this.request<Provider>("POST", "/api/v1/providers", body);
  }
  deleteProvider(id: string) {
    return this.request<OkResult>("DELETE", `/api/v1/providers/${encodeURIComponent(id)}`);
  }
  testProvider(id: string) {
    return this.request<TestProviderResult>("POST", `/api/v1/providers/${encodeURIComponent(id)}/test`);
  }
  getPolicies() {
    return this.request<PolicyConfig>("GET", "/api/v1/policies");
  }
  savePolicies(policy: PolicyConfig) {
    return this.request<PolicyConfig>("PUT", "/api/v1/policies", policy);
  }
  listAlerts(query?: AlertQuery) {
    return this.request<ListEnvelope<Alert>>(
      "GET",
      `/api/v1/alerts${buildQuery(query as Record<string, unknown>)}`,
    );
  }
  resolveAlert(id: string) {
    return this.request<Alert>("POST", `/api/v1/alerts/${encodeURIComponent(id)}/resolve`);
  }
  listAudit(query?: AuditQuery) {
    return this.request<ListEnvelope<AuditEvent>>(
      "GET",
      `/api/v1/audit${buildQuery(query as Record<string, unknown>)}`,
    );
  }
  listMcpServers() {
    return this.request<ListEnvelope<McpServer>>("GET", "/api/v1/mcp/servers");
  }
  upsertMcpServer(id: string | null, body: McpServerUpsert) {
    if (id)
      return this.request<McpServer>("PUT", `/api/v1/mcp/servers/${encodeURIComponent(id)}`, body);
    return this.request<McpServer>("POST", "/api/v1/mcp/servers", body);
  }
  deleteMcpServer(id: string) {
    return this.request<OkResult>("DELETE", `/api/v1/mcp/servers/${encodeURIComponent(id)}`);
  }
  listApprovals(query?: ApprovalQuery) {
    return this.request<ListEnvelope<Approval>>(
      "GET",
      `/api/v1/mcp/approvals${buildQuery(query as Record<string, unknown>)}`,
    );
  }
  decideApproval(id: string, decision: "approve" | "deny") {
    return this.request<Approval>(
      "POST",
      `/api/v1/mcp/approvals/${encodeURIComponent(id)}/${decision}`,
    );
  }
  getSettings() {
    return this.request<SettingsInfo>("GET", "/api/v1/settings");
  }
}
