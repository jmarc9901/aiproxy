//! Ajustes persistentes, auditoría, alertas, aprobaciones y servidores MCP.

use std::collections::HashMap;

use rusqlite::OptionalExtension;
use serde::{Deserialize, Serialize};

use super::{new_id, now, parse_json_object, Database};

// --- Ajustes -------------------------------------------------------------------

pub fn get_setting(db: &Database, key: &str) -> Option<String> {
    let conn = db.conn.lock().ok()?;
    conn.query_row("SELECT value FROM settings WHERE key = ?1", [key], |r| {
        r.get(0)
    })
    .optional()
    .ok()
    .flatten()
}

pub fn set_setting(db: &Database, key: &str, value: &str) -> anyhow::Result<()> {
    let conn = db.conn.lock().expect("db mutex");
    conn.execute(
        "INSERT INTO settings(key, value, updated_at) VALUES(?1,?2,?3) \
         ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at",
        rusqlite::params![key, value, now()],
    )?;
    Ok(())
}

// --- Auditoría -----------------------------------------------------------------

#[derive(Debug, Clone, Serialize)]
pub struct AuditDto {
    pub id: String,
    pub ts: String,
    pub actor: String,
    pub action: String,
    pub target: Option<String>,
    pub detail: Option<String>,
    pub ip: Option<String>,
}

pub fn insert_audit(
    db: &Database,
    actor: &str,
    action: &str,
    target: Option<&str>,
    detail: Option<&str>,
    ip: Option<&str>,
) {
    let id = new_id("aud");
    let ts = now();
    if let Ok(conn) = db.conn.lock() {
        let _ = conn.execute(
            "INSERT INTO audit_events (id, ts, actor, action, target, detail, ip) VALUES (?1,?2,?3,?4,?5,?6,?7)",
            rusqlite::params![id, ts, actor, action, target, detail, ip],
        );
    }
}

pub fn list_audit(db: &Database, limit: i64) -> anyhow::Result<Vec<AuditDto>> {
    let conn = db.conn.lock().expect("db mutex");
    let mut stmt = conn.prepare(
        "SELECT id, ts, actor, action, target, detail, ip FROM audit_events \
         ORDER BY ts DESC, id DESC LIMIT ?1",
    )?;
    let rows = stmt.query_map([limit.clamp(1, 500)], |r| {
        Ok(AuditDto {
            id: r.get(0)?,
            ts: r.get(1)?,
            actor: r.get(2)?,
            action: r.get(3)?,
            target: r.get(4)?,
            detail: r.get(5)?,
            ip: r.get(6)?,
        })
    })?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}

// --- Alertas -------------------------------------------------------------------

#[derive(Debug, Clone, Serialize)]
pub struct AlertDto {
    pub id: String,
    pub ts: String,
    pub severity: String,
    pub kind: String,
    pub title: String,
    pub message: String,
    pub request_id: Option<String>,
    pub key_id: Option<String>,
    pub status: String,
    pub resolved_at: Option<String>,
}

#[allow(clippy::too_many_arguments)]
pub fn create_alert(
    db: &Database,
    severity: &str,
    kind: &str,
    title: &str,
    message: &str,
    request_id: Option<&str>,
    key_id: Option<&str>,
) -> anyhow::Result<AlertDto> {
    let dto = AlertDto {
        id: new_id("alr"),
        ts: now(),
        severity: severity.to_string(),
        kind: kind.to_string(),
        title: title.to_string(),
        message: message.to_string(),
        request_id: request_id.map(str::to_string),
        key_id: key_id.map(str::to_string),
        status: "open".to_string(),
        resolved_at: None,
    };
    let conn = db.conn.lock().expect("db mutex");
    conn.execute(
        "INSERT INTO alerts (id, ts, severity, kind, title, message, request_id, key_id, status) \
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,'open')",
        rusqlite::params![
            dto.id,
            dto.ts,
            dto.severity,
            dto.kind,
            dto.title,
            dto.message,
            dto.request_id,
            dto.key_id
        ],
    )?;
    Ok(dto)
}

