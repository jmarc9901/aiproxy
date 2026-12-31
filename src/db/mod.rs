//! Capa de persistencia (SQLite local, migraciones versionadas en `migrations/`).
//!
//! La conexión se protege con un `Mutex` estándar: las operaciones son rápidas y
//! locales. Los repositorios se organizan en módulos de funciones libres:
//! [`keys`], [`providers`], [`records`] y [`governance`].

pub mod governance;
pub mod keys;
pub mod providers;
pub mod records;

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use chrono::Utc;
use rusqlite::Connection;
use serde::Serialize;
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::crypto::Crypto;

pub struct Database {
    pub(crate) conn: Mutex<Connection>,
    pub crypto: Crypto,
    pub path: PathBuf,
}

impl Database {
    /// Abre (o crea) la base de datos en `<data_dir>/aiproxy.db` y aplica migraciones.
    pub fn open(data_dir: &Path) -> anyhow::Result<Arc<Self>> {
        std::fs::create_dir_all(data_dir)?;
        let path = data_dir.join("aiproxy.db");

        let conn = Connection::open(&path)
            .map_err(|e| anyhow::anyhow!("no se pudo abrir {}: {e}", path.display()))?;
        conn.pragma_update(None, "journal_mode", "WAL").ok();
        conn.pragma_update(None, "foreign_keys", "ON").ok();
        conn.pragma_update(None, "busy_timeout", 5000).ok();

        let crypto = Crypto::load_or_create(data_dir)?;
        let db = Arc::new(Self {
            conn: Mutex::new(conn),
            crypto,
            path: path.clone(),
        });
        db.migrate()?;
        Ok(db)
    }

    fn migrate(&self) -> anyhow::Result<()> {
        let sql = include_str!("../../migrations/0001_init.sql");
        let conn = self.conn.lock().expect("db mutex");
        conn.execute_batch(sql)?;
        // Registrar versión del esquema si no existía.
        conn.execute(
            "INSERT OR IGNORE INTO schema_meta(key, value) VALUES ('schema_version', '1')",
            [],
        )?;
        Ok(())
    }

    /// Comprobación rápida para /health.
    pub fn ping(&self) -> bool {
        let conn = match self.conn.lock() {
            Ok(c) => c,
            Err(_) => return false,
        };
        conn.execute_batch("SELECT 1").is_ok()
    }
}

// --- Utilidades compartidas ---------------------------------------------------

pub fn new_id(prefix: &str) -> String {
    format!("{prefix}_{}", Uuid::new_v4().simple())
}

/// Marca de tiempo UTC con sufijo `Z`, ordenable lexicográficamente y compatible
/// con las funciones de fecha de SQLite (`strftime`).
pub fn now() -> String {
    Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

/// Marca de tiempo UTC correspondiente a `hace` (duración cronológica).
pub fn now_minus(days: i64, hours: i64) -> String {
    let t = Utc::now() - chrono::Duration::days(days) - chrono::Duration::hours(hours);
    t.to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

/// Inicio del mes actual (UTC) como marca `Z`.
pub fn month_start() -> String {
    let now = Utc::now();
    format!(
        "{:04}-{:02}-01T00:00:00.000Z",
        now.format("%Y"),
        now.format("%m")
    )
}

pub fn hash_secret(secret: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(secret.as_bytes());
    hex::encode(hasher.finalize())
}

const KEY_ALPHABET: &[u8] = b"abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/// Genera una clave virtual con formato `aipx_live_…` / `aipx_test_…`.
pub fn generate_virtual_key(live: bool) -> String {
    use rand::Rng;
    let mut rng = rand::thread_rng();
    let body: String = (0..32)
        .map(|_| {
            let idx = rng.gen_range(0..KEY_ALPHABET.len());
            KEY_ALPHABET[idx] as char
        })
        .collect();
    let env = if live { "live" } else { "test" };
    format!("aipx_{env}_{body}")
}

/// Genera el token de administrador inicial.
pub fn generate_admin_token() -> String {
    format!("aipx_adm_{}", &generate_virtual_key(false)[9..])
}

pub fn json_or<T: Serialize>(value: &T) -> String {
    serde_json::to_string(value).unwrap_or_else(|_| "null".to_string())
}

pub fn parse_string_array(raw: &Option<String>) -> Vec<String> {
    raw.as_deref()
        .and_then(|s| serde_json::from_str::<Vec<String>>(s).ok())
        .unwrap_or_default()
}

pub fn parse_json_object(raw: &Option<String>) -> serde_json::Map<String, serde_json::Value> {
    raw.as_deref()
        .and_then(|s| serde_json::from_str::<serde_json::Value>(s).ok())
        .and_then(|v| v.as_object().cloned())
        .unwrap_or_default()
}
