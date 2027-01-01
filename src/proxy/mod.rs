//! Proxy compatible con la API de OpenAI: `/v1/chat/completions`, `/v1/models`,
//! `/v1/embeddings`.
//!
//! Flujo: autenticación → política de petición → rate limit/presupuesto → enrutado
//! al proveedor → reenvío (con streaming SSE) → inspección de respuesta (no streaming)
//! → registro, hallazgos y alertas.

pub mod anthropic;
pub mod pricing;

use std::sync::{Arc, Mutex};
use std::time::Instant;

use axum::body::Body;
use axum::extract::State;
use axum::http::{header, HeaderMap, StatusCode};
use axum::response::Response;
use axum::routing::{get, post};
use axum::{Json, Router};
use bytes::Bytes;
use futures_util::StreamExt;
use serde_json::{json, Value};

use crate::db;
use crate::db::records::NewRequest;
use crate::error::{AppError, AppResult};
use crate::policy::{self, Detection};
use crate::state::AppState;

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/models", get(list_models))
        .route("/chat/completions", post(chat_completions))
        .route("/messages", post(anthropic::messages))
        .route("/embeddings", post(embeddings))
        .fallback(proxy_not_found)
}

async fn proxy_not_found() -> (StatusCode, Json<Value>) {
    (
        StatusCode::NOT_FOUND,
        Json(json!({
            "error": {
                "message": "Ruta de proxy no encontrada. Usa /v1/chat/completions, /v1/models o /v1/embeddings.",
                "type": "invalid_request_error",
                "code": "not_found"
            }
        })),
    )
}

// --- Identidad y utilidades ----------------------------------------------------

#[derive(Clone)]
enum Identity {
    Admin,
    Key(db::keys::KeyAuth),
    Anonymous,
}

impl Identity {
    fn key_id(&self) -> Option<&str> {
        match self {
            Identity::Key(k) => Some(&k.id),
            _ => None,
        }
    }
    fn key_name(&self) -> Option<&str> {
        match self {
            Identity::Key(k) => Some(&k.name),
            _ => None,
        }
    }
    fn is_admin(&self) -> bool {
        matches!(self, Identity::Admin)
    }
    fn budget(&self) -> Option<f64> {
        match self {
            Identity::Key(k) => k.budget_monthly_usd,
            _ => None,
        }
    }
    fn rpm(&self) -> Option<u32> {
        match self {
            Identity::Key(k) => k.rate_limit_per_min.map(|r| r.max(1) as u32),
            _ => None,
        }
    }
}

pub(crate) fn bearer_token(headers: &HeaderMap) -> Option<String> {
    if let Some(v) = headers
        .get(header::AUTHORIZATION)
        .and_then(|v| v.to_str().ok())
    {
        if let Some(t) = v
            .strip_prefix("Bearer ")
            .or_else(|| v.strip_prefix("bearer "))
        {
            return Some(t.trim().to_string());
        }
    }
    headers
        .get("x-api-key")
        .and_then(|v| v.to_str().ok())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
}

async fn authenticate(state: &AppState, headers: &HeaderMap) -> AppResult<Identity> {
    let token = bearer_token(headers);
    match token {
        Some(tok) if !tok.is_empty() => {
            if !state.admin_token.is_empty() && tok == state.admin_token {
                return Ok(Identity::Admin);
            }
            if let Some(key) = db::keys::authenticate(&state.db, &tok)? {
                return Ok(Identity::Key(key));
            }
            Err(AppError::Unauthorized(
                "Clave virtual o token de administrador inválido".to_string(),
            ))
        }
        Some(_) => Err(AppError::Unauthorized(
            "Token de autorización vacío".to_string(),
        )),
        None => {
            if state.require_virtual_key {
                Err(AppError::Unauthorized(
                    "Se requiere una clave virtual (Authorization: Bearer aipx_…)".to_string(),
                ))
            } else {
                Ok(Identity::Anonymous)
            }
        }
    }
}

fn client_ip(headers: &HeaderMap) -> Option<String> {
    if let Some(xff) = headers.get("x-forwarded-for").and_then(|v| v.to_str().ok()) {
        if let Some(first) = xff.split(',').next() {
            return Some(first.trim().to_string());
        }
    }
    headers
        .get("x-real-ip")
        .and_then(|v| v.to_str().ok())
        .map(|s| s.to_string())
}

