//! Conector **Anthropic Messages API** (`POST /v1/messages`).
//!
//! Permite colocar AIProxy delante de Claude Code y otros clientes que hablan el
//! formato nativo de Anthropic. Reutiliza el mismo motor de políticas:
//! - `system` (texto o bloques), `messages[].content` (texto/bloques),
//!   resultados de herramientas (`tool_result`, contenido no confiable) y
//!   descripciones/esquemas de `tools`.
//! - En la respuesta inspecciona bloques `text` y llamadas `tool_use`
//!   (gobierno MCP allow/review/deny).
//! - Reenvía a un proveedor con `base_url` terminado en `/v1`
//!   (p. ej. `https://api.anthropic.com/v1`) con cabeceras `x-api-key`
//!   y `anthropic-version`. El streaming SSE se retransmite.

use bytes::Bytes;
use futures_util::StreamExt;
use serde_json::{json, Value};

use axum::body::Body;
use axum::extract::State;
use axum::http::{header, HeaderMap};
use axum::response::Response;

use crate::db;
use crate::error::{AppError, AppResult};
use crate::policy::custom::Phase;
use crate::policy::{self, Detection};
use crate::state::AppState;

use super::{authenticate, select_route, CallLog};

/// Escanea un segmento y acumula sus hallazgos.
fn scan(
    text: &mut String,
    location: String,
    policy: &crate::config::PolicyConfig,
    phase: Phase,
    out: &mut Vec<Detection>,
) {
    out.extend(policy::inspect_segment(text, location, policy, phase));
}

/// Recorre descripciones dentro de un JSON Schema de herramienta.
fn walk_schema_descriptions(
    v: &mut Value,
    path: &str,
    policy: &crate::config::PolicyConfig,
    out: &mut Vec<Detection>,
) {
    match v {
        Value::Object(map) => {
            if let Some(Value::String(d)) = map.get_mut("description") {
                scan(
                    d,
                    format!("{path}.description"),
                    policy,
                    Phase::Request,
                    out,
                );
            }
            for (k, child) in map.iter_mut() {
                if k == "description" {
                    continue;
                }
                walk_schema_descriptions(child, &format!("{path}.{k}"), policy, out);
            }
        }
        Value::Array(items) => {
            for (i, item) in items.iter_mut().enumerate() {
                walk_schema_descriptions(item, &format!("{path}[{i}]"), policy, out);
            }
        }
        _ => {}
    }
}

/// Inspecciona y redacta (en su caso) una petición Anthropic Messages.
fn inspect_request(
    body: &mut Value,
    policy: &crate::config::PolicyConfig,
    out: &mut Vec<Detection>,
) {
    // system: string o array de bloques.
    if let Some(system) = body.get_mut("system") {
        match system {
            Value::String(s) => scan(s, "system".into(), policy, Phase::Request, out),
            Value::Array(blocks) => {
                for (i, b) in blocks.iter_mut().enumerate() {
                    if let Some(Value::String(t)) = b.get_mut("text") {
                        scan(t, format!("system[{i}].text"), policy, Phase::Request, out);
                    }
                }
            }
            _ => {}
        }
    }

    if let Some(messages) = body.get_mut("messages").and_then(|m| m.as_array_mut()) {
        for (mi, msg) in messages.iter_mut().enumerate() {
            let base = format!("messages[{mi}]");
            let Some(content) = msg.get_mut("content") else {
                continue;
            };

            match content {
                Value::String(s) => scan(s, format!("{base}.content"), policy, Phase::Request, out),
                Value::Array(blocks) => {
                    for (bi, block) in blocks.iter_mut().enumerate() {
                        let bpath = format!("{base}.content[{bi}]");

                        // Bloque de texto normal.
                        if let Some(Value::String(t)) = block.get_mut("text") {
                            scan(t, format!("{bpath}.text"), policy, Phase::Request, out);
                        }

                        // Resultado de herramienta: contenido potencialmente malicioso
                        // (archivos, páginas web, salida de comandos, estado de juego...).
                        let is_tool_result = block
                            .get("type")
                            .and_then(|t| t.as_str())
                            .map(|t| t == "tool_result")
                            .unwrap_or(false);
                        if is_tool_result {
                            if let Some(tc) = block.get_mut("content") {
                                match tc {
                                    Value::String(s) => scan(
                                        s,
                                        format!("{bpath}.tool_result.content"),
                                        policy,
                                        Phase::Request,
                                        out,
                                    ),
                                    Value::Array(inner) => {
                                        for (ci, ib) in inner.iter_mut().enumerate() {
                                            if let Some(Value::String(t)) = ib.get_mut("text") {
                                                scan(
                                                    t,
                                                    format!(
                                                        "{bpath}.tool_result.content[{ci}].text"
                                                    ),
                                                    policy,
                                                    Phase::Request,
                                                    out,
                                                );
                                            }
                                        }
                                    }
                                    _ => {}
                                }
                            }
                        }
                    }
                }
                _ => {}
            }
        }
    }

    // Herramientas Anthropic: { name, description, input_schema }.
    if let Some(tools) = body.get_mut("tools").and_then(|t| t.as_array_mut()) {
        for (ti, tool) in tools.iter_mut().enumerate() {
            if let Some(Value::String(d)) = tool.get_mut("description") {
                scan(
                    d,
                    format!("tools[{ti}].description"),
                    policy,
                    Phase::Request,
                    out,
                );
            }
            if let Some(schema) = tool.get_mut("input_schema") {
                walk_schema_descriptions(schema, &format!("tools[{ti}].input_schema"), policy, out);
            }
        }
    }
}

