//! API de gestión `/api/v1` para el dashboard.

pub mod gov;
pub mod logs;
pub mod policies;
pub mod reports;

use axum::extract::State;
use axum::http::HeaderMap;
use axum::routing::{delete, get, post, put};
use axum::{Json, Router};
use serde::Deserialize;
use serde_json::json;

use crate::db;
use crate::db::providers::ProviderInput;
use crate::error::{AppError, AppResult};
use crate::state::AppState;
use crate::VERSION;

/// Todas las rutas de gestión exigen token admin, salvo `/health`.
pub fn require_admin(state: &AppState, headers: &HeaderMap) -> AppResult<()> {
    match crate::proxy::bearer_token(headers) {
        Some(token) if !state.admin_token.is_empty() && token == state.admin_token => Ok(()),
        Some(_) => Err(AppError::Unauthorized(
            "Token de administración inválido".to_string(),
        )),
        None => Err(AppError::Unauthorized(
            "Falta el token de administración (Authorization: Bearer …)".to_string(),
        )),
    }
}

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/health", get(health))
        .route("/session", get(session))
        .route("/settings", get(settings))
        // Observabilidad
        .route("/stats/overview", get(logs::overview))
        .route("/requests", get(logs::list_requests))
        .route("/requests/{id}", get(logs::get_request))
        .route("/findings", get(logs::list_findings))
        // Claves virtuales
        .route("/keys", get(list_keys).post(create_key))
        .route("/keys/{id}/revoke", post(revoke_key))
        .route("/keys/{id}", delete(delete_key))
        // Proveedores
        .route("/providers", get(list_providers).post(create_provider))
        .route(
            "/providers/{id}",
            put(update_provider).delete(delete_provider),
        )
        .route("/providers/{id}/test", post(test_provider))
        // Políticas
        .route(
            "/policies",
            get(policies::get_policies).put(policies::put_policies),
        )
        // Informes
        .route("/reports/compliance", get(reports::compliance))
        // Alertas / auditoría
        .route("/alerts", get(gov::list_alerts))
        .route("/alerts/{id}/resolve", post(gov::resolve_alert))
        .route("/audit", get(gov::list_audit))
        // MCP
        .route("/mcp/servers", get(gov::list_mcp).post(gov::create_mcp))
        .route(
            "/mcp/servers/{id}",
            put(gov::update_mcp).delete(gov::delete_mcp),
        )
        .route("/mcp/approvals", get(gov::list_approvals))
        .route("/mcp/approvals/{id}/approve", post(gov::approve))
        .route("/mcp/approvals/{id}/deny", post(gov::deny))
        .fallback(api_not_found)
}

async fn api_not_found() -> AppError {
    AppError::NotFound("Ruta de API no encontrada".to_string())
}

async fn health(State(state): State<AppState>) -> Json<serde_json::Value> {
    let providers = db::providers::list(&state.db).unwrap_or_default();
    let mode = state.policy.read().await.mode.clone();
    Json(json!({
        "status": "ok",
        "version": VERSION,
        "mode": mode,
        "db": if state.db.ping() { "ok" } else { "error" },
        "time": db::now(),
        "providers": providers.iter().map(|p| json!({
            "name": p.name, "kind": p.kind, "enabled": p.enabled
        })).collect::<Vec<_>>(),
    }))
}

