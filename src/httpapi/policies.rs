//! GET/PUT de la política activa.

use axum::extract::State;
use axum::http::HeaderMap;
use axum::Json;

use crate::config::PolicyConfig;
use crate::db::governance;
use crate::error::{AppError, AppResult};
use crate::state::AppState;

use super::require_admin;

pub async fn get_policies(
    State(state): State<AppState>,
    headers: HeaderMap,
) -> AppResult<Json<PolicyConfig>> {
    require_admin(&state, &headers)?;
    Ok(Json(state.policy_snapshot().await))
}

pub async fn put_policies(
    State(state): State<AppState>,
    headers: HeaderMap,
    Json(policy): Json<PolicyConfig>,
) -> AppResult<Json<PolicyConfig>> {
    require_admin(&state, &headers)?;

    if let Err(errs) = policy.validate() {
        return Err(AppError::BadRequest(format!(
            "Política inválida: {}",
            errs.join(" · ")
        )));
    }

    let encoded = serde_json::to_string(&policy)?;
    governance::set_setting(&state.db, "policy", &encoded)?;
    *state.policy.write().await = policy.clone();
    governance::insert_audit(
        &state.db,
        "admin",
        "policy.update",
        Some("policy"),
        Some("Política de seguridad actualizada desde el dashboard"),
        None,
    );

    Ok(Json(policy))
}