/// Inspecciona una respuesta Anthropic no streaming: texto y tool_use (MCP).
fn inspect_response(
    body: &mut Value,
    policy: &crate::config::PolicyConfig,
    out: &mut Vec<Detection>,
) {
    let Some(content) = body.get_mut("content").and_then(|c| c.as_array_mut()) else {
        return;
    };

    for (i, block) in content.iter_mut().enumerate() {
        if let Some(Value::String(t)) = block.get_mut("text") {
            scan(
                t,
                format!("content[{i}].text"),
                policy,
                Phase::Response,
                out,
            );
        }

        let is_tool_use = block
            .get("type")
            .and_then(|t| t.as_str())
            .map(|t| t == "tool_use")
            .unwrap_or(false);
        if is_tool_use {
            let name = block.get("name").and_then(|n| n.as_str()).unwrap_or("");
            let arguments = block
                .get("input")
                .map(|v| v.to_string())
                .unwrap_or_else(|| "{}".to_string());
            let synthetic = json!([{
                "function": { "name": name, "arguments": arguments }
            }]);
            if let Some(arr) = synthetic.as_array() {
                out.extend(policy::mcp::evaluate_tool_calls(arr, policy));
            }
        }
    }
}

/// Uso de tokens en eventos SSE de Anthropic (message_start / message_delta).
fn anthropic_usage(buf: &[u8]) -> (Option<i64>, Option<i64>) {
    let text = String::from_utf8_lossy(buf);
    let mut input = None;
    let mut output = None;
    for line in text.lines() {
        let data = line
            .trim()
            .strip_prefix("data:")
            .map(str::trim)
            .unwrap_or(line.trim());
        if data.is_empty() || data == "[DONE]" {
            continue;
        }
        let Ok(v) = serde_json::from_str::<Value>(data) else {
            continue;
        };
        if input.is_none() {
            if let Some(x) = v
                .pointer("/message/usage/input_tokens")
                .or_else(|| v.pointer("/usage/input_tokens"))
                .and_then(|x| x.as_i64())
            {
                input = Some(x);
            }
        }
        if let Some(x) = v.pointer("/usage/output_tokens").and_then(|x| x.as_i64()) {
            output = Some(x);
        }
    }
    (input, output)
}

