//! Registro de tráfico, hallazgos y agregaciones para el dashboard.

use rusqlite::{params_from_iter, types::Value as SqlValue, OptionalExtension};
use serde::Serialize;
use serde_json::json;

use super::{month_start, new_id, now, now_minus, Database};
use crate::policy::Detection;

#[derive(Debug, Clone, Serialize)]
pub struct FindingDto {
    pub id: String,
    pub ts: String,
    pub request_id: Option<String>,
    pub detector: String,
    pub category: Option<String>,
    pub rule_id: Option<String>,
    pub severity: String,
    pub action: String,
    pub message: String,
    pub location: Option<String>,
    pub matched: Option<String>,
    pub score: Option<f64>,
}

#[derive(Debug, Clone, Serialize)]
pub struct RequestSummaryDto {
    pub id: String,
    pub ts: String,
    pub key_id: Option<String>,
    pub key_name: Option<String>,
    pub app: Option<String>,
    pub provider: Option<String>,
    pub model: Option<String>,
    pub stream: bool,
    pub method: Option<String>,
    pub path: Option<String>,
    pub status_code: Option<i64>,
    pub latency_ms: Option<i64>,
    pub prompt_tokens: Option<i64>,
    pub completion_tokens: Option<i64>,
    pub total_tokens: Option<i64>,
    pub cost_usd: Option<f64>,
    pub decision: String,
    pub blocked: bool,
    pub reason: Option<String>,
    pub client_ip: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct RequestDetailDto {
    #[serde(flatten)]
    pub summary: RequestSummaryDto,
    pub request_excerpt: Option<String>,
    pub response_excerpt: Option<String>,
    pub findings: Vec<FindingDto>,
}

/// Datos necesarios para insertar una petición ya procesada.
pub struct NewRequest<'a> {
    pub id: &'a str,
    pub ts: &'a str,
    pub key_id: Option<&'a str>,
    pub key_name: Option<&'a str>,
    pub app: Option<&'a str>,
    pub provider: Option<&'a str>,
    pub model: Option<&'a str>,
    pub stream: bool,
    pub method: &'a str,
    pub path: &'a str,
    pub status_code: Option<i64>,
    pub latency_ms: i64,
    pub prompt_tokens: Option<i64>,
    pub completion_tokens: Option<i64>,
    pub total_tokens: Option<i64>,
    pub cost_usd: Option<f64>,
    pub decision: &'a str,
    pub blocked: bool,
    pub reason: Option<&'a str>,
    pub client_ip: Option<&'a str>,
    pub request_excerpt: Option<&'a str>,
    pub response_excerpt: Option<&'a str>,
}

fn row_to_summary(row: &rusqlite::Row<'_>) -> rusqlite::Result<RequestSummaryDto> {
    Ok(RequestSummaryDto {
        id: row.get("id")?,
        ts: row.get("ts")?,
        key_id: row.get("key_id")?,
        key_name: row.get("key_name")?,
        app: row.get("app")?,
        provider: row.get("provider")?,
        model: row.get("model")?,
        stream: row.get::<_, i64>("stream")? != 0,
        method: row.get("method")?,
        path: row.get("path")?,
        status_code: row.get("status_code")?,
        latency_ms: row.get("latency_ms")?,
        prompt_tokens: row.get("prompt_tokens")?,
        completion_tokens: row.get("completion_tokens")?,
        total_tokens: row.get("total_tokens")?,
        cost_usd: row.get("cost_usd")?,
        decision: row.get("decision")?,
        blocked: row.get::<_, i64>("blocked")? != 0,
        reason: row.get("reason")?,
        client_ip: row.get("client_ip")?,
    })
}

fn row_to_finding(row: &rusqlite::Row<'_>) -> rusqlite::Result<FindingDto> {
    Ok(FindingDto {
        id: row.get("id")?,
        ts: row.get("ts")?,
        request_id: row.get("request_id")?,
        detector: row.get("detector")?,
        category: row.get("category")?,
        rule_id: row.get("rule_id")?,
        severity: row.get("severity")?,
        action: row.get("action")?,
        message: row.get("message")?,
        location: row.get("location")?,
        matched: row.get("matched")?,
        score: row.get("score")?,
    })
}