async fn session(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> AppResult<Json<serde_json::Value>> {
    require_admin(&state, &headers)?;
    Ok(Json(json!({
        "authenticated": true,
        "role": "admin",
        "version": VERSION,
    })))
}

async fn settings(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> AppResult<Json<serde_json::Value>> {
    require_admin(&state, &headers)?;
    let data_dir = state
        .db
        .path
        .parent()
        .map(|p| p.display().to_string())
        .unwrap_or_else(|| "./data".to_string());
    Ok(Json(json!({
        "version": VERSION,
        "config_path": state.config_path,
        "db_path": state.db.path.display().to_string(),
        "data_dir": data_dir,
        "dashboard_dir": state.dashboard_dir,
        "admin_token_configured": !state.admin_token.is_empty(),
        "require_virtual_key": state.require_virtual_key,
    })))
}

// --- Claves --------------------------------------------------------------------

async fn list_keys(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> AppResult<Json<serde_json::Value>> {
    require_admin(&state, &headers)?;
    let items = db::keys::list(&state.db)?;
    let total = items.len() as i64;
    Ok(Json(json!({ "items": items, "total": total })))
}

#[derive(Debug, Deserialize)]
struct CreateKeyRequest {
    name: String,
    app: Option<String>,
    budget_monthly_usd: Option<f64>,
    rate_limit_per_min: Option<i64>,
    allowed_models: Option<Vec<String>>,
    expires_at: Option<String>,
}

async fn create_key(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(req): Json<CreateKeyRequest>,
) -> AppResult<Json<serde_json::Value>> {
    require_admin(&state, &headers)?;
    if req.name.trim().is_empty() {
        return Err(AppError::BadRequest(
            "El nombre de la clave es obligatorio".into(),
        ));
    }
    let (dto, secret) = db::keys::create(
        &state.db,
        req.name.trim(),
        req.app.as_deref(),
        req.budget_monthly_usd,
        req.rate_limit_per_min,
        req.allowed_models.as_deref().unwrap_or(&[]),
        req.expires_at.as_deref(),
        "app",
    )?;
    db::governance::insert_audit(
        &state.db,
        "admin",
        "key.create",
        Some(&dto.id),
        Some(&format!("clave '{}' creada", dto.name)),
        None,
    );

    let mut value = serde_json::to_value(dto)?;
    if let Some(obj) = value.as_object_mut() {
        obj.insert("secret".to_string(), json!(secret));
    }
    Ok(Json(value))
}

async fn revoke_key(
    State(state): State<AppState>,
    headers: HeaderMap,
    axum::extract::Path(id): axum::extract::Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    require_admin(&state, &headers)?;
    let key = db::keys::revoke(&state.db, &id)?
        .ok_or_else(|| AppError::NotFound("Clave no encontrada".into()))?;
    db::governance::insert_audit(&state.db, "admin", "key.revoke", Some(&id), None, None);
    Ok(Json(serde_json::to_value(key)?))
}

async fn delete_key(
    State(state): State<AppState>,
    headers: HeaderMap,
    axum::extract::Path(id): axum::extract::Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    require_admin(&state, &headers)?;
    let ok = db::keys::delete(&state.db, &id)?;
    if !ok {
        return Err(AppError::NotFound("Clave no encontrada".into()));
    }
    db::governance::insert_audit(&state.db, "admin", "key.delete", Some(&id), None, None);
    Ok(Json(json!({ "ok": true })))
}

// --- Proveedores ---------------------------------------------------------------

async fn list_providers(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> AppResult<Json<serde_json::Value>> {
    require_admin(&state, &headers)?;
    let items = db::providers::list(&state.db)?;
    let total = items.len() as i64;
    Ok(Json(json!({ "items": items, "total": total })))
}

async fn create_provider(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(input): Json<ProviderInput>,
) -> AppResult<Json<serde_json::Value>> {
    require_admin(&state, &headers)?;
    let provider = db::providers::upsert(&state.db, None, &input)?;
    db::governance::insert_audit(
        &state.db,
        "admin",
        "provider.create",
        Some(&provider.name),
        None,
        None,
    );
    Ok(Json(serde_json::to_value(provider)?))
}

async fn update_provider(
    State(state): State<AppState>,
    headers: HeaderMap,
    axum::extract::Path(id): axum::extract::Path<String>,
    Json(input): Json<ProviderInput>,
) -> AppResult<Json<serde_json::Value>> {
    require_admin(&state, &headers)?;
    let provider = db::providers::upsert(&state.db, Some(&id), &input)?;
    db::governance::insert_audit(
        &state.db,
        "admin",
        "provider.update",
        Some(&provider.name),
        None,
        None,
    );
    Ok(Json(serde_json::to_value(provider)?))
}

async fn delete_provider(
    State(state): State<AppState>,
    headers: HeaderMap,
    axum::extract::Path(id): axum::extract::Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    require_admin(&state, &headers)?;
    let ok = db::providers::delete(&state.db, &id)?;
    if !ok {
        return Err(AppError::NotFound("Proveedor no encontrado".into()));
    }
    db::governance::insert_audit(&state.db, "admin", "provider.delete", Some(&id), None, None);
    Ok(Json(json!({ "ok": true })))
}

async fn test_provider(
    State(state): State<AppState>,
    headers: HeaderMap,
    axum::extract::Path(id): axum::extract::Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    require_admin(&state, &headers)?;

    let provider = db::providers::list_enabled_forward(&state.db)?
        .into_iter()
        .find(|p| p.id == id);

    let provider = match provider {
        Some(p) => p,
        None => {
            return Ok(Json(json!({
                "ok": false,
                "latency_ms": null,
                "message": "Proveedor no encontrado o deshabilitado. Actívalo para probar la conexión."
            })));
        }
    };

    let started = std::time::Instant::now();
    let test_client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(8))
        .build()?;
    let url = format!("{}/models", provider.base_url.trim_end_matches('/'));
    let mut req = test_client.get(&url);
    if let Some(key) = &provider.api_key {
        req = req.bearer_auth(key);
    }

    match req.send().await {
        Ok(resp) => {
            let latency = started.elapsed().as_millis() as i64;
            let ok = resp.status().is_success();
            let status = resp.status().as_u16();
            let message = if ok {
                format!("Conexión correcta (HTTP {status})")
            } else {
                format!("El proveedor respondió HTTP {status}")
            };
            Ok(Json(
                json!({ "ok": ok, "latency_ms": latency, "message": message }),
            ))
        }
        Err(e) => Ok(Json(json!({
            "ok": false,
            "latency_ms": started.elapsed().as_millis() as i64,
            "message": format!("No se pudo conectar: {e}")
        }))),
    }
}