pub fn list_alerts(
    db: &Database,
    status: Option<String>,
    limit: i64,
) -> anyhow::Result<Vec<AlertDto>> {
    let conn = db.conn.lock().expect("db mutex");
    let (sql, has_status) = if status
        .as_deref()
        .is_some_and(|s| !s.is_empty() && s != "all")
    {
        (
            "SELECT id, ts, severity, kind, title, message, request_id, key_id, status, resolved_at \
             FROM alerts WHERE status = ?1 ORDER BY ts DESC, id DESC LIMIT ?2",
            true,
        )
    } else {
        (
            "SELECT id, ts, severity, kind, title, message, request_id, key_id, status, resolved_at \
             FROM alerts ORDER BY ts DESC, id DESC LIMIT ?1",
            false,
        )
    };

    let map = |r: &rusqlite::Row<'_>| {
        Ok(AlertDto {
            id: r.get(0)?,
            ts: r.get(1)?,
            severity: r.get(2)?,
            kind: r.get(3)?,
            title: r.get(4)?,
            message: r.get(5)?,
            request_id: r.get(6)?,
            key_id: r.get(7)?,
            status: r.get(8)?,
            resolved_at: r.get(9)?,
        })
    };

    let mut out = Vec::new();
    if has_status {
        let mut stmt = conn.prepare(sql)?;
        let status = status.unwrap_or_default();
        let rows = stmt.query_map(rusqlite::params![status, limit.clamp(1, 500)], map)?;
        for r in rows {
            out.push(r?);
        }
    } else {
        let mut stmt = conn.prepare(sql)?;
        let rows = stmt.query_map([limit.clamp(1, 500)], map)?;
        for r in rows {
            out.push(r?);
        }
    }
    Ok(out)
}

pub fn resolve_alert(db: &Database, id: &str) -> anyhow::Result<Option<AlertDto>> {
    {
        let conn = db.conn.lock().expect("db mutex");
        conn.execute(
            "UPDATE alerts SET status='resolved', resolved_at=?2 WHERE id=?1",
            rusqlite::params![id, now()],
        )?;
    }
    let conn = db.conn.lock().expect("db mutex");
    let row = conn
        .query_row(
            "SELECT id, ts, severity, kind, title, message, request_id, key_id, status, resolved_at \
             FROM alerts WHERE id = ?1",
            [id],
            |r| {
                Ok(AlertDto {
                    id: r.get(0)?,
                    ts: r.get(1)?,
                    severity: r.get(2)?,
                    kind: r.get(3)?,
                    title: r.get(4)?,
                    message: r.get(5)?,
                    request_id: r.get(6)?,
                    key_id: r.get(7)?,
                    status: r.get(8)?,
                    resolved_at: r.get(9)?,
                })
            },
        )
        .optional()?;
    Ok(row)
}

// --- Aprobaciones --------------------------------------------------------------

#[derive(Debug, Clone, Serialize)]
pub struct ApprovalDto {
    pub id: String,
    pub ts: String,
    pub request_id: Option<String>,
    pub key_id: Option<String>,
    pub server: Option<String>,
    pub tool: String,
    pub arguments: Option<String>,
    pub reason: Option<String>,
    pub status: String,
    pub decided_at: Option<String>,
    pub decided_by: Option<String>,
}

#[allow(clippy::too_many_arguments)]
pub fn create_approval(
    db: &Database,
    request_id: &str,
    key_id: Option<&str>,
    server: Option<&str>,
    tool: &str,
    arguments: Option<&str>,
    reason: &str,
) -> anyhow::Result<ApprovalDto> {
    let dto = ApprovalDto {
        id: new_id("apr"),
        ts: now(),
        request_id: Some(request_id.to_string()),
        key_id: key_id.map(str::to_string),
        server: server.map(str::to_string),
        tool: tool.to_string(),
        arguments: arguments.map(str::to_string),
        reason: Some(reason.to_string()),
        status: "pending".to_string(),
        decided_at: None,
        decided_by: None,
    };
    let conn = db.conn.lock().expect("db mutex");
    conn.execute(
        "INSERT INTO approvals (id, ts, request_id, key_id, server, tool, arguments, reason, status) \
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,'pending')",
        rusqlite::params![
            dto.id, dto.ts, dto.request_id, dto.key_id, dto.server, dto.tool,
            dto.arguments, dto.reason
        ],
    )?;
    Ok(dto)
}

