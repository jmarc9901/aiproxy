// Copia fiel de los tipos del contrato docs/api-contract.md (snake_case tal cual).

export type Severity = "info" | "low" | "medium" | "high" | "critical";
export type PolicyAction = "allow" | "redact" | "block" | "review" | "warn";
export type PolicyMode = "enforce" | "audit";

export interface Finding {
  id: string;
  ts: string;
  request_id: string | null;
  detector: "secrets" | "pii" | "injection" | "custom" | "budget" | "ratelimit" | "mcp" | string;
  category: string | null;
  rule_id: string | null;
  severity: Severity;
  action: PolicyAction;
  message: string;
  location: string | null;
  matched: string | null;
  score: number | null;
}

export interface ApiKey {
  id: string;
  name: string;
  app: string | null;
  key_prefix: string;
  role: "app" | "admin";
  budget_monthly_usd: number | null;
  rate_limit_per_min: number | null;
  allowed_models: string[] | null;
  enabled: boolean;
  expires_at: string | null;
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
}
export interface ApiKeyCreated extends ApiKey {
  secret: string;
}
export interface ApiKeyCreateRequest {
  name: string;
  app?: string | null;
  budget_monthly_usd?: number | null;
  rate_limit_per_min?: number | null;
  allowed_models?: string[] | null;
  expires_at?: string | null;
}

export interface Provider {
  id: string;
  name: string;
  kind: "openai" | "ollama" | "anthropic" | "generic" | string;
  base_url: string;
  enabled: boolean;
  models: string[];
  has_api_key: boolean;
  api_key_hint: string | null;
  created_at: string;
  updated_at: string;
}
export interface ProviderUpsert {
  name: string;
  kind: string;
  base_url: string;
  api_key?: string | null;
  enabled?: boolean;
  models?: string[];
}

export interface RequestSummary {
  id: string;
  ts: string;
  key_id: string | null;
  key_name: string | null;
  app: string | null;
  provider: string | null;
  model: string | null;
  stream: boolean;
  method: string | null;
  path: string | null;
  status_code: number | null;
  latency_ms: number | null;
  prompt_tokens: number | null;
  completion_tokens: number | null;
  total_tokens: number | null;
  cost_usd: number | null;
  decision: PolicyAction;
  blocked: boolean;
  reason: string | null;
  client_ip: string | null;
}
export interface RequestDetail extends RequestSummary {
  request_excerpt: string | null;
  response_excerpt: string | null;
  findings: Finding[];
}

export interface Alert {
  id: string;
  ts: string;
  severity: Severity;
  kind: string;
  title: string;
  message: string;
  request_id: string | null;
  key_id: string | null;
  status: "open" | "resolved";
  resolved_at: string | null;
}
export interface AuditEvent {
  id: string;
  ts: string;
  actor: string;
  action: string;
  target: string | null;
  detail: string | null;
  ip: string | null;
}

export interface McpServer {
  id: string;
  name: string;
  transport: "stdio" | "http" | "sse";
  command: string | null;
  args: string[];
  url: string | null;
  env: Record<string, string>;
  enabled: boolean;
  default_action: PolicyAction;
  created_at: string;
  updated_at: string;
}
export interface McpServerUpsert {
  name: string;
  transport: string;
  command?: string | null;
  args?: string[];
  url?: string | null;
  env?: Record<string, string>;
  enabled?: boolean;
  default_action?: PolicyAction;
}
export interface ToolRule {
  match: string;
  action: PolicyAction;
}
export interface Approval {
  id: string;
  ts: string;
  request_id: string | null;
  key_id: string | null;
  server: string | null;
  tool: string;
  arguments: string | null;
  reason: string | null;
  status: "pending" | "approved" | "denied";
  decided_at: string | null;
  decided_by: string | null;
}

export interface CustomRule {
  id: string;
  description?: string;
  pattern: string;
  action: PolicyAction;
  scope: "request" | "response" | "both";
  severity: Severity;
  enabled?: boolean;
}
export interface PolicyConfig {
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

export interface Overview {
  range: "24h" | "7d" | "30d" | string;
  totals: {
    requests: number;
    blocked: number;
    findings: number;
    tokens_in: number;
    tokens_out: number;
    tokens_total: number;
    cost_usd: number;
    avg_latency_ms: number;
    block_rate: number;
  };
  series: { ts: string; requests: number; blocked: number; tokens: number; cost: number }[];
  models: { model: string; requests: number; tokens: number; cost: number }[];
  detectors: { detector: string; count: number; blocked: number }[];
  recent_findings: Finding[];
}

export interface ListEnvelope<T> {
  items: T[];
  total: number;
  limit?: number;
  offset?: number;
}

export interface SessionInfo {
  authenticated: true;
  role: string;
  version: string;
}

export interface HealthInfo {
  status: string;
  version: string;
  mode: string;
  db: string;
  time: string;
  providers: { name: string; kind: string; enabled: boolean }[];
}

export interface SettingsInfo {
  version: string;
  config_path: string;
  db_path: string;
  data_dir: string;
  dashboard_dir: string;
  admin_token_configured: boolean;
  require_virtual_key: boolean;
}

export interface TestProviderResult {
  ok: boolean;
  latency_ms: number | null;
  message: string;
}

export interface OkResult {
  ok: boolean;
}

export interface RequestQuery {
  limit?: number;
  offset?: number;
  blocked?: string;
  model?: string;
  key_id?: string;
  q?: string;
}

export interface FindingQuery {
  limit?: number;
  detector?: string;
  severity?: string;
}

export interface AuditQuery {
  limit?: number;
}

export interface AlertQuery {
  status?: string;
}

export interface ApprovalQuery {
  status?: string;
}

/** Contrato completo del cliente de API (HTTP y Mock lo implementan). */
export interface ApiClient {
  getHealth(): Promise<HealthInfo>;
  getSession(): Promise<SessionInfo>;
  getOverview(range?: string): Promise<Overview>;
  listRequests(query?: RequestQuery): Promise<ListEnvelope<RequestSummary>>;
  getRequest(id: string): Promise<RequestDetail>;
  listFindings(query?: FindingQuery): Promise<ListEnvelope<Finding>>;
  listKeys(): Promise<ListEnvelope<ApiKey>>;
  createKey(body: ApiKeyCreateRequest): Promise<ApiKeyCreated>;
  revokeKey(id: string): Promise<ApiKey>;
  deleteKey(id: string): Promise<OkResult>;
  listProviders(): Promise<ListEnvelope<Provider>>;
  upsertProvider(id: string | null, body: ProviderUpsert): Promise<Provider>;
  deleteProvider(id: string): Promise<OkResult>;
  testProvider(id: string): Promise<TestProviderResult>;
  getPolicies(): Promise<PolicyConfig>;
  savePolicies(policy: PolicyConfig): Promise<PolicyConfig>;
  listAlerts(query?: AlertQuery): Promise<ListEnvelope<Alert>>;
  resolveAlert(id: string): Promise<Alert>;
  listAudit(query?: AuditQuery): Promise<ListEnvelope<AuditEvent>>;
  listMcpServers(): Promise<ListEnvelope<McpServer>>;
  upsertMcpServer(id: string | null, body: McpServerUpsert): Promise<McpServer>;
  deleteMcpServer(id: string): Promise<OkResult>;
  listApprovals(query?: ApprovalQuery): Promise<ListEnvelope<Approval>>;
  decideApproval(id: string, decision: "approve" | "deny"): Promise<Approval>;
  getSettings(): Promise<SettingsInfo>;
}
