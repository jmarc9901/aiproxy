//! Repositorio de proveedores aguas arriba (con claves cifradas en reposo).

use rusqlite::OptionalExtension;
use serde::{Deserialize, Serialize};

use super::{new_id, now, parse_string_array, Database};
use crate::config::ProviderSeed;
use crate::crypto::key_hint;

#[derive(Debug, Clone, Serialize)]
pub struct ProviderDto {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub base_url: String,
    pub enabled: bool,
    pub models: Vec<String>,
    pub has_api_key: bool,
    pub api_key_hint: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

/// Proveedor listo para reenviar peticiones (clave ya descifrada).
#[derive(Debug, Clone)]
pub struct ProviderForward {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub base_url: String,
    pub api_key: Option<String>,
    pub models: Vec<String>,
}

/// Cuerpo de alta/edición desde la API de gestión.
#[derive(Debug, Clone, Deserialize, Default)]
#[serde(default)]
pub struct ProviderInput {
    pub name: String,
    pub kind: String,
    pub base_url: String,
    /// Si viene vacío/nulo al editar, se conserva la clave existente.
    pub api_key: Option<String>,
    pub enabled: Option<bool>,
    pub models: Option<Vec<String>>,
}

struct ProviderRow {
    id: String,
    name: String,
    kind: String,
    base_url: String,
    api_key_enc: Option<String>,
    api_key_hint: Option<String>,
    models: Option<String>,
    enabled: i64,
    created_at: String,
    updated_at: String,
}

const COLS: &str =
    "id, name, kind, base_url, api_key_enc, api_key_hint, models, enabled, created_at, updated_at";

fn map_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<ProviderRow> {
    Ok(ProviderRow {
        id: row.get(0)?,
        name: row.get(1)?,
        kind: row.get(2)?,
        base_url: row.get(3)?,
        api_key_enc: row.get(4)?,
        api_key_hint: row.get(5)?,
        models: row.get(6)?,
        enabled: row.get(7)?,
        created_at: row.get(8)?,
        updated_at: row.get(9)?,
    })
}

fn to_dto(r: ProviderRow) -> ProviderDto {
    ProviderDto {
        id: r.id,
        name: r.name,
        kind: r.kind,
        base_url: r.base_url,
        enabled: r.enabled != 0,
        models: parse_string_array(&r.models),
        has_api_key: r.api_key_enc.is_some(),
        api_key_hint: r.api_key_hint,
        created_at: r.created_at,
        updated_at: r.updated_at,
    }
}

pub fn list(db: &Database) -> anyhow::Result<Vec<ProviderDto>> {
    let conn = db.conn.lock().expect("db mutex");
    let mut stmt = conn.prepare(&format!("SELECT {COLS} FROM providers ORDER BY name ASC"))?;
    let rows = stmt.query_map([], map_row)?;
    let mut out = Vec::new();
    for r in rows {
        out.push(to_dto(r?));
    }
    Ok(out)
}

pub fn get_dto(db: &Database, id: &str) -> anyhow::Result<Option<ProviderDto>> {
    let conn = db.conn.lock().expect("db mutex");
    let row = conn
        .query_row(
            &format!("SELECT {COLS} FROM providers WHERE id = ?1"),
            [id],
            map_row,
        )
        .optional()?;
    Ok(row.map(to_dto))
}

fn row_to_forward(db: &Database, r: ProviderRow) -> ProviderForward {
    let api_key = r
        .api_key_enc
        .as_deref()
        .and_then(|enc| db.crypto.decrypt(enc).ok());
    ProviderForward {
        id: r.id,
        name: r.name,
        kind: r.kind,
        base_url: r.base_url,
        api_key,
        models: parse_string_array(&r.models),
    }
}

/// Proveedores habilitados con claves descifradas (para el enrutador).
pub fn list_enabled_forward(db: &Database) -> anyhow::Result<Vec<ProviderForward>> {
    let conn = db.conn.lock().expect("db mutex");
    let mut stmt = conn.prepare(&format!(
        "SELECT {COLS} FROM providers WHERE enabled = 1 ORDER BY name ASC"
    ))?;
    let rows = stmt.query_map([], map_row)?;
    let mut out = Vec::new();
    for r in rows {
        out.push(row_to_forward(db, r?));
    }
    Ok(out)
}

pub fn get_forward_by_name(db: &Database, name: &str) -> anyhow::Result<Option<ProviderForward>> {
    let conn = db.conn.lock().expect("db mutex");
    let row = conn
        .query_row(
            &format!("SELECT {COLS} FROM providers WHERE name = ?1 AND enabled = 1"),
            [name],
            map_row,
        )
        .optional()?;
    Ok(row.map(|r| row_to_forward(db, r)))
}

pub fn delete(db: &Database, id: &str) -> anyhow::Result<bool> {
    let conn = db.conn.lock().expect("db mutex");
    Ok(conn.execute("DELETE FROM providers WHERE id = ?1", [id])? > 0)
}

/// Crea o actualiza un proveedor. Si `id` es None → crea; si no, actualiza.
pub fn upsert(
    db: &Database,
    id: Option<&str>,
    input: &ProviderInput,
) -> anyhow::Result<ProviderDto> {
    if input.name.trim().is_empty() || input.base_url.trim().is_empty() {
        anyhow::bail!("name y base_url son obligatorios");
    }

    let conn = db.conn.lock().expect("db mutex");
    let ts = now();
    let models_json = serde_json::to_string(input.models.as_deref().unwrap_or(&[]))?;
    let enabled = input.enabled.unwrap_or(true) as i64;

    let target_id = match id {
        Some(existing) => {
            // Conservar clave si no envían una nueva.
            let old: Option<ProviderRow> = conn
                .query_row(
                    &format!("SELECT {COLS} FROM providers WHERE id = ?1"),
                    [existing],
                    map_row,
                )
                .optional()?;
            let (enc, hint) = match (
                input
                    .api_key
                    .as_deref()
                    .map(str::trim)
                    .filter(|s| !s.is_empty()),
                old.as_ref(),
            ) {
                (Some(key), _) => (Some(db.crypto.encrypt(key)?), Some(key_hint(key))),
                (None, Some(o)) => (o.api_key_enc.clone(), o.api_key_hint.clone()),
                (None, None) => (None, None),
            };

            let n = conn.execute(
                "UPDATE providers SET name=?2, kind=?3, base_url=?4, api_key_enc=?5, \
                 api_key_hint=?6, models=?7, enabled=?8, updated_at=?9 WHERE id=?1",
                rusqlite::params![
                    existing,
                    input.name.trim(),
                    input.kind,
                    input.base_url.trim().trim_end_matches('/'),
                    enc,
                    hint,
                    models_json,
                    enabled,
                    ts
                ],
            )?;
            if n == 0 {
                anyhow::bail!("proveedor no encontrado");
            }
            existing.to_string()
        }
        None => {
            let new_id = new_id("prov");
            let (enc, hint) = match input
                .api_key
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
            {
                Some(key) => (Some(db.crypto.encrypt(key)?), Some(key_hint(key))),
                None => (None, None),
            };
            conn.execute(
                "INSERT INTO providers (id, name, kind, base_url, api_key_enc, api_key_hint, \
                 models, enabled, created_at, updated_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10)",
                rusqlite::params![
                    new_id,
                    input.name.trim(),
                    input.kind,
                    input.base_url.trim().trim_end_matches('/'),
                    enc,
                    hint,
                    models_json,
                    enabled,
                    ts,
                    ts
                ],
            )?;
            new_id
        }
    };
    drop(conn);

    get_dto(db, &target_id)?
        .ok_or_else(|| anyhow::anyhow!("proveedor recién guardado no encontrado"))
}

/// Siembra proveedores desde el YAML solo cuando su nombre no existe en la BD.
pub fn seed_from_config(db: &Database, seeds: &[ProviderSeed]) -> anyhow::Result<usize> {
    let mut inserted = 0;
    for seed in seeds {
        if seed.name.trim().is_empty() || seed.base_url.trim().is_empty() {
            continue;
        }
        let exists = {
            let conn = db.conn.lock().expect("db mutex");
            conn.query_row(
                "SELECT COUNT(1) FROM providers WHERE name = ?1",
                [&seed.name],
                |r| r.get::<_, i64>(0),
            )? > 0
        };
        if exists {
            continue;
        }

        let key = seed
            .api_key
            .clone()
            .filter(|k| !k.trim().is_empty())
            .or_else(|| {
                seed.api_key_env
                    .as_deref()
                    .and_then(|e| std::env::var(e).ok())
            });

        let input = ProviderInput {
            name: seed.name.clone(),
            kind: seed.kind.clone(),
            base_url: seed.base_url.clone(),
            api_key: key,
            enabled: Some(seed.enabled),
            models: Some(seed.models.clone()),
        };
        upsert(db, None, &input)?;
        inserted += 1;
    }
    Ok(inserted)
}