const REQ_SELECT: &str = "SELECT id, ts, key_id, key_name, app, provider, model, stream, method, \
    path, status_code, latency_ms, prompt_tokens, completion_tokens, total_tokens, cost_usd, \
    decision, blocked, reason, client_ip, request_excerpt, response_excerpt FROM requests";

const FINDING_SELECT: &str = "SELECT id, ts, request_id, detector, category, rule_id, severity, \
    action, message, location, matched, score FROM findings";

pub fn insert_request(
    db: &Database,
    req: &NewRequest<'_>,
    findings: &[Detection],
) -> anyhow::Result<()> {
    let conn = db.conn.lock().expect("db mutex");
    conn.execute(
        "INSERT INTO requests (id, ts, key_id, key_name, app, provider, model, stream, method, \
         path, status_code, latency_ms, prompt_tokens, completion_tokens, total_tokens, cost_usd, \
         decision, blocked, reason, client_ip, request_excerpt, response_excerpt) \
         VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20,?21,?22)",
        rusqlite::params![
            req.id,
            req.ts,
            req.key_id,
            req.key_name,
            req.app,
            req.provider,
            req.model,
            req.stream as i64,
            req.method,
            req.path,
            req.status_code,
            req.latency_ms,
            req.prompt_tokens,
            req.completion_tokens,
            req.total_tokens,
            req.cost_usd,
            req.decision,
            req.blocked as i64,
            req.reason,
            req.client_ip,
            req.request_excerpt,
            req.response_excerpt,
        ],
    )?;

    for d in findings {
        conn.execute(
            "INSERT INTO findings (id, ts, request_id, detector, category, rule_id, severity, \
             action, message, location, matched, score) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12)",
            rusqlite::params![
                new_id("fnd"),
                now(),
                req.id,
                d.detector,
                d.category,
                d.rule_id,
                d.severity,
                d.action,
                d.message,
                d.location,
                d.matched,
                d.score,
            ],
        )?;
    }
    Ok(())
}

#[allow(clippy::too_many_arguments)]
pub fn list_requests(
    db: &Database,
    limit: i64,
    offset: i64,
    blocked: Option<bool>,
    model: Option<String>,
    key_id: Option<String>,
    q: Option<String>,
) -> anyhow::Result<(Vec<RequestSummaryDto>, i64)> {
    let mut where_sql = String::from("WHERE 1=1");
    let mut args: Vec<SqlValue> = Vec::new();

    if let Some(b) = blocked {
        where_sql.push_str(" AND blocked = ?");
        args.push(SqlValue::from(b as i64));
    }
    if let Some(m) = model.filter(|s| !s.trim().is_empty()) {
        where_sql.push_str(" AND model = ?");
        args.push(SqlValue::from(m));
    }
    if let Some(k) = key_id.filter(|s| !s.trim().is_empty()) {
        where_sql.push_str(" AND key_id = ?");
        args.push(SqlValue::from(k));
    }
    if let Some(term) = q.filter(|s| !s.trim().is_empty()) {
        where_sql.push_str(" AND (model LIKE ? OR path LIKE ? OR key_name LIKE ? OR request_excerpt LIKE ? OR reason LIKE ?)");
        let like = format!("%{term}%");
        for _ in 0..5 {
            args.push(SqlValue::from(like.clone()));
        }
    }

    let conn = db.conn.lock().expect("db mutex");

    let total: i64 = conn.query_row(
        &format!("SELECT COUNT(*) FROM requests {where_sql}"),
        params_from_iter(args.clone()),
        |r| r.get(0),
    )?;

    let mut query_args = args.clone();
    query_args.push(SqlValue::from(limit.clamp(1, 500)));
    query_args.push(SqlValue::from(offset.max(0)));

    let sql = format!("{REQ_SELECT} {where_sql} ORDER BY ts DESC, id DESC LIMIT ? OFFSET ?");
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map(params_from_iter(query_args), row_to_summary)?;
    let mut items = Vec::new();
    for r in rows {
        items.push(r?);
    }
    Ok((items, total))
}

