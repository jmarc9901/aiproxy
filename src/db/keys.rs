//! Repositorio de claves virtuales y autenticación de clientes.

use rusqlite::OptionalExtension;
use serde::Serialize;

use super::{hash_secret, new_id, now, parse_string_array, Database};

#[derive(Debug, Clone, Serialize)]
pub struct ApiKeyDto {
    pub id: String,
    pub name: String,
    pub app: Option<String>,
    pub key_prefix: String,
    pub role: String,
    pub budget_monthly_usd: Option<f64>,
    pub rate_limit_per_min: Option<i64>,
    pub allowed_models: Option<Vec<String>>,
    pub enabled: bool,
    pub expires_at: Option<String>,
    pub created_at: String,
    pub last_used_at: Option<String>,
    pub revoked_at: Option<String>,
}

/// Identidad autenticada de una clave (para el proxy).
#[derive(Debug, Clone)]
pub struct KeyAuth {
    pub id: String,
    pub name: String,
    pub role: String,
    pub budget_monthly_usd: Option<f64>,
    pub rate_limit_per_min: Option<i64>,
    pub allowed_models: Vec<String>,
}

struct KeyRow {
    id: String,
    name: String,
    app: Option<String>,
    key_prefix: String,
    key_hash: String,
    role: String,
    budget: Option<f64>,
    rpm: Option<i64>,
    allowed_models: Option<String>,
    enabled: i64,
    expires_at: Option<String>,
    created_at: String,
    last_used_at: Option<String>,
    revoked_at: Option<String>,
}

fn row_to_dto(r: KeyRow) -> ApiKeyDto {
    ApiKeyDto {
        id: r.id,
        name: r.name,
        app: r.app,
        key_prefix: r.key_prefix,
        role: r.role,
        budget_monthly_usd: r.budget,
        rate_limit_per_min: r.rpm,
        allowed_models: Some(parse_string_array(&r.allowed_models)),
        enabled: r.enabled != 0,
        expires_at: r.expires_at,
        created_at: r.created_at,
        last_used_at: r.last_used_at,
        revoked_at: r.revoked_at,
    }
}

const SELECT_COLS: &str = "id, name, app, key_prefix, key_hash, role, budget_monthly_usd, \
     rate_limit_per_min, allowed_models, enabled, expires_at, created_at, last_used_at, revoked_at";

fn map_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<KeyRow> {
    Ok(KeyRow {
        id: row.get(0)?,
        name: row.get(1)?,
        app: row.get(2)?,
        key_prefix: row.get(3)?,
        key_hash: row.get(4)?,
        role: row.get(5)?,
        budget: row.get(6)?,
        rpm: row.get(7)?,
        allowed_models: row.get(8)?,
        enabled: row.get(9)?,
        expires_at: row.get(10)?,
        created_at: row.get(11)?,
        last_used_at: row.get(12)?,
        revoked_at: row.get(13)?,
    })
}

pub fn list(db: &Database) -> anyhow::Result<Vec<ApiKeyDto>> {
    let conn = db.conn.lock().expect("db mutex");
    let mut stmt = conn.prepare(&format!(
        "SELECT {SELECT_COLS} FROM api_keys ORDER BY created_at DESC"
    ))?;
    let rows = stmt.query_map([], map_row)?;
    let mut out = Vec::new();
    for r in rows {
        out.push(row_to_dto(r?));
    }
    Ok(out)
}

pub fn get(db: &Database, id: &str) -> anyhow::Result<Option<ApiKeyDto>> {
    let conn = db.conn.lock().expect("db mutex");
    let row = conn
        .query_row(
            &format!("SELECT {SELECT_COLS} FROM api_keys WHERE id = ?1"),
            [id],
            map_row,
        )
        .optional()?;
    Ok(row.map(row_to_dto))
}

#[allow(clippy::too_many_arguments)]
pub fn create(
    db: &Database,
    name: &str,
    app: Option<&str>,
    budget: Option<f64>,
    rpm: Option<i64>,
    allowed_models: &[String],
    expires_at: Option<&str>,
    role: &str,
) -> anyhow::Result<(ApiKeyDto, String)> {
    let secret = super::generate_virtual_key(true);
    let key_hash = hash_secret(&secret);
    // Prefijo visible: `aipx_live_` + primeros caracteres del cuerpo.
    let prefix: String = secret.chars().take(16).collect();

    let id = new_id("key");
    let ts = now();
    let models_json = if allowed_models.is_empty() {
        None
    } else {
        Some(serde_json::to_string(allowed_models)?)
    };

    {
        let conn = db.conn.lock().expect("db mutex");
        conn.execute(
            "INSERT INTO api_keys (id, name, app, key_prefix, key_hash, role, \
             budget_monthly_usd, rate_limit_per_min, allowed_models, enabled, expires_at, created_at) \
             VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,1,?10,?11)",
            rusqlite::params![
                id,
                name,
                app,
                prefix,
                key_hash,
                role,
                budget,
                rpm,
                models_json,
                expires_at,
                ts
            ],
        )?;
    }

    let dto = get(db, &id)?.ok_or_else(|| anyhow::anyhow!("key recién creada no encontrada"))?;
    Ok((dto, secret))
}

pub fn revoke(db: &Database, id: &str) -> anyhow::Result<Option<ApiKeyDto>> {
    {
        let conn = db.conn.lock().expect("db mutex");
        let n = conn.execute(
            "UPDATE api_keys SET enabled = 0, revoked_at = ?2 WHERE id = ?1 AND revoked_at IS NULL",
            rusqlite::params![id, now()],
        )?;
        if n == 0 {
            // Puede que ya estuviera revocada: se devuelve el estado actual.
        }
    }
    get(db, id)
}

pub fn delete(db: &Database, id: &str) -> anyhow::Result<bool> {
    let conn = db.conn.lock().expect("db mutex");
    let n = conn.execute("DELETE FROM api_keys WHERE id = ?1", [id])?;
    Ok(n > 0)
}

/// Busca una clave activa por su secreto plano y actualiza `last_used_at`.
pub fn authenticate(db: &Database, secret: &str) -> anyhow::Result<Option<KeyAuth>> {
    let key_hash = hash_secret(secret);
    let conn = db.conn.lock().expect("db mutex");
    let row = conn
        .query_row(
            &format!("SELECT {SELECT_COLS} FROM api_keys WHERE key_hash = ?1"),
            [key_hash],
            map_row,
        )
        .optional()?;

    let row = match row {
        Some(r) => r,
        None => return Ok(None),
    };

    if row.enabled == 0 || row.revoked_at.is_some() {
        return Ok(None);
    }
    if let Some(exp) = &row.expires_at {
        if let Ok(exp_dt) = chrono::DateTime::parse_from_rfc3339(exp) {
            if exp_dt.with_timezone(&chrono::Utc) < chrono::Utc::now() {
                return Ok(None);
            }
        }
    }

    let _ = conn.execute(
        "UPDATE api_keys SET last_used_at = ?2 WHERE id = ?1",
        rusqlite::params![row.id, now()],
    );

    Ok(Some(KeyAuth {
        id: row.id,
        name: row.name,
        role: row.role,
        budget_monthly_usd: row.budget,
        rate_limit_per_min: row.rpm,
        allowed_models: parse_string_array(&row.allowed_models),
    }))
}
