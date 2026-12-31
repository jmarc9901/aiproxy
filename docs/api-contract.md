# AIProxy · Contrato de la API (v1)

Fuente de verdad para el backend (`src/httpapi`) y el dashboard (`apps/dashboard`).

- La API de gestión vive bajo `/api/v1` y usa **JSON con `snake_case`**.
- La API proxy compatible con OpenAI vive bajo `/v1` y conserva los formatos oficiales (también `snake_case`).
- Autenticación de gestión: `Authorization: Bearer <admin_token>` (también acepta `x-admin-token`).
- Autenticación proxy: `Authorization: Bearer <virtual_key>`; el `admin_token` también funciona como clave maestra.
- Todas las fechas son cadenas RFC3339 en UTC (`2026-12-31T18:00:00Z`).
- Los campos opcionales pueden ser `null` o estar ausentes; el frontend debe tolerar ambos casos.

## 1. Tipos compartidos

```ts
type Severity = "info" | "low" | "medium" | "high" | "critical";
type PolicyAction = "allow" | "redact" | "block" | "review" | "warn";
type PolicyMode = "enforce" | "audit";

interface Finding {
  id: string; ts: string; request_id: string | null;
  detector: "secrets" | "pii" | "injection" | "custom" | "budget" | "ratelimit" | "mcp" | string;
  category: string | null; rule_id: string | null;
  severity: Severity; action: PolicyAction;
  message: string; location: string | null;
  matched: string | null; score: number | null;
}

interface ApiKey {
  id: string; name: string; app: string | null;
  key_prefix: string; role: "app" | "admin";
  budget_monthly_usd: number | null; rate_limit_per_min: number | null;
  allowed_models: string[] | null; enabled: boolean;
  expires_at: string | null; created_at: string;
  last_used_at: string | null; revoked_at: string | null;
}
interface ApiKeyCreated extends ApiKey { secret: string }
interface ApiKeyCreateRequest {
  name: string; app?: string | null;
  budget_monthly_usd?: number | null; rate_limit_per_min?: number | null;
  allowed_models?: string[] | null; expires_at?: string | null;
}

interface Provider {
  id: string; name: string; kind: "openai" | "ollama" | "anthropic" | "generic" | string;
  base_url: string; enabled: boolean; models: string[];
  has_api_key: boolean; api_key_hint: string | null;
  created_at: string; updated_at: string;
}
interface ProviderUpsert {
  name: string; kind: string; base_url: string;
  api_key?: string | null; enabled?: boolean; models?: string[];
}

interface RequestSummary {
  id: string; ts: string; key_id: string | null; key_name: string | null;
  app: string | null; provider: string | null; model: string | null;
  stream: boolean; method: string | null; path: string | null;
  status_code: number | null; latency_ms: number | null;
  prompt_tokens: number | null; completion_tokens: number | null; total_tokens: number | null;
  cost_usd: number | null; decision: PolicyAction; blocked: boolean;
  reason: string | null; client_ip: string | null;
}
interface RequestDetail extends RequestSummary {
  request_excerpt: string | null; response_excerpt: string | null;
  findings: Finding[];
}

interface Alert {
  id: string; ts: string; severity: Severity; kind: string;
  title: string; message: string; request_id: string | null; key_id: string | null;
  status: "open" | "resolved"; resolved_at: string | null;
}
interface AuditEvent {
  id: string; ts: string; actor: string; action: string;
  target: string | null; detail: string | null; ip: string | null;
}

interface McpServer {
  id: string; name: string; transport: "stdio" | "http" | "sse";
  command: string | null; args: string[]; url: string | null;
  env: Record<string, string>; enabled: boolean; default_action: PolicyAction;
  created_at: string; updated_at: string;
}
interface McpServerUpsert {
  name: string; transport: string; command?: string | null;
  args?: string[]; url?: string | null; env?: Record<string, string>;
  enabled?: boolean; default_action?: PolicyAction;
}
interface ToolRule { match: string; action: PolicyAction }
interface Approval {
  id: string; ts: string; request_id: string | null; key_id: string | null;
  server: string | null; tool: string; arguments: string | null; reason: string | null;
  status: "pending" | "approved" | "denied";
  decided_at: string | null; decided_by: string | null;
}

interface CustomRule {
  id: string; description?: string; pattern: string;
  action: PolicyAction; scope: "request" | "response" | "both";
  severity: Severity; enabled?: boolean;
}
interface PolicyConfig {
  mode: PolicyMode;
  scan_responses: boolean;
  secrets: { enabled: boolean; action: PolicyAction };
  pii: { enabled: boolean; action: PolicyAction; entities: string[] };
  injection: { enabled: boolean; action: PolicyAction; threshold: number };
  custom_rules: CustomRule[];
  budget: { default_monthly_usd: number | null; on_exceed: "block" | "warn"; alert_at: number[] };
  rate_limit: { default_rpm: number };
  mcp: { enabled: boolean; default_action: PolicyAction; tool_rules: ToolRule[] };
}

interface Overview {
  range: "24h" | "7d" | "30d" | string;
  totals: {
    requests: number; blocked: number; findings: number;
    tokens_in: number; tokens_out: number; tokens_total: number;
    cost_usd: number; avg_latency_ms: number; block_rate: number;
  };
  series: { ts: string; requests: number; blocked: number; tokens: number; cost: number }[];
  models: { model: string; requests: number; tokens: number; cost: number }[];
  detectors: { detector: string; count: number; blocked: number }[];
  recent_findings: Finding[];
}

interface ListEnvelope<T> { items: T[]; total: number; limit?: number; offset?: number }
```