pub fn get_request(db: &Database, id: &str) -> anyhow::Result<Option<RequestDetailDto>> {
    let conn = db.conn.lock().expect("db mutex");
    let summary = conn
        .query_row(&format!("{REQ_SELECT} WHERE id = ?1"), [id], row_to_summary)
        .optional()?;
    let summary = match summary {
        Some(s) => s,
        None => return Ok(None),
    };

    let request_excerpt: Option<String> = conn
        .query_row(
            "SELECT request_excerpt FROM requests WHERE id = ?1",
            [id],
            |r| r.get(0),
        )
        .optional()?
        .flatten();
    let response_excerpt: Option<String> = conn
        .query_row(
            "SELECT response_excerpt FROM requests WHERE id = ?1",
            [id],
            |r| r.get(0),
        )
        .optional()?
        .flatten();

    let mut stmt = conn.prepare(&format!(
        "{FINDING_SELECT} WHERE request_id = ?1 ORDER BY ts ASC"
    ))?;
    let rows = stmt.query_map([id], row_to_finding)?;
    let mut findings = Vec::new();
    for r in rows {
        findings.push(r?);
    }

    Ok(Some(RequestDetailDto {
        summary,
        request_excerpt,
        response_excerpt,
        findings,
    }))
}

pub fn list_findings(
    db: &Database,
    limit: i64,
    detector: Option<String>,
    severity: Option<String>,
) -> anyhow::Result<Vec<FindingDto>> {
    let mut sql = format!("{FINDING_SELECT} WHERE 1=1");
    let mut args: Vec<SqlValue> = Vec::new();
    if let Some(d) = detector.filter(|s| !s.trim().is_empty()) {
        sql.push_str(" AND detector = ?");
        args.push(SqlValue::from(d));
    }
    if let Some(s) = severity.filter(|v| !v.trim().is_empty()) {
        sql.push_str(" AND severity = ?");
        args.push(SqlValue::from(s));
    }
    sql.push_str(" ORDER BY ts DESC, id DESC LIMIT ?");
    args.push(SqlValue::from(limit.clamp(1, 500)));

    let conn = db.conn.lock().expect("db mutex");
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map(params_from_iter(args), row_to_finding)?;
    let mut out = Vec::new();
    for r in rows {
        out.push(r?);
    }
    Ok(out)
}

pub fn monthly_spend(db: &Database, key_id: Option<&str>) -> f64 {
    let start = month_start();
    let conn = match db.conn.lock() {
        Ok(c) => c,
        Err(_) => return 0.0,
    };
    let result: rusqlite::Result<f64> = match key_id {
        Some(k) => conn.query_row(
            "SELECT COALESCE(SUM(cost_usd),0) FROM requests WHERE ts >= ?1 AND key_id = ?2",
            rusqlite::params![start, k],
            |r| r.get(0),
        ),
        None => conn.query_row(
            "SELECT COALESCE(SUM(cost_usd),0) FROM requests WHERE ts >= ?1",
            [start],
            |r| r.get(0),
        ),
    };
    result.unwrap_or(0.0)
}

