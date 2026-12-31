-- AIProxy · esquema inicial (v1)
-- SQLite, local-first. Todas las fechas se guardan como texto RFC3339 (UTC).

CREATE TABLE IF NOT EXISTS schema_meta (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
    key        TEXT PRIMARY KEY,
    value      TEXT NOT NULL,
    updated_at TEXT NOT NULL
);

-- Claves virtuales presentadas por las aplicaciones cliente (solo se guarda el hash SHA-256).
CREATE TABLE IF NOT EXISTS api_keys (
    id                   TEXT PRIMARY KEY,
    name                 TEXT NOT NULL,
    app                  TEXT,
    key_prefix           TEXT NOT NULL,
    key_hash             TEXT NOT NULL UNIQUE,
    role                 TEXT NOT NULL DEFAULT 'app',           -- app | admin
    budget_monthly_usd   REAL,
    rate_limit_per_min   INTEGER,
    allowed_models       TEXT,                                  -- JSON array o NULL
    enabled              INTEGER NOT NULL DEFAULT 1,
    expires_at           TEXT,
    created_at           TEXT NOT NULL,
    last_used_at         TEXT,
    revoked_at           TEXT
);

-- Proveedores/modelos aguas arriba (las claves se cifran con la clave maestra local).
CREATE TABLE IF NOT EXISTS providers (
    id           TEXT PRIMARY KEY,
    name         TEXT NOT NULL UNIQUE,
    kind         TEXT NOT NULL,                                  -- openai | ollama | anthropic | generic
    base_url     TEXT NOT NULL,
    api_key_enc  TEXT,
    api_key_hint TEXT,
    models       TEXT,                                           -- JSON array
    enabled      INTEGER NOT NULL DEFAULT 1,
    created_at   TEXT NOT NULL,
    updated_at   TEXT NOT NULL
);

-- Registro de cada llamada proxy (resumen; los payloads se guardan redactados y truncados).
CREATE TABLE IF NOT EXISTS requests (
    id                TEXT PRIMARY KEY,
    ts                TEXT NOT NULL,
    key_id            TEXT,
    key_name          TEXT,
    app               TEXT,
    provider          TEXT,
    model             TEXT,
    stream            INTEGER NOT NULL DEFAULT 0,
    method            TEXT,
    path              TEXT,
    status_code       INTEGER,
    latency_ms        INTEGER,
    prompt_tokens     INTEGER,
    completion_tokens INTEGER,
    total_tokens      INTEGER,
    cost_usd          REAL,
    decision          TEXT NOT NULL DEFAULT 'allow',             -- allow | redact | block
    blocked           INTEGER NOT NULL DEFAULT 0,
    reason            TEXT,
    client_ip         TEXT,
    request_excerpt   TEXT,
    response_excerpt  TEXT,
    findings_json     TEXT
);
CREATE INDEX IF NOT EXISTS idx_requests_ts      ON requests(ts);
CREATE INDEX IF NOT EXISTS idx_requests_key     ON requests(key_id);
CREATE INDEX IF NOT EXISTS idx_requests_model   ON requests(model);
CREATE INDEX IF NOT EXISTS idx_requests_blocked ON requests(blocked);

-- Hallazgos individuales de los detectores.
CREATE TABLE IF NOT EXISTS findings (
    id         TEXT PRIMARY KEY,
    ts         TEXT NOT NULL,
    request_id TEXT,
    detector   TEXT NOT NULL,                                    -- secrets | pii | injection | custom | budget | ratelimit | mcp
    category   TEXT,
    rule_id    TEXT,
    severity   TEXT NOT NULL,                                    -- info | low | medium | high | critical
    action     TEXT NOT NULL,                                    -- allow | redact | block | review
    message    TEXT NOT NULL,
    location   TEXT,
    matched    TEXT,                                             -- siempre enmascarado
    score      REAL
);
CREATE INDEX IF NOT EXISTS idx_findings_ts        ON findings(ts);
CREATE INDEX IF NOT EXISTS idx_findings_request   ON findings(request_id);
CREATE INDEX IF NOT EXISTS idx_findings_detector  ON findings(detector);
CREATE INDEX IF NOT EXISTS idx_findings_severity  ON findings(severity);

-- Alertas operativas (bloqueos, umbrales de gasto, etc.).
CREATE TABLE IF NOT EXISTS alerts (
    id         TEXT PRIMARY KEY,
    ts         TEXT NOT NULL,
    severity   TEXT NOT NULL,
    kind       TEXT NOT NULL,
    title      TEXT NOT NULL,
    message    TEXT NOT NULL,
    request_id TEXT,
    key_id     TEXT,
    status     TEXT NOT NULL DEFAULT 'open',                     -- open | resolved
    resolved_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_alerts_status ON alerts(status);
CREATE INDEX IF NOT EXISTS idx_alerts_ts     ON alerts(ts);

-- Registro de auditoría de acciones de gestión.
CREATE TABLE IF NOT EXISTS audit_events (
    id     TEXT PRIMARY KEY,
    ts     TEXT NOT NULL,
    actor  TEXT NOT NULL,
    action TEXT NOT NULL,
    target TEXT,
    detail TEXT,
    ip     TEXT
);
CREATE INDEX IF NOT EXISTS idx_audit_ts ON audit_events(ts);

-- Servidores MCP gobernados (Fase 3: proxy MCP completo; el alta y políticas ya funcionan).
CREATE TABLE IF NOT EXISTS mcp_servers (
    id             TEXT PRIMARY KEY,
    name           TEXT NOT NULL UNIQUE,
    transport      TEXT NOT NULL DEFAULT 'stdio',                -- stdio | http | sse
    command        TEXT,
    args           TEXT,                                         -- JSON array
    url            TEXT,
    env            TEXT,                                         -- JSON object
    enabled        INTEGER NOT NULL DEFAULT 1,
    default_action TEXT NOT NULL DEFAULT 'review',               -- allow | review | deny
    created_at     TEXT NOT NULL,
    updated_at     TEXT NOT NULL
);

-- Aprobaciones humanas para tool calls / acciones de agentes.
CREATE TABLE IF NOT EXISTS approvals (
    id         TEXT PRIMARY KEY,
    ts         TEXT NOT NULL,
    request_id TEXT,
    key_id     TEXT,
    server     TEXT,
    tool       TEXT NOT NULL,
    arguments  TEXT,
    reason     TEXT,
    status     TEXT NOT NULL DEFAULT 'pending',                  -- pending | approved | denied
    decided_at TEXT,
    decided_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_approvals_status ON approvals(status);