pub fn list_approvals(
    db: &Database,
    status: Option<String>,
    limit: i64,
) -> anyhow::Result<Vec<ApprovalDto>> {
    let conn = db.conn.lock().expect("db mutex");
    let filter = status.filter(|s| !s.is_empty() && s != "all");
    let (sql, has) = if filter.is_some() {
        (
            "SELECT id, ts, request_id, key_id, server, tool, arguments, reason, status, decided_at, decided_by \
             FROM approvals WHERE status = ?1 ORDER BY ts DESC, id DESC LIMIT ?2",
            true,
        )
    } else {
        (
            "SELECT id, ts, request_id, key_id, server, tool, arguments, reason, status, decided_at, decided_by \
             FROM approvals ORDER BY ts DESC, id DESC LIMIT ?1",
            false,
        )
    };

    let map = |r: &rusqlite::Row<'_>| {
        Ok(ApprovalDto {
            id: r.get(0)?,
            ts: r.get(1)?,
            request_id: r.get(2)?,
            key_id: r.get(3)?,
            server: r.get(4)?,
            tool: r.get(5)?,
            arguments: r.get(6)?,
            reason: r.get(7)?,
            status: r.get(8)?,
            decided_at: r.get(9)?,
            decided_by: r.get(10)?,
        })
    };

    let mut out = Vec::new();
    if has {
        let mut stmt = conn.prepare(sql)?;
        let rows = stmt.query_map(rusqlite::params![filter.unwrap(), limit.clamp(1, 500)], map)?;
        for r in rows {
            out.push(r?);
        }
    } else {
        let mut stmt = conn.prepare(sql)?;
        let rows = stmt.query_map([limit.clamp(1, 500)], map)?;
        for r in rows {
            out.push(r?);
        }
    }
    Ok(out)
}

pub fn decide_approval(
    db: &Database,
    id: &str,
    approve: bool,
    actor: &str,
) -> anyhow::Result<Option<ApprovalDto>> {
    let status = if approve { "approved" } else { "denied" };
    {
        let conn = db.conn.lock().expect("db mutex");
        conn.execute(
            "UPDATE approvals SET status=?2, decided_at=?3, decided_by=?4 WHERE id=?1 AND status='pending'",
            rusqlite::params![id, status, now(), actor],
        )?;
    }
    let conn = db.conn.lock().expect("db mutex");
    let row = conn
        .query_row(
            "SELECT id, ts, request_id, key_id, server, tool, arguments, reason, status, decided_at, decided_by \
             FROM approvals WHERE id = ?1",
            [id],
            |r| {
                Ok(ApprovalDto {
                    id: r.get(0)?,
                    ts: r.get(1)?,
                    request_id: r.get(2)?,
                    key_id: r.get(3)?,
                    server: r.get(4)?,
                    tool: r.get(5)?,
                    arguments: r.get(6)?,
                    reason: r.get(7)?,
                    status: r.get(8)?,
                    decided_at: r.get(9)?,
                    decided_by: r.get(10)?,
                })
            },
        )
        .optional()?;
    Ok(row)
}

// --- Servidores MCP ------------------------------------------------------------

#[derive(Debug, Clone, Serialize)]
pub struct McpServerDto {
    pub id: String,
    pub name: String,
    pub transport: String,
    pub command: Option<String>,
    pub args: Vec<String>,
    pub url: Option<String>,
    pub env: HashMap<String, String>,
    pub enabled: bool,
    pub default_action: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Deserialize, Default)]
#[serde(default)]
pub struct McpServerInput {
    pub name: String,
    pub transport: String,
    pub command: Option<String>,
    pub args: Option<Vec<String>>,
    pub url: Option<String>,
    pub env: Option<HashMap<String, String>>,
    pub enabled: Option<bool>,
    pub default_action: Option<String>,
}

struct McpRow {
    id: String,
    name: String,
    transport: String,
    command: Option<String>,
    args: Option<String>,
    url: Option<String>,
    env: Option<String>,
    enabled: i64,
    default_action: String,
    created_at: String,
    updated_at: String,
}

