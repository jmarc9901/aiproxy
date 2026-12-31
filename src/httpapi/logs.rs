//! Endpoints de observabilidad: resumen, peticiones y hallazgos.

use std::collections::HashMap;

use axum::extract::{Path, Query, State};
use axum::http::HeaderMap;
use axum::Json;
use serde_json::json;

use crate::db::records;
use crate::error::{AppError, AppResult};
use crate::state::AppState;

use super::require_admin;

pub async fn overview(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(q): Query<HashMap<String, String>>,
) -> AppResult<Json<serde_json::Value>> {
    require_admin(&state, &headers)?;
    let range = q.get("range").map(String::as_str).unwrap_or("24h");
    let value = records::overview(&state.db, range)?;
    Ok(Json(value))
}

pub async fn list_requests(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(q): Query<HashMap<String, String>>,
) -> AppResult<Json<serde_json::Value>> {
    require_admin(&state, &headers)?;

    let limit = q.get("limit").and_then(|v| v.parse().ok()).unwrap_or(50);
    let offset = q.get("offset").and_then(|v| v.parse().ok()).unwrap_or(0);
    let blocked = q.get("blocked").and_then(|v| match v.as_str() {
        "true" | "1" => Some(true),
        "false" | "0" => Some(false),
        _ => None,
    });
    let model = q.get("model").cloned();
    let key_id = q.get("key_id").cloned();
    let search = q.get("q").cloned();

    let (items, total) =
        records::list_requests(&state.db, limit, offset, blocked, model, key_id, search)?;

    Ok(Json(json!({
        "items": items,
        "total": total,
        "limit": limit,
        "offset": offset,
    })))
}

pub async fn get_request(
    State(state): State<AppState>,
    headers: HeaderMap,
    Path(id): Path<String>,
) -> AppResult<Json<serde_json::Value>> {
    require_admin(&state, &headers)?;
    let detail = records::get_request(&state.db, &id)?
        .ok_or_else(|| AppError::NotFound(format!("Petición {id} no encontrada")))?;
    Ok(Json(serde_json::to_value(detail)?))
}

pub async fn list_findings(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(q): Query<HashMap<String, String>>,
) -> AppResult<Json<serde_json::Value>> {
    require_admin(&state, &headers)?;
    let limit = q.get("limit").and_then(|v| v.parse().ok()).unwrap_or(100);
    let detector = q.get("detector").cloned();
    let severity = q.get("severity").cloned();
    let items = records::list_findings(&state.db, limit, detector, severity)?;
    let total = items.len() as i64;
    Ok(Json(json!({ "items": items, "total": total })))
}