fn app_label(headers: &HeaderMap) -> Option<String> {
    headers
        .get("x-aiproxy-app")
        .and_then(|v| v.to_str().ok())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .or_else(|| {
            headers
                .get(header::USER_AGENT)
                .and_then(|v| v.to_str().ok())
                .map(|s| s.chars().take(80).collect())
        })
}

/// Genera un extracto seguro para almacenar: serializa, trunca y vuelve a sanear.
fn safe_excerpt(value: &Value) -> String {
    let mut s = serde_json::to_string(value).unwrap_or_default();
    if s.len() > 14_000 {
        let cutoff = s.floor_char_boundary(14_000);
        s.truncate(cutoff);
        s.push_str("…[truncado]");
    }
    let (redacted, _) = policy::secrets::scan(&s, "redact");
    let entities = crate::config::PiiConfig::default().entities;
    let (redacted, _) = policy::pii::scan(&redacted, &entities, "redact");
    redacted
}

// --- Registro de la llamada ----------------------------------------------------

#[derive(Clone)]
struct CallLog {
    id: String,
    ts: String,
    started: Instant,
    key_id: Option<String>,
    key_name: Option<String>,
    app: Option<String>,
    ip: Option<String>,
    method: String,
    path: String,
    req_model: String,
    provider: Option<String>,
    stream: bool,
    request_excerpt: String,
    decision: String,
    blocked: bool,
    reason: Option<String>,
    budget_limit: Option<f64>,
    findings: Vec<Detection>,
}

impl CallLog {
    #[allow(clippy::too_many_arguments)]
    fn new(
        identity: &Identity,
        headers: &HeaderMap,
        method: &str,
        path: &str,
        req_model: &str,
        provider: Option<String>,
        stream: bool,
        request_excerpt: String,
        decision: &str,
        blocked: bool,
        reason: Option<String>,
        findings: Vec<Detection>,
    ) -> Self {
        Self {
            id: db::new_id("req"),
            ts: db::now(),
            started: Instant::now(),
            key_id: identity.key_id().map(str::to_string),
            key_name: identity.key_name().map(str::to_string),
            app: app_label(headers),
            ip: client_ip(headers),
            method: method.to_string(),
            path: path.to_string(),
            req_model: req_model.to_string(),
            provider,
            stream,
            request_excerpt,
            decision: decision.to_string(),
            blocked,
            reason,
            budget_limit: identity.budget(),
            findings,
        }
    }

    #[allow(clippy::too_many_arguments)]
    fn finish(
        &self,
        state: &AppState,
        status_code: Option<i64>,
        prompt_tokens: Option<i64>,
        completion_tokens: Option<i64>,
        total_tokens: Option<i64>,
        upstream_model: Option<String>,
        response_excerpt: Option<String>,
        extra_findings: Vec<Detection>,
    ) {
        let model_for_cost = upstream_model.clone().or(Some(self.req_model.clone()));
        let cost = model_for_cost.as_deref().map(|m| {
            pricing::estimate_cost(
                m,
                prompt_tokens.unwrap_or(0),
                completion_tokens.unwrap_or(0),
            )
        });
        let latency = self.started.elapsed().as_millis() as i64;

        let mut findings = self.findings.clone();
        findings.extend(extra_findings);

        let record = NewRequest {
            id: &self.id,
            ts: &self.ts,
            key_id: self.key_id.as_deref(),
            key_name: self.key_name.as_deref(),
            app: self.app.as_deref(),
            provider: self.provider.as_deref(),
            model: upstream_model.as_deref().or(Some(self.req_model.as_str())),
            stream: self.stream,
            method: &self.method,
            path: &self.path,
            status_code,
            latency_ms: latency,
            prompt_tokens,
            completion_tokens,
            total_tokens,
            cost_usd: cost,
            decision: &self.decision,
            blocked: self.blocked,
            reason: self.reason.as_deref(),
            client_ip: self.ip.as_deref(),
            request_excerpt: Some(&self.request_excerpt),
            response_excerpt: response_excerpt.as_deref(),
        };

        if let Err(e) = db::records::insert_request(&state.db, &record, &findings) {
            tracing::error!(error = %e, "no se pudo registrar la petición");
        }

        if self.blocked {
            let top = findings
                .iter()
                .find(|f| f.severity == "critical" || f.severity == "high")
                .or_else(|| findings.first());
            let (severity, message) = match top {
                Some(f) => (f.severity.as_str(), f.message.clone()),
                None => (
                    "high",
                    self.reason
                        .clone()
                        .unwrap_or_else(|| "Petición bloqueada".into()),
                ),
            };
            let _ = db::governance::create_alert(
                &state.db,
                severity,
                self.reason.as_deref().unwrap_or("policy_block"),
                "Petición bloqueada por política",
                &message,
                Some(&self.id),
                self.key_id.as_deref(),
            );
        }
    }
}