/// Handler principal de `/v1/messages`.
pub async fn messages(
    State(state): State<AppState>,
    headers: HeaderMap,
    body: Bytes,
) -> AppResult<Response> {
    let identity = authenticate(&state, &headers).await?;

    let mut payload: Value = serde_json::from_slice(&body)
        .map_err(|e| AppError::BadRequest(format!("Cuerpo JSON inválido: {e}")))?;

    let model = payload
        .get("model")
        .and_then(|m| m.as_str())
        .unwrap_or("")
        .to_string();
    if model.is_empty() {
        return Err(AppError::BadRequest("Falta el campo 'model'".into()));
    }
    let stream = payload
        .get("stream")
        .and_then(|s| s.as_bool())
        .unwrap_or(false);

    let policy = state.policy_snapshot().await;
    let mut detections = Vec::new();
    inspect_request(&mut payload, &policy, &mut detections);
    let decision = policy::aggregate_decision(&detections);
    let request_excerpt = super::safe_excerpt(&payload);

    // --- Bloqueo por política de entrada ---
    if decision == "block" {
        let findings_json: Vec<Value> = detections
            .iter()
            .map(|d| serde_json::to_value(d).unwrap_or(Value::Null))
            .collect();
        let log = CallLog::new(
            &identity,
            &headers,
            "POST",
            "/v1/messages",
            &model,
            None,
            stream,
            request_excerpt,
            "block",
            true,
            Some("policy_blocked".into()),
            detections.clone(),
        );
        let id = log.id.clone();
        log.finish(&state, Some(403), None, None, None, None, None, vec![]);
        return Err(AppError::policy_full(
            axum::http::StatusCode::FORBIDDEN,
            "policy_blocked",
            "Mensaje de Anthropic bloqueado por las políticas de AIProxy.",
            findings_json,
            Some(id),
        ));
    }

    // --- Rate limit ---
    if !identity.is_admin() {
        let rpm = identity.rpm().unwrap_or(policy.rate_limit.default_rpm);
        let key = identity
            .key_id()
            .map(str::to_string)
            .or_else(|| super::client_ip(&headers))
            .unwrap_or_else(|| "anon".to_string());
        if let Err(retry) = state.limiter.check(&key, rpm) {
            let log = CallLog::new(
                &identity,
                &headers,
                "POST",
                "/v1/messages",
                &model,
                None,
                stream,
                request_excerpt.clone(),
                "block",
                true,
                Some("rate_limited".into()),
                vec![],
            );
            let id = log.id.clone();
            log.finish(&state, Some(429), None, None, None, None, None, vec![]);
            return Err(AppError::policy_full(
                axum::http::StatusCode::TOO_MANY_REQUESTS,
                "rate_limited",
                format!("Límite de {rpm} rpm superado. Reintenta en {retry} s."),
                vec![],
                Some(id),
            ));
        }

        if let Some(limit) = identity.budget().or(policy.budget.default_monthly_usd) {
            let spent = db::records::monthly_spend(&state.db, identity.key_id());
            if policy.budget.on_exceed == "block" && spent >= limit {
                let log = CallLog::new(
                    &identity,
                    &headers,
                    "POST",
                    "/v1/messages",
                    &model,
                    None,
                    stream,
                    request_excerpt.clone(),
                    "block",
                    true,
                    Some("budget_exceeded".into()),
                    vec![],
                );
                let id = log.id.clone();
                log.finish(&state, Some(429), None, None, None, None, None, vec![]);
                return Err(AppError::policy_full(
                    axum::http::StatusCode::TOO_MANY_REQUESTS,
                    "budget_exceeded",
                    format!("Presupuesto mensual agotado ({spent:.2}/{limit:.2} USD)."),
                    vec![],
                    Some(id),
                ));
            }
        }
    }

    // --- Enrutado y reenvío ---
    let route = select_route(&state, &model).await?;
    let provider_name = route.provider.name.clone();
    let out_bytes = serde_json::to_vec(&payload)?;
    let url = format!("{}/messages", route.provider.base_url.trim_end_matches('/'));

    let anthropic_version = headers
        .get("anthropic-version")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("2023-06-01")
        .to_string();

    let mut req = state
        .http
        .post(&url)
        .header(header::CONTENT_TYPE, "application/json")
        .header("anthropic-version", anthropic_version)
        .header(
            header::USER_AGENT,
            concat!("AIProxy/", env!("CARGO_PKG_VERSION")),
        )
        .body(out_bytes);
    if let Some(key) = &route.provider.api_key {
        req = req
            .header("x-api-key", key)
            .header(header::AUTHORIZATION, format!("Bearer {key}"));
    }

    let upstream = match req.send().await {
        Ok(r) => r,
        Err(e) => {
            let message = format!(
                "Error de conexión con el proveedor '{}': {e}",
                route.provider.name
            );
            let log = CallLog::new(
                &identity,
                &headers,
                "POST",
                "/v1/messages",
                &model,
                Some(provider_name.clone()),
                stream,
                request_excerpt,
                "block",
                true,
                Some("upstream_unavailable".into()),
                detections.clone(),
            );
            log.finish(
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

    let status = upstream.status();
    let content_type = upstream
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .map(str::to_string);

    let base_log = CallLog::new(
        &identity,
        &headers,
        "POST",
        "/v1/messages",
        &model,
        Some(provider_name.clone()),
        stream,
        request_excerpt,
        "allow",
        false,
        None,
        detections.clone(),
    );

    // --- Streaming SSE: retransmisión con registro de uso en segundo plano ---
    if stream {
        let request_id = base_log.id.clone();
        let (tx, rx) = tokio::sync::mpsc::channel::<Result<Bytes, std::io::Error>>(64);
        let state2 = state.clone();
        let mut upstream_stream = upstream.bytes_stream();

        tokio::spawn(async move {
            let mut buf: Vec<u8> = Vec::new();
            while let Some(item) = upstream_stream.next().await {
                match item {
                    Ok(chunk) => {
                        if buf.len() < 200_000 {
                            buf.extend_from_slice(&chunk);
                        }
                        if tx.send(Ok(chunk)).await.is_err() {
                            break;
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
            let (input, output) = anthropic_usage(&buf);
            let total = match (input, output) {
                (Some(i), Some(o)) => Some(i + o),
                _ => None,
            };
            base_log.finish(
                &state2,
                Some(status.as_u16() as i64),
                input,
                output,
                total,
                None,
                Some(String::from_utf8_lossy(&buf).chars().take(8000).collect()),
                vec![],
            );
        });

        let out_stream = futures_util::stream::unfold(rx, |mut rx| async move {
            rx.recv().await.map(|item| (item, rx))
        });

        return Ok(Response::builder()
            .status(status)
            .header(
                header::CONTENT_TYPE,
                content_type.unwrap_or_else(|| "text/event-stream".to_string()),
            )
            .header("x-aiproxy-request-id", request_id)
            .header("x-aiproxy-decision", "allow")
            .header("x-aiproxy-provider", &provider_name)
            .body(Body::from_stream(out_stream))
            .map_err(|e| AppError::Other(e.into()))?);
    }

    // --- Respuesta no streaming ---
    let resp_bytes = match upstream.bytes().await {
        Ok(b) => b,
        Err(e) => {
            let message = format!("Error leyendo la respuesta de Anthropic: {e}");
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

    if !status.is_success() {
        let excerpt = String::from_utf8_lossy(&resp_bytes)
            .chars()
            .take(4000)
            .collect();
        base_log.finish(
            &state,
            Some(status.as_u16() as i64),
            None,
            None,
            None,
            Some(route.upstream_model.clone()),
            Some(excerpt),
            vec![],
        );
        return Ok(Response::builder()
            .status(status)
            .header(
                header::CONTENT_TYPE,
                content_type.unwrap_or_else(|| "application/json".to_string()),
            )
            .header("x-aiproxy-request-id", &base_log.id)
            .body(Body::from(resp_bytes))
            .map_err(|e| AppError::Other(e.into()))?);
    }

    let mut response_json: Value = match serde_json::from_slice(&resp_bytes) {
        Ok(v) => v,
        Err(_) => {
            base_log.finish(
                &state,
                Some(status.as_u16() as i64),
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
                .status(status)
                .header(header::CONTENT_TYPE, content_type.unwrap_or_default())
                .header("x-aiproxy-request-id", &base_log.id)
                .body(Body::from(resp_bytes))
                .map_err(|e| AppError::Other(e.into()))?);
        }
    };

    let mut response_findings = Vec::new();
    inspect_response(&mut response_json, &policy, &mut response_findings);
    let response_decision = policy::aggregate_decision(&response_findings);

    if response_decision == "block" {
        let findings_json: Vec<Value> = response_findings
            .iter()
            .map(|d| serde_json::to_value(d).unwrap_or(Value::Null))
            .collect();
        let mut log = base_log.clone();
        log.decision = "block".into();
        log.blocked = true;
        log.reason = Some("response_policy_blocked".into());
        log.findings.extend(response_findings.clone());
        log.finish(
            &state,
            Some(403),
            None,
            None,
            None,
            Some(route.upstream_model.clone()),
            Some(super::safe_excerpt(&response_json)),
            vec![],
        );
        return Err(AppError::policy_full(
            axum::http::StatusCode::FORBIDDEN,
            "policy_blocked",
            "La respuesta Anthropic fue bloqueada por las políticas de AIProxy.",
            findings_json,
            Some(log.id.clone()),
        ));
    }

    if response_decision == "review" {
        if let Some(blocks) = response_json.get("content").and_then(|c| c.as_array()) {
            for block in blocks {
                let is_tool_use = block
                    .get("type")
                    .and_then(|t| t.as_str())
                    .map(|t| t == "tool_use")
                    .unwrap_or(false);
                if !is_tool_use {
                    continue;
                }
                let name = block.get("name").and_then(|n| n.as_str()).unwrap_or("tool");
                let input = block.get("input").map(|v| v.to_string());
                let action = policy::mcp::action_for(
                    name,
                    &policy.mcp.tool_rules,
                    &policy.mcp.default_action,
                );
                if action == "review" {
                    let _ = db::governance::create_approval(
                        &state.db,
                        &base_log.id,
                        identity.key_id(),
                        Some("anthropic"),
                        name,
                        input.as_deref(),
                        "Requiere aprobación según política MCP (Anthropic tool_use)",
                    );
                }
            }
        }

        let findings_json: Vec<Value> = response_findings
            .iter()
            .map(|d| serde_json::to_value(d).unwrap_or(Value::Null))
            .collect();
        let mut log = base_log.clone();
        log.decision = "review".into();
        log.blocked = true;
        log.reason = Some("approval_required".into());
        log.findings.extend(response_findings.clone());
        log.finish(
            &state,
            Some(403),
            None,
            None,
            None,
            Some(route.upstream_model.clone()),
            Some(super::safe_excerpt(&response_json)),
            vec![],
        );
        return Err(AppError::policy_full(
            axum::http::StatusCode::FORBIDDEN,
            "approval_required",
            "La llamada a herramienta Anthropic requiere aprobación en Agentes/MCP.",
            findings_json,
            Some(log.id.clone()),
        ));
    }

    let usage = response_json.get("usage");
    let input_tokens = usage
        .and_then(|u| u.get("input_tokens"))
        .and_then(|x| x.as_i64());
    let output_tokens = usage
        .and_then(|u| u.get("output_tokens"))
        .and_then(|x| x.as_i64());
    let total = match (input_tokens, output_tokens) {
        (Some(i), Some(o)) => Some(i + o),
        _ => None,
    };
    let upstream_model = response_json
        .get("model")
        .and_then(|m| m.as_str())
        .map(str::to_string)
        .or(Some(route.upstream_model.clone()));

    let out_bytes = serde_json::to_vec(&response_json)?;
    let excerpt = Some(super::safe_excerpt(&response_json));

    base_log.finish(
        &state,
        Some(status.as_u16() as i64),
        input_tokens,
        output_tokens,
        total,
        upstream_model,
        excerpt,
        response_findings,
    );

    Ok(Response::builder()
        .status(status)
        .header(
            header::CONTENT_TYPE,
            content_type.unwrap_or_else(|| "application/json".to_string()),
        )
        .header("x-aiproxy-request-id", &base_log.id)
        .header("x-aiproxy-decision", "allow")
        .header("x-aiproxy-provider", &provider_name)
        .body(Body::from(out_bytes))
        .map_err(|e| AppError::Other(e.into()))?)
}