## 2. Endpoints de gestión

| Método | Ruta | Notas |
|---|---|---|
| GET | `/api/v1/health` | Público. `{status, version, mode, db, time, providers:[{name,kind,enabled}]}` |
| GET | `/api/v1/session` | Valida el token: `{authenticated:true, role:"admin", version}` |
| GET | `/api/v1/stats/overview?range=24h` | `Overview` |
| GET | `/api/v1/requests?limit=50&offset=0&blocked=&model=&key_id=&q=` | `ListEnvelope<RequestSummary>` |
| GET | `/api/v1/requests/{id}` | `RequestDetail` (404 si no existe) |
| GET | `/api/v1/findings?limit=100&detector=&severity=` | `ListEnvelope<Finding>` |
| GET | `/api/v1/keys` | `ListEnvelope<ApiKey>` |
| POST | `/api/v1/keys` | body `ApiKeyCreateRequest` → `ApiKeyCreated` (el `secret` solo se devuelve aquí) |
| POST | `/api/v1/keys/{id}/revoke` | → `ApiKey` |
| DELETE | `/api/v1/keys/{id}` | → `{ok:true}` |
| GET | `/api/v1/providers` | `ListEnvelope<Provider>` |
| POST | `/api/v1/providers` | `ProviderUpsert` → `Provider` |
| PUT | `/api/v1/providers/{id}` | `ProviderUpsert` → `Provider` |
| DELETE | `/api/v1/providers/{id}` | → `{ok:true}` |
| POST | `/api/v1/providers/{id}/test` | → `{ok:boolean, latency_ms:number|null, message:string}` |
| GET | `/api/v1/policies` | `PolicyConfig` |
| PUT | `/api/v1/policies` | `PolicyConfig` → `PolicyConfig` (valida regex; 400 con detalle) |
| GET | `/api/v1/alerts?status=open` | `ListEnvelope<Alert>` |
| POST | `/api/v1/alerts/{id}/resolve` | → `Alert` |
| GET | `/api/v1/audit?limit=100` | `ListEnvelope<AuditEvent>` |
| GET | `/api/v1/mcp/servers` | `ListEnvelope<McpServer>` |
| POST | `/api/v1/mcp/servers` | `McpServerUpsert` → `McpServer` |
| PUT | `/api/v1/mcp/servers/{id}` | `McpServerUpsert` → `McpServer` |
| DELETE | `/api/v1/mcp/servers/{id}` | → `{ok:true}` |
| GET | `/api/v1/mcp/approvals?status=pending` | `ListEnvelope<Approval>` |
| POST | `/api/v1/mcp/approvals/{id}/approve` | → `Approval` |
| POST | `/api/v1/mcp/approvals/{id}/deny` | → `Approval` |
| GET | `/api/v1/settings` | `{version, config_path, db_path, data_dir, dashboard_dir, admin_token_configured:boolean, require_virtual_key:boolean}` |

## 3. Endpoints proxy (compatibles con OpenAI)

| Método | Ruta | Comportamiento |
|---|---|---|
| GET | `/v1/models` | Lista modelos de los proveedores habilitados (agregada). |
| POST | `/v1/chat/completions` | Inspección → política → enrutado → reenvío (streaming SSE soportado). |
| POST | `/v1/embeddings` | Reenvío directo con registro mínimo. |
| GET | `/healthz` | `{status:"ok"}` para contenedores. |

Cabeceras de respuesta añadidas por AIProxy:

- `x-aiproxy-request-id`: id del registro.
- `x-aiproxy-decision`: `allow` | `redact` | `block`.
- `x-aiproxy-provider`: proveedor seleccionado.

### Formato de error de política (HTTP 403 / 429)

```json
{
  "error": {
    "message": "Bloqueado por la política de AIProxy: ...",
    "type": "aiproxy_policy_error",
    "code": "policy_blocked",
    "findings": [ { "detector": "secrets", "rule_id": "openai_key", "severity": "critical", "message": "...", "location": "messages[1].content" } ]
  },
  "aiproxy": { "decision": "block", "request_id": "..." }
}
```

Códigos: `policy_blocked` (403), `approval_required` (403), `budget_exceeded` (429), `rate_limited` (429), `unauthorized` (401), `no_provider` (503).

## 4. Reglas de comportamiento para el frontend

1. El token admin se guarda en `localStorage` bajo `aiproxy.token` y se envía como `Authorization: Bearer …`.
2. Si una petición de gestión devuelve 401, mostrar la pantalla de acceso.
3. Las listas usan sobres `{items,total}`; los detalles son objetos planos.
4. Los booleanos de la API son reales (no 0/1).
5. El dashboard debe funcionar en modo demo sin backend: variable `VITE_USE_MOCK=true` (o botón «Entrar en modo demo» en la pantalla de acceso) usando datos ficticios coherentes con estos tipos.
6. El cliente Vite proxía `/api` y `/v1` a `http://127.0.0.1:8080` en desarrollo.