// --- Enrutado ------------------------------------------------------------------

struct Route {
    provider: db::providers::ProviderForward,
    upstream_model: String,
}

async fn select_route(state: &AppState, requested_model: &str) -> AppResult<Route> {
    let providers = db::providers::list_enabled_forward(&state.db)?;
    if providers.is_empty() {
        return Err(AppError::Unavailable(
            "No hay proveedores configurados. Añade uno en el dashboard o en aiproxy.yaml."
                .to_string(),
        ));
    }

    // 1) Prefijo explícito `proveedor/modelo`.
    if let Some((prefix, rest)) = requested_model.split_once('/') {
        if let Some(p) = providers
            .iter()
            .find(|p| p.name.eq_ignore_ascii_case(prefix))
        {
            return Ok(Route {
                provider: p.clone(),
                upstream_model: rest.to_string(),
            });
        }
    }

    // 2) Mapa de modelos.
    if let Some(target) = state.routing.model_map.get(requested_model) {
        if let Some(p) = providers.iter().find(|p| p.name == *target) {
            return Ok(Route {
                provider: p.clone(),
                upstream_model: requested_model.to_string(),
            });
        }
    }

    // 3) Proveedor que declara el modelo.
    if let Some(p) = providers
        .iter()
        .find(|p| p.models.iter().any(|m| m == requested_model))
    {
        return Ok(Route {
            provider: p.clone(),
            upstream_model: requested_model.to_string(),
        });
    }

    // 4) Proveedor por defecto.
    if let Some(name) = &state.routing.default_provider {
        if let Some(p) = providers.iter().find(|p| p.name == *name) {
            return Ok(Route {
                provider: p.clone(),
                upstream_model: requested_model.to_string(),
            });
        }
    }

    // 5) Primero habilitado.
    let p = providers[0].clone();
    Ok(Route {
        provider: p,
        upstream_model: requested_model.to_string(),
    })
}

// --- Endpoints -----------------------------------------------------------------

async fn list_models(State(state): State<AppState>, headers: HeaderMap) -> AppResult<Json<Value>> {
    let _identity = authenticate(&state, &headers).await?;
    let providers = db::providers::list_enabled_forward(&state.db)?;
    let mut data = Vec::new();
    for p in providers {
        for model in &p.models {
            data.push(json!({
                "id": model,
                "object": "model",
                "created": 0,
                "owned_by": p.name,
            }));
        }
    }
    Ok(Json(json!({ "object": "list", "data": data })))
}

async fn embeddings(
    State(state): State<AppState>,
    headers: HeaderMap,
    body: Bytes,
) -> AppResult<Response> {
    let identity = authenticate(&state, &headers).await?;
    let parsed: Value = serde_json::from_slice(&body).unwrap_or(json!({}));
    let model = parsed
        .get("model")
        .and_then(|m| m.as_str())
        .unwrap_or("text-embedding-3-small")
        .to_string();
    let route = select_route(&state, &model).await?;

    let url = format!(
        "{}/embeddings",
        route.provider.base_url.trim_end_matches('/')
    );
    let mut req = state
        .http
        .post(&url)
        .header("content-type", "application/json")
        .header("user-agent", concat!("AIProxy/", env!("CARGO_PKG_VERSION")))
        .body(body);
    if let Some(key) = &route.provider.api_key {
        req = req.bearer_auth(key);
    }
    let resp = req.send().await?;
    let status = resp.status();
    let bytes = resp.bytes().await?;

    // Registro mínimo de embeddings.
    {
        let log = CallLog::new(
            &identity,
            &headers,
            "POST",
            "/v1/embeddings",
            &model,
            Some(route.provider.name.clone()),
            false,
            String::new(),
            "allow",
            false,
            None,
            vec![],
        );
        log.finish(
            &state,
            Some(status.as_u16() as i64),
            None,
            None,
            None,
            Some(route.upstream_model),
            None,
            vec![],
        );
    }

    Ok(Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, "application/json")
        .body(Body::from(bytes))
        .map_err(|e| AppError::Other(e.into()))?)
}

