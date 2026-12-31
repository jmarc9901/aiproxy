//! Alertas, auditoría, servidores MCP y aprobaciones.

use std::collections::HashMap;

use axum::extract::{Path, Query, State};
use axum::http::HeaderMap;
use axum::Json;
use serde_json::json;

use crate::db::governance::{self, McpServerInput};
use crate::error::{AppError, AppResult};
use crate::state::AppState;

use super::require_admin;

// --- Alertas -------------------------------------------------------------------

pub async fn list_alerts(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(q): Query<HashMap<String, String>>,
) -> AppResult<Json<serde_json::Value>> {
    require_admin(&state, &headers)?;
    let status = q.get("status").cloned();
    let limit = q.get("limit").and_then(|v| v.parse().ok()).unwrap_or(100);
    let items = governance::list_alerts(&state.db, status, limit)?;
    let total = items.len() as i64;
    Ok(Json(json!({ "items": items, "total": total })))
}

pub async fn resolve_alert(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    require_admin(&state, &headers)?;
    let alert = governance::resolve_alert(&state.db, &id)?
        .ok_or_else(|| AppError::NotFound(format!("Alerta {id} no encontrada")))?;
    governance::insert_audit(&state.db, "admin", "alert.resolve", Some(&id), None, None);
    Ok(Json(serde_json::to_value(alert)?))
}

// --- Auditoría -----------------------------------------------------------------

pub async fn list_audit(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(q): Query<HashMap<String, String>>,
) -> AppResult<Json<serde_json::Value>> {
    require_admin(&state, &headers)?;
    let limit = q.get("limit").and_then(|v| v.parse().ok()).unwrap_or(100);
    let items = governance::list_audit(&state.db, limit)?;
    let total = items.len() as i64;
    Ok(Json(json!({ "items": items, "total": total })))
}

// --- Servidores MCP ------------------------------------------------------------

pub async fn list_mcp(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> AppResult<Json<serde_json::Value>> {
    require_admin(&state, &headers)?;
    let items = governance::list_mcp_servers(&state.db)?;
    let total = items.len() as i64;
    Ok(Json(json!({ "items": items, "total": total })))
}

pub async fn create_mcp(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(input): Json<McpServerInput>,
) -> AppResult<Json<serde_json::Value>> {
    require_admin(&state, &headers)?;
    let server = governance::upsert_mcp_server(&state.db, None, &input)?;
    governance::insert_audit(
        &state.db,
        "admin",
        "mcp.server.create",
        Some(&server.name),
        None,
        None,
    );
    Ok(Json(serde_json::to_value(server)?))
}

pub async fn update_mcp(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
    Json(input): Json<McpServerInput>,
) -> AppResult<Json<serde_json::Value>> {
    require_admin(&state, &headers)?;
    let server = governance::upsert_mcp_server(&state.db, Some(&id), &input)?;
    governance::insert_audit(
        &state.db,
        "admin",
        "mcp.server.update",
        Some(&server.name),
        None,
        None,
    );
    Ok(Json(serde_json::to_value(server)?))
}

pub async fn delete_mcp(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    require_admin(&state, &headers)?;
    let ok = governance::delete_mcp_server(&state.db, &id)?;
    if !ok {
        return Err(AppError::NotFound("Servidor MCP no encontrado".into()));
    }
    governance::insert_audit(
        &state.db,
        "admin",
        "mcp.server.delete",
        Some(&id),
        None,
        None,
    );
    Ok(Json(json!({ "ok": true })))
}

// --- Aprobaciones --------------------------------------------------------------

pub async fn list_approvals(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(q): Query<HashMap<String, String>>,
) -> AppResult<Json<serde_json::Value>> {
    require_admin(&state, &headers)?;
    let status = q.get("status").cloned();
    let limit = q.get("limit").and_then(|v| v.parse().ok()).unwrap_or(100);
    let items = governance::list_approvals(&state.db, status, limit)?;
    let total = items.len() as i64;
    Ok(Json(json!({ "items": items, "total": total })))
}

pub async fn approve(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    require_admin(&state, &headers)?;
    let approval = governance::decide_approval(&state.db, &id, true, "admin")?
        .ok_or_else(|| AppError::NotFound("Aprobación no encontrada".into()))?;
    governance::insert_audit(
        &state.db,
        "admin",
        "mcp.approval.approve",
        Some(&id),
        None,
        None,
    );
    Ok(Json(serde_json::to_value(approval)?))
}

pub async fn deny(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    require_admin(&state, &headers)?;
    let approval = governance::decide_approval(&state.db, &id, false, "admin")?
        .ok_or_else(|| AppError::NotFound("Aprobación no encontrada".into()))?;
    governance::insert_audit(
        &state.db,
        "admin",
        "mcp.approval.deny",
        Some(&id),
        None,
        None,
    );
    Ok(Json(serde_json::to_value(approval)?))
}