/// Construye el objeto `Overview` con la forma exacta del contrato.
pub fn overview(db: &Database, range: &str) -> anyhow::Result<serde_json::Value> {
    let (days, hours, bucket_fmt, step_hours) = match range {
        "7d" => (7i64, 0i64, "%Y-%m-%dT00:00:00Z", 24i64),
        "30d" => (30, 0, "%Y-%m-%dT00:00:00Z", 24),
        _ => (0, 24, "%Y-%m-%dT%H:00:00Z", 1),
    };
    let since = now_minus(days, hours);

    let conn = db.conn.lock().expect("db mutex");

    let (requests, blocked, tokens_in, tokens_out, tokens_total, cost, avg_latency): (
        i64,
        i64,
        i64,
        i64,
        i64,
        f64,
        f64,
    ) = conn.query_row(
        "SELECT COUNT(*), COALESCE(SUM(blocked),0), COALESCE(SUM(prompt_tokens),0), \
         COALESCE(SUM(completion_tokens),0), COALESCE(SUM(total_tokens),0), \
         COALESCE(SUM(cost_usd),0), COALESCE(AVG(latency_ms),0) FROM requests WHERE ts >= ?1",
        [&since],
        |r| {
            Ok((
                r.get(0)?,
                r.get(1)?,
                r.get(2)?,
                r.get(3)?,
                r.get(4)?,
                r.get(5)?,
                r.get(6)?,
            ))
        },
    )?;

    let findings_count: i64 = conn.query_row(
        "SELECT COUNT(*) FROM findings WHERE ts >= ?1",
        [&since],
        |r| r.get(0),
    )?;

    // Series temporales.
    let mut stmt = conn.prepare(&format!(
        "SELECT strftime(?1, ts) AS bucket, COUNT(*), COALESCE(SUM(blocked),0), \
         COALESCE(SUM(total_tokens),0), COALESCE(SUM(cost_usd),0) \
         FROM requests WHERE ts >= ?2 GROUP BY bucket ORDER BY bucket"
    ))?;
    let series_rows = stmt.query_map(rusqlite::params![bucket_fmt, since], |r| {
        Ok((
            r.get::<_, String>(0)?,
            r.get::<_, i64>(1)?,
            r.get::<_, i64>(2)?,
            r.get::<_, i64>(3)?,
            r.get::<_, f64>(4)?,
        ))
    })?;
    let mut map = std::collections::BTreeMap::new();
    for row in series_rows {
        let (b, req, blk, tok, c) = row?;
        map.insert(b, (req, blk, tok, c));
    }
    drop(stmt);

    // Rellenar huecos del intervalo.
    let mut series = Vec::new();
    let start_dt = chrono::DateTime::parse_from_rfc3339(&since)
        .map(|d| d.with_timezone(&chrono::Utc))
        .unwrap_or_else(|_| chrono::Utc::now() - chrono::Duration::hours(24));
    let buckets = if step_hours == 1 { 24 } else { days };
    for i in 0..buckets {
        let t = start_dt + chrono::Duration::hours(step_hours * i);
        let key = if step_hours == 1 {
            t.format("%Y-%m-%dT%H:00:00Z").to_string()
        } else {
            t.format("%Y-%m-%dT00:00:00Z").to_string()
        };
        let (req, blk, tok, c) = map.get(&key).copied().unwrap_or((0, 0, 0, 0.0));
        series.push(json!({
            "ts": key,
            "requests": req,
            "blocked": blk,
            "tokens": tok,
            "cost": (c * 1e6).round() / 1e6,
        }));
    }

    // Top modelos.
    let mut model_stmt = conn.prepare(
        "SELECT COALESCE(model,'unknown') AS m, COUNT(*), COALESCE(SUM(total_tokens),0), \
         COALESCE(SUM(cost_usd),0) FROM requests WHERE ts >= ?1 GROUP BY m ORDER BY COUNT(*) DESC LIMIT 8",
    )?;
    let models = model_stmt
        .query_map([&since], |r| {
            Ok(json!({
                "model": r.get::<_, String>(0)?,
                "requests": r.get::<_, i64>(1)?,
                "tokens": r.get::<_, i64>(2)?,
                "cost": r.get::<_, f64>(3)?,
            }))
        })?
        .filter_map(|r| r.ok())
        .collect::<Vec<_>>();
    drop(model_stmt);

    // Detectores.
    let mut det_stmt = conn.prepare(
        "SELECT detector, COUNT(*), COALESCE(SUM(CASE WHEN action='block' THEN 1 ELSE 0 END),0) \
         FROM findings WHERE ts >= ?1 GROUP BY detector ORDER BY COUNT(*) DESC",
    )?;
    let detectors = det_stmt
        .query_map([&since], |r| {
            Ok(json!({
                "detector": r.get::<_, String>(0)?,
                "count": r.get::<_, i64>(1)?,
                "blocked": r.get::<_, i64>(2)?,
            }))
        })?
        .filter_map(|r| r.ok())
        .collect::<Vec<_>>();
    drop(det_stmt);
    drop(conn);

    let recent = list_findings(db, 8, None, None)?;
    let block_rate = if requests > 0 {
        (blocked as f64 / requests as f64 * 1000.0).round() / 1000.0
    } else {
        0.0
    };

    Ok(json!({
        "range": range,
        "totals": {
            "requests": requests,
            "blocked": blocked,
            "findings": findings_count,
            "tokens_in": tokens_in,
            "tokens_out": tokens_out,
            "tokens_total": tokens_total,
            "cost_usd": (cost * 1e6).round() / 1e6,
            "avg_latency_ms": avg_latency.round() as i64,
            "block_rate": block_rate,
        },
        "series": series,
        "models": models,
        "detectors": detectors,
        "recent_findings": recent,
    }))
}