async fn chat_completions(
    State(state): State<AppState>,
    headers: HeaderMap,
    body: Bytes,
) -> AppResult<Response> {
    let identity = authenticate(&state, &headers).await?;

    let mut payload: Value = serde_json::from_slice(&body)
        .map_err(|e| AppError::BadRequest(format!("Cuerpo JSON inválido: {e}")))?;

    let requested_model = payload
        .get("model")
        .and_then(|m| m.as_str())
        .unwrap_or("")
        .to_string();
    if requested_model.is_empty() {
        return Err(AppError::BadRequest("Falta el campo 'model'".to_string()));
    }
    let stream = payload
        .get("stream")
        .and_then(|s| s.as_bool())
        .unwrap_or(false);

    let policy = state.policy_snapshot().await;

    // 1) Inspección de petición.
    let report = policy::evaluate_request(&policy, &mut payload);
    let request_excerpt = safe_excerpt(&payload);

    // 2) Bloqueo por política.
    if report.blocked() {
        let findings_json: Vec<Value> = report
            .detections
            .iter()
            .map(|d| serde_json::to_value(d).unwrap_or(Value::Null))
            .collect();
        let log = CallLog::new(
            &identity,
            &headers,
            "POST",
            "/v1/chat/completions",
            &requested_model,
            None,
            stream,
            request_excerpt,
            "block",
            true,
            Some("policy_blocked".to_string()),
            report.detections.clone(),
        );
        log.finish(&state, Some(403), None, None, None, None, None, vec![]);
        return Err(AppError::policy_full(
            StatusCode::FORBIDDEN,
            "policy_blocked",
            "Petición bloqueada por las políticas de AIProxy. Revisa los hallazgos.",
            findings_json,
            Some(log.id.clone()),
        ));
    }

    // 3) Rate limit (las claves admin no se limitan).
    if !identity.is_admin() {
        let rpm = identity.rpm().unwrap_or(policy.rate_limit.default_rpm);
        let limiter_key = identity
            .key_id()
            .map(str::to_string)
            .or_else(|| client_ip(&headers))
            .unwrap_or_else(|| "anon".to_string());
        if let Err(retry) = state.limiter.check(&limiter_key, rpm) {
            let log = CallLog::new(
                &identity,
                &headers,
                "POST",
                "/v1/chat/completions",
                &requested_model,
                None,
                stream,
                request_excerpt.clone(),
                "block",
                true,
                Some("rate_limited".to_string()),
                vec![],
            );
            log.finish(&state, Some(429), None, None, None, None, None, vec![]);
            return Err(AppError::policy_full(
                StatusCode::TOO_MANY_REQUESTS,
                "rate_limited",
                format!("Límite de {rpm} peticiones/min superado. Reintenta en {retry} s."),
                vec![],
                Some(log.id.clone()),
            ));
        }

        // 4) Presupuesto mensual.
        if let Some(limit) = identity.budget().or(policy.budget.default_monthly_usd) {
            let spent = db::records::monthly_spend(&state.db, identity.key_id());
            if policy.budget.on_exceed == "block" && spent >= limit {
                let log = CallLog::new(
                    &identity,
                    &headers,
                    "POST",
                    "/v1/chat/completions",
                    &requested_model,
                    None,
                    stream,
                    request_excerpt.clone(),
                    "block",
                    true,
                    Some("budget_exceeded".to_string()),
                    vec![],
                );
                log.finish(&state, Some(429), None, None, None, None, None, vec![]);
                let _ = db::governance::create_alert(
                    &state.db,
                    "critical",
                    "budget_exceeded",
                    "Presupuesto mensual agotado",
                    &format!("Gasto {spent:.4} USD >= límite {limit:.2} USD"),
                    Some(&log.id),
                    identity.key_id(),
                );
                return Err(AppError::policy_full(
                    StatusCode::TOO_MANY_REQUESTS,
                    "budget_exceeded",
                    format!("Presupuesto mensual agotado ({spent:.2} / {limit:.2} USD)."),
                    vec![],
                    Some(log.id.clone()),
                ));
            }
        }
    }

    // 5) Enrutado.
    let route = select_route(&state, &requested_model).await?;
    let provider_name = route.provider.name.clone();

    // 6) Opciones de streaming (uso en el último chunk).
    if stream {
        if let Some(obj) = payload.as_object_mut() {
            let so = obj.entry("stream_options").or_insert_with(|| json!({}));
            if let Some(so_obj) = so.as_object_mut() {
                so_obj.entry("include_usage").or_insert(json!(true));
            }
        }
    }

    let out_bytes = serde_json::to_vec(&payload)?;
    let url = format!(
        "{}/chat/completions",
        route.provider.base_url.trim_end_matches('/')
    );

    let mut req = state
        .http
        .post(&url)
        .header("content-type", "application/json")
        .header(
            "accept",
            if stream {
                "text/event-stream"
            } else {
                "application/json"
            },
        )
        .header("user-agent", concat!("AIProxy/", env!("CARGO_PKG_VERSION")))
        .body(out_bytes);
    if let Some(key) = &route.provider.api_key {
        req = req.bearer_auth(key);
    }

    let base_log = CallLog::new(
        &identity,
        &headers,
        "POST",
        "/v1/chat/completions",
        &requested_model,
        Some(provider_name.clone()),
        stream,
        request_excerpt,
        "allow",
        false,
        None,
        report.detections.clone(),
    );

    let upstream = match req.send().await {
        Ok(resp) => resp,
        Err(e) => {
            let message = format!("Error de conexión con el proveedor '{provider_name}': {e}");
            base_log.finish(
                &state,
                Some(502),
                None,
                None,
                None,
                Some(route.upstream_model.clone()),
                Some(message.clone()),
                vec![],
            );
            return Err(AppError::Unavailable(message));
        }
    };
    let upstream_status = upstream.status();
    let upstream_ct = upstream
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .map(str::to_string);

    // 7a) Streaming: bombeo en tarea y registro al completar.
    if stream {
        let request_id = base_log.id.clone();
        let (tx, rx) = tokio::sync::mpsc::channel::<Result<Bytes, std::io::Error>>(64);
        let state2 = state.clone();
        let mut upstream_stream = upstream.bytes_stream();

        tokio::spawn(async move {
            let mut acc = StreamAcc::default();
            while let Some(item) = upstream_stream.next().await {
                match item {
                    Ok(chunk) => {
                        acc.absorb(&chunk);
                        if tx.send(Ok(chunk)).await.is_err() {
                            break; // cliente desconectado
                        }
                    }
                    Err(e) => {
                        let _ = tx
                            .send(Err(std::io::Error::new(std::io::ErrorKind::Other, e)))
                            .await;
                        break;
                    }
                }
            }
            drop(tx);

            let (p, c, t) = acc.usage();
            let response_excerpt = acc.excerpt();
            base_log.finish(
                &state2,
                Some(upstream_status.as_u16() as i64),
                p,
                c,
                t,
                acc.model.clone().or(Some(route.upstream_model.clone())),
                response_excerpt,
                vec![],
            );
        });

        let out_stream = futures_util::stream::unfold(rx, |mut rx| async move {
            rx.recv().await.map(|item| (item, rx))
        });

        let mut builder = Response::builder()
            .status(upstream_status)
            .header("x-aiproxy-request-id", &request_id)
            .header("x-aiproxy-decision", "allow")
            .header("x-aiproxy-provider", &provider_name);
        if let Some(ct) = upstream_ct {
            builder = builder.header(header::CONTENT_TYPE, ct);
        } else {
            builder = builder.header(header::CONTENT_TYPE, "text/event-stream");
        }
        return builder
            .body(Body::from_stream(out_stream))
            .map_err(|e| AppError::Other(e.into()));
    }

    // 7b) No streaming: inspección de respuesta.
    let resp_bytes = match upstream.bytes().await {
        Ok(b) => b,
        Err(e) => {
            let message = format!("Error leyendo la respuesta del proveedor: {e}");
            base_log.finish(
                &state,
                Some(502),
                None,
                None,
                None,
                Some(route.upstream_model.clone()),
                Some(message.clone()),
                vec![],
            );
            return Err(AppError::Unavailable(message));
        }
    };

    // Si el proveedor devolvió error, se registra y reenvía tal cual.
    if !upstream_status.is_success() {
        let excerpt = String::from_utf8_lossy(&resp_bytes)
            .chars()
            .take(4000)
            .collect();
        base_log.finish(
            &state,
            Some(upstream_status.as_u16() as i64),
            None,
            None,
            None,
            Some(route.upstream_model.clone()),
            Some(excerpt),
            vec![],
        );
        return Ok(Response::builder()
            .status(upstream_status)
            .header(
                header::CONTENT_TYPE,
                upstream_ct.unwrap_or_else(|| "application/json".to_string()),
            )
            .header("x-aiproxy-request-id", &base_log.id)
            .body(Body::from(resp_bytes))
            .map_err(|e| AppError::Other(e.into()))?);
    }

    let mut response_json: Value = match serde_json::from_slice(&resp_bytes) {
        Ok(v) => v,
        Err(_) => {
            // Respuesta no JSON: reenvío directo.
            base_log.finish(
                &state,
                Some(upstream_status.as_u16() as i64),
                None,
                None,
                None,
                Some(route.upstream_model.clone()),
                Some(
                    String::from_utf8_lossy(&resp_bytes)
                        .chars()
                        .take(4000)
                        .collect(),
                ),
                vec![],
            );
            return Ok(Response::builder()
                .status(upstream_status)
                .header(header::CONTENT_TYPE, upstream_ct.unwrap_or_default())
                .header("x-aiproxy-request-id", &base_log.id)
                .body(Body::from(resp_bytes))
                .map_err(|e| AppError::Other(e.into()))?);
        }
    };

    let response_report = policy::evaluate_response(&policy, &mut response_json);

    // Gobierno MCP: revisión humana.
    if response_report.needs_approval() {
        if let Some(choices) = response_json.get("choices").and_then(|v| v.as_array()) {
            for choice in choices {
                if let Some(tcs) = choice
                    .pointer("/message/tool_calls")
                    .and_then(|v| v.as_array())
                {
                    for tc in tcs {
                        let (name, args) = policy::mcp::tool_call_name_args(tc);
                        if let Some(tool) = name {
                            let action = policy::mcp::action_for(
                                &tool,
                                &policy.mcp.tool_rules,
                                &policy.mcp.default_action,
                            );
                            if action == "review" {
                                let _ = db::governance::create_approval(
                                    &state.db,
                                    &base_log.id,
                                    identity.key_id(),
                                    None,
                                    &tool,
                                    args.as_deref(),
                                    "Requiere aprobación según política MCP",
                                );
                            }
                        }
                    }
                }
            }
        }

        let findings_json: Vec<Value> = response_report
            .detections
            .iter()
            .map(|d| serde_json::to_value(d).unwrap_or(Value::Null))
            .collect();
        let mut log = base_log.clone();
        log.decision = "review".into();
        log.blocked = true;
        log.reason = Some("approval_required".into());
        log.findings.extend(response_report.detections.clone());
        log.finish(
            &state,
            Some(403),
            None,
            None,
            None,
            Some(route.upstream_model.clone()),
            Some(safe_excerpt(&response_json)),
            vec![],
        );
        return Err(AppError::policy_full(
            StatusCode::FORBIDDEN,
            "approval_required",
            "La llamada a una herramienta requiere aprobación en el panel de Agentes/MCP.",
            findings_json,
            Some(log.id.clone()),
        ));
    }

    // Bloqueo por política de respuesta (MCP deny, etc.).
    if response_report.blocked() {
        let findings_json: Vec<Value> = response_report
            .detections
            .iter()
            .map(|d| serde_json::to_value(d).unwrap_or(Value::Null))
            .collect();
        let mut log = base_log.clone();
        log.decision = "block".into();
        log.blocked = true;
        log.reason = Some("response_policy_blocked".into());
        log.findings.extend(response_report.detections.clone());
        log.finish(
            &state,
            Some(403),
            None,
            None,
            None,
            Some(route.upstream_model.clone()),
            Some(safe_excerpt(&response_json)),
            vec![],
        );
        return Err(AppError::policy_full(
            StatusCode::FORBIDDEN,
            "policy_blocked",
            "La respuesta fue bloqueada por las políticas de AIProxy.",
            findings_json,
            Some(log.id.clone()),
        ));
    }

    // Uso y modelo.
    let usage = response_json.get("usage");
    let prompt_tokens = usage
        .and_then(|u| u.get("prompt_tokens"))
        .and_then(|v| v.as_i64());
    let completion_tokens = usage
        .and_then(|u| u.get("completion_tokens"))
        .and_then(|v| v.as_i64());
    let total_tokens = usage
        .and_then(|u| u.get("total_tokens"))
        .and_then(|v| v.as_i64())
        .or_else(|| match (prompt_tokens, completion_tokens) {
            (Some(p), Some(c)) => Some(p + c),
            _ => None,
        });
    let upstream_model = response_json
        .get("model")
        .and_then(|m| m.as_str())
        .map(str::to_string)
        .or(Some(route.upstream_model.clone()));

    let out_bytes = serde_json::to_vec(&response_json)?;
    let response_excerpt = Some(safe_excerpt(&response_json));

    base_log.finish(
        &state,
        Some(upstream_status.as_u16() as i64),
        prompt_tokens,
        completion_tokens,
        total_tokens,
        upstream_model,
        response_excerpt,
        response_report.detections,
    );

    Ok(Response::builder()
        .status(upstream_status)
        .header(
            header::CONTENT_TYPE,
            upstream_ct.unwrap_or_else(|| "application/json".to_string()),
        )
        .header("x-aiproxy-request-id", &base_log.id)
        .header("x-aiproxy-decision", "allow")
        .header("x-aiproxy-provider", &provider_name)
        .body(Body::from(out_bytes))
        .map_err(|e| AppError::Other(e.into()))?)
}