const MCP_COLS: &str =
    "id, name, transport, command, args, url, env, enabled, default_action, created_at, updated_at";

fn map_mcp(row: &rusqlite::Row<'_>) -> rusqlite::Result<McpRow> {
    Ok(McpRow {
        id: row.get(0)?,
        name: row.get(1)?,
        transport: row.get(2)?,
        command: row.get(3)?,
        args: row.get(4)?,
        url: row.get(5)?,
        env: row.get(6)?,
        enabled: row.get(7)?,
        default_action: row.get(8)?,
        created_at: row.get(9)?,
        updated_at: row.get(10)?,
    })
}

fn mcp_to_dto(r: McpRow) -> McpServerDto {
    let args: Vec<String> = r
        .args
        .as_deref()
        .and_then(|s| serde_json::from_str(s).ok())
        .unwrap_or_default();
    let env = parse_json_object(&r.env)
        .into_iter()
        .filter_map(|(k, v)| v.as_str().map(|s| (k, s.to_string())))
        .collect();
    McpServerDto {
        id: r.id,
        name: r.name,
        transport: r.transport,
        command: r.command,
        args,
        url: r.url,
        env,
        enabled: r.enabled != 0,
        default_action: r.default_action,
        created_at: r.created_at,
        updated_at: r.updated_at,
    }
}

pub fn list_mcp_servers(db: &Database) -> anyhow::Result<Vec<McpServerDto>> {
    let conn = db.conn.lock().expect("db mutex");
    let mut stmt = conn.prepare(&format!(
        "SELECT {MCP_COLS} FROM mcp_servers ORDER BY name ASC"
    ))?;
    let rows = stmt.query_map([], map_mcp)?;
    let mut out = Vec::new();
    for r in rows {
        out.push(mcp_to_dto(r?));
    }
    Ok(out)
}

pub fn upsert_mcp_server(
    db: &Database,
    id: Option<&str>,
    input: &McpServerInput,
) -> anyhow::Result<McpServerDto> {
    if input.name.trim().is_empty() {
        anyhow::bail!("el nombre del servidor es obligatorio");
    }
    let transport = if input.transport.is_empty() {
        "stdio"
    } else {
        &input.transport
    };
    let default_action = input
        .default_action
        .clone()
        .unwrap_or_else(|| "review".into());
    let enabled = input.enabled.unwrap_or(true) as i64;
    let args_json = serde_json::to_string(input.args.as_deref().unwrap_or(&[]))?;
    let env_json = serde_json::to_string(&input.env.clone().unwrap_or_default())?;
    let ts = now();

    let target = match id {
        Some(existing) => {
            let conn = db.conn.lock().expect("db mutex");
            let n = conn.execute(
                "UPDATE mcp_servers SET name=?2, transport=?3, command=?4, args=?5, url=?6, env=?7, \
                 enabled=?8, default_action=?9, updated_at=?10 WHERE id=?1",
                rusqlite::params![
                    existing, input.name.trim(), transport, input.command, args_json, input.url,
                    env_json, enabled, default_action, ts
                ],
            )?;
            if n == 0 {
                anyhow::bail!("servidor MCP no encontrado");
            }
            existing.to_string()
        }
        None => {
            let new_id = new_id("mcp");
            let conn = db.conn.lock().expect("db mutex");
            conn.execute(
                "INSERT INTO mcp_servers (id, name, transport, command, args, url, env, enabled, \
                 default_action, created_at, updated_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11)",
                rusqlite::params![
                    new_id, input.name.trim(), transport, input.command, args_json, input.url,
                    env_json, enabled, default_action, ts, ts
                ],
            )?;
            new_id
        }
    };

    let conn = db.conn.lock().expect("db mutex");
    let row = conn.query_row(
        &format!("SELECT {MCP_COLS} FROM mcp_servers WHERE id = ?1"),
        [&target],
        map_mcp,
    )?;
    Ok(mcp_to_dto(row))
}

pub fn delete_mcp_server(db: &Database, id: &str) -> anyhow::Result<bool> {
    let conn = db.conn.lock().expect("db mutex");
    Ok(conn.execute("DELETE FROM mcp_servers WHERE id = ?1", [id])? > 0)
}