// --- Acumulador SSE ------------------------------------------------------------

#[derive(Default)]
struct StreamAcc {
    model: Option<String>,
    prompt: Option<i64>,
    completion: Option<i64>,
    total: Option<i64>,
    buf: Vec<u8>,
}

impl StreamAcc {
    fn absorb(&mut self, chunk: &[u8]) {
        if self.buf.len() < 200_000 {
            self.buf.extend_from_slice(chunk);
        }
        let text = String::from_utf8_lossy(chunk);
        for raw_line in text.lines() {
            let line = raw_line.trim();
            let data = line.strip_prefix("data:").map(str::trim).unwrap_or(line);
            if data.is_empty() || data == "[DONE]" {
                continue;
            }
            if let Ok(v) = serde_json::from_str::<Value>(data) {
                if self.model.is_none() {
                    if let Some(m) = v.get("model").and_then(|m| m.as_str()) {
                        self.model = Some(m.to_string());
                    }
                }
                if let Some(u) = v.get("usage") {
                    if let Some(p) = u.get("prompt_tokens").and_then(|x| x.as_i64()) {
                        self.prompt = Some(p);
                    }
                    if let Some(c) = u.get("completion_tokens").and_then(|x| x.as_i64()) {
                        self.completion = Some(c);
                    }
                    if let Some(t) = u.get("total_tokens").and_then(|x| x.as_i64()) {
                        self.total = Some(t);
                    }
                }
            }
        }
    }

    fn usage(&self) -> (Option<i64>, Option<i64>, Option<i64>) {
        let total = self.total.or_else(|| match (self.prompt, self.completion) {
            (Some(p), Some(c)) => Some(p + c),
            _ => None,
        });
        (self.prompt, self.completion, total)
    }

    fn excerpt(&self) -> Option<String> {
        let text = String::from_utf8_lossy(&self.buf);
        let mut s: String = text.chars().take(8000).collect();
        if s.len() > 7900 {
            s.push('…');
        }
        let (s, _) = policy::secrets::scan(&s, "redact");
        Some(s)
    }
}

// Silencia el aviso de Mutex no utilizado si el compilador lo considera.
#[allow(dead_code)]
fn _assert_mutex<T: Send>(_m: Arc<Mutex<T>>) {}
