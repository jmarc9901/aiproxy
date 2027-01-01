//! Informes exportables: cumplimiento RGPD / UE AI Act con evidencia real.

use std::collections::HashMap;

use axum::extract::{Query, State};
use axum::http::header;
use axum::http::HeaderMap;
use axum::response::{IntoResponse, Response};
use axum::Json;
use serde_json::{json, Value};

use crate::db::{governance, keys, providers, records};
use crate::error::AppResult;
use crate::state::AppState;

use super::require_admin;

#[derive(Clone)]
struct Control {
    id: &'static str,
    area: &'static str,
    requirement: &'static str,
    status: &'static str, // implemented | partial | planned
    evidence: String,
}

/// `GET /api/v1/reports/compliance?format=md|json&range=30d`
pub async fn compliance(
    State(state): State<AppState>,
    headers: HeaderMap,
    Query(q): Query<HashMap<String, String>>,
) -> AppResult<Response> {
    require_admin(&state, &headers)?;

    let range = q.get("range").map(String::as_str).unwrap_or("30d");
    let format = q.get("format").map(String::as_str).unwrap_or("json");
    let policy = state.policy_snapshot().await;

    let overview = records::overview(&state.db, range)?;
    let alerts = governance::list_alerts(&state.db, None, 5_000)?;
    let approvals = governance::list_approvals(&state.db, None, 5_000)?;
    let audit = governance::list_audit(&state.db, 5_000)?;
    let api_keys = keys::list(&state.db)?;
    let providers = providers::list(&state.db)?;

    let open_alerts = alerts.iter().filter(|a| a.status == "open").count();
    let pending_approvals = approvals.iter().filter(|a| a.status == "pending").count();
    let active_keys = api_keys.iter().filter(|k| k.enabled).count();
    let enabled_providers = providers.iter().filter(|p| p.enabled).count();

    let totals = overview.get("totals").cloned().unwrap_or(json!({}));
    let detectors = overview
        .get("detectors")
        .cloned()
        .unwrap_or_else(|| json!([]));

    let controls = vec![
        Control {
            id: "SEC-01",
            area: "Protección de secretos en reposo",
            requirement: "RGPD art. 32 · cifrado de datos sensibles",
            status: "implemented",
            evidence: "Claves de proveedor cifradas con AES-256-GCM y clave maestra local (master.key).".into(),
        },
        Control {
            id: "SEC-02",
            area: "Credenciales de acceso de clientes",
            requirement: "RGPD art. 32 · seudonimización",
            status: "implemented",
            evidence: format!("Claves virtuales almacenadas como hash SHA-256; {active_keys} claves activas."),
        },
        Control {
            id: "AUD-01",
            area: "Registro y trazabilidad",
            requirement: "RGPD art. 30 · UE AI Act art. 12 (registros)",
            status: "implemented",
            evidence: format!("{} eventos de auditoría, {} alertas ({} abiertas), {} aprobaciones ({} pendientes).", audit.len(), alerts.len(), open_alerts, approvals.len(), pending_approvals),
        },
        Control {
            id: "DLP-01",
            area: "Datos personales en prompts/respuestas",
            requirement: "RGPD art. 5.1.f · minimización",
            status: if policy.pii.enabled { "implemented" } else { "partial" },
            evidence: format!("Detector PII {}; acción '{}'; entidades: {}.", if policy.pii.enabled { "activo" } else { "desactivado" }, policy.pii.action, policy.pii.entities.join(", ")),
        },
        Control {
            id: "DLP-02",
            area: "Fuga de credenciales",
            requirement: "RGPD art. 32 · confidencialidad",
            status: if policy.secrets.enabled { "implemented" } else { "partial" },
            evidence: format!("Detector de secretos {}; acción '{}'.", if policy.secrets.enabled { "activo" } else { "desactivado" }, policy.secrets.action),
        },
        Control {
            id: "AIS-01",
            area: "Seguridad de la IA / prompt injection",
            requirement: "UE AI Act art. 15 · robustez",
            status: if policy.injection.enabled { "implemented" } else { "partial" },
            evidence: format!("Detector de inyección {} (umbral {}); acción '{}'.", if policy.injection.enabled { "activo" } else { "desactivado" }, policy.injection.threshold, policy.injection.action),
        },
        Control {
            id: "AGT-01",
            area: "Supervisión de agentes y herramientas (MCP)",
            requirement: "UE AI Act art. 14 · supervisión humana",
            status: if policy.mcp.enabled { "implemented" } else { "partial" },
            evidence: format!("Gobierno MCP {}; acción por defecto '{}'; {} reglas; {} aprobaciones pendientes.", if policy.mcp.enabled { "activo" } else { "desactivado" }, policy.mcp.default_action, policy.mcp.tool_rules.len(), pending_approvals),
        },
        Control {
            id: "NET-01",
            area: "Control de acceso a la consola",
            requirement: "RGPD art. 32 · control de acceso",
            status: "implemented",
            evidence: "API de gestión protegida con token de administrador; CORS restringido a orígenes locales de desarrollo; cabeceras CSP/X-Frame/nosniff.".into(),
        },
        Control {
            id: "OPS-01",
            area: "Límites de uso y coste",
            requirement: "UE AI Act art. 15 · contención de uso",
            status: "implemented",
            evidence: format!("Rate limit {} rpm; presupuesto por defecto {} USD (acción: {}).", policy.rate_limit.default_rpm, policy.budget.default_monthly_usd.map(|v| v.to_string()).unwrap_or_else(|| "sin límite".into()), policy.budget.on_exceed),
        },
        Control {
            id: "PRV-01",
            area: "Residencia y minimización de datos",
            requirement: "RGPD art. 5 · local-first",
            status: "implemented",
            evidence: "Tráfico y registros permanecen en la infraestructura del usuario; los payloads almacenados se redactan y truncan; sin telemetría.".into(),
        },
        Control {
            id: "NET-02",
            area: "Cifrado en tránsito (TLS)",
            requirement: "RGPD art. 32 · integridad/confidencialidad",
            status: "partial",
            evidence: "AIProxy escucha HTTP en localhost/red local; para exposición a red se documenta TLS con Caddy/Nginx delante.".into(),
        },
        Control {
            id: "IAM-01",
            area: "Identidades de equipo (RBAC/SSO)",
            requirement: "RGPD art. 32 · gestión de identidades",
            status: "planned",
            evidence: "Hoy existe un token admin y claves virtuales por aplicación; RBAC multiusuario, SSO y Postgres están en la hoja de ruta para la edición de equipo.".into(),
        },
    ];

    let generated = chrono::Utc::now()
        .format("%Y-%m-%d %H:%M:%S UTC")
        .to_string();
    let date_compact = chrono::Utc::now().format("%Y%m%d").to_string();

    let report = json!({
        "product": "AIProxy",
        "version": env!("CARGO_PKG_VERSION"),
        "generated_at": generated,
        "range": range,
        "summary": {
            "totals": totals,
            "detectors": detectors,
            "open_alerts": open_alerts,
            "pending_approvals": pending_approvals,
            "audit_events": audit.len(),
            "active_virtual_keys": active_keys,
            "enabled_providers": enabled_providers,
        },
        "policy": {
            "mode": policy.mode,
            "pii_enabled": policy.pii.enabled,
            "secrets_enabled": policy.secrets.enabled,
            "injection_enabled": policy.injection.enabled,
            "mcp_enabled": policy.mcp.enabled,
        },
        "controls": controls.iter().map(|c| json!({
            "id": c.id, "area": c.area, "requirement": c.requirement,
            "status": c.status, "evidence": c.evidence
        })).collect::<Vec<_>>(),
    });

    if format == "json" {
        return Ok(Json(report).into_response());
    }

    if format == "html" {
        let html = render_html(&report);
        return Ok(([(header::CONTENT_TYPE, "text/html; charset=utf-8")], html).into_response());
    }

    // --- Markdown ---
    let mut md = String::new();
    md.push_str(&format!(
        "# Informe de cumplimiento · AIProxy v{}\n\n",
        env!("CARGO_PKG_VERSION")
    ));
    md.push_str(&format!("- Generado: **{generated}**\n- Periodo: **{range}**\n- Autor: **Juan Marcos Bravo Medina — JMarc** · Hecho en Santiago de Cuba 🇨🇺\n\n"));

    md.push_str("## Resumen de operación\n\n");
    md.push_str("| Métrica | Valor |\n|---|---:|\n");
    let row = |k: &str, v: String| format!("| {k} | {v} |\n");
    md.push_str(&row(
        "Peticiones",
        totals
            .get("requests")
            .map(|v| v.to_string())
            .unwrap_or_default(),
    ));
    md.push_str(&row(
        "Bloqueos",
        totals
            .get("blocked")
            .map(|v| v.to_string())
            .unwrap_or_default(),
    ));
    md.push_str(&row(
        "Hallazgos",
        totals
            .get("findings")
            .map(|v| v.to_string())
            .unwrap_or_default(),
    ));
    md.push_str(&row(
        "Coste estimado (USD)",
        totals
            .get("cost_usd")
            .map(|v| v.to_string())
            .unwrap_or_default(),
    ));
    md.push_str(&row("Alertas abiertas", open_alerts.to_string()));
    md.push_str(&row(
        "Aprobaciones pendientes",
        pending_approvals.to_string(),
    ));
    md.push_str(&row("Eventos de auditoría", audit.len().to_string()));
    md.push_str(&row("Claves virtuales activas", active_keys.to_string()));
    md.push_str(&row(
        "Proveedores habilitados",
        enabled_providers.to_string(),
    ));
    md.push('\n');

    md.push_str("### Hallazgos por detector\n\n");
    if let Some(arr) = detectors.as_array() {
        if arr.is_empty() {
            md.push_str("_Sin hallazgos en el periodo._\n\n");
        } else {
            md.push_str("| Detector | Hallazgos | Bloqueos |\n|---|---:|---:|\n");
            for d in arr {
                md.push_str(&format!(
                    "| {} | {} | {} |\n",
                    d.get("detector").and_then(|v| v.as_str()).unwrap_or("-"),
                    d.get("count").map(|v| v.to_string()).unwrap_or_default(),
                    d.get("blocked").map(|v| v.to_string()).unwrap_or_default(),
                ));
            }
            md.push('\n');
        }
    }

    md.push_str("## Controles de cumplimiento (RGPD · UE AI Act)\n\n");
    md.push_str("| ID | Área | Referencia | Estado | Evidencia |\n|---|---|---|---|---|\n");
    let status_label = |s: &str| match s {
        "implemented" => "✅ Implementado",
        "partial" => "🟡 Parcial",
        _ => "🗓️ Planificado",
    };
    for c in &controls {
        let esc = |s: &str| s.replace('|', "\\|").replace('\n', " ");
        md.push_str(&format!(
            "| {} | {} | {} | {} | {} |\n",
            c.id,
            esc(c.area),
            esc(c.requirement),
            status_label(c.status),
            esc(&c.evidence),
        ));
    }
    md.push_str("\n---\n\n*Informe generado por AIProxy a partir de registros locales. No constituye una auditoría legal; para certificación formal (p. ej. ISO 42001 / RGPD) involucra a un auditor.*\n");

    let filename = format!("aiproxy-compliance-{range}-{date_compact}.md");
    let disposition = format!("attachment; filename=\"{filename}\"");
    Ok((
        [
            (header::CONTENT_TYPE, "text/markdown; charset=utf-8"),
            (header::CONTENT_DISPOSITION, disposition.as_str()),
        ],
        md,
    )
        .into_response())
}

/// Escapa texto para HTML.
fn esc_html(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
}

/// Renderiza un informe HTML autónomo e imprimible (el navegador puede guardarlo como PDF).
fn render_html(report: &Value) -> String {
    let g = |path: &str| -> String {
        let mut cur = report;
        for part in path.split('.') {
            cur = cur.get(part).unwrap_or(&Value::Null);
        }
        match cur {
            Value::String(s) => esc_html(s),
            Value::Null => "—".to_string(),
            other => esc_html(&other.to_string()),
        }
    };

    let status_badge = |s: &str| match s {
        "implemented" => "<span class=\"b ok\">✅ Implementado</span>",
        "partial" => "<span class=\"b warn\">🟡 Parcial</span>",
        _ => "<span class=\"b plan\">🗓️ Planificado</span>",
    };

    let mut rows = String::new();
    if let Some(controls) = report.get("controls").and_then(|c| c.as_array()) {
        for c in controls {
            let status = c
                .get("status")
                .and_then(|v| v.as_str())
                .unwrap_or("planned");
            rows.push_str(&format!(
                "<tr><td class=\"mono\">{}</td><td>{}</td><td class=\"mut\">{}</td><td>{}</td><td>{}</td></tr>",
                esc_html(c.get("id").and_then(|v| v.as_str()).unwrap_or("")),
                esc_html(c.get("area").and_then(|v| v.as_str()).unwrap_or("")),
                esc_html(c.get("requirement").and_then(|v| v.as_str()).unwrap_or("")),
                status_badge(status),
                esc_html(c.get("evidence").and_then(|v| v.as_str()).unwrap_or("")),
            ));
        }
    }

    let mut detector_rows = String::new();
    if let Some(dets) = report
        .pointer("/summary/detectors")
        .and_then(|d| d.as_array())
    {
        for d in dets {
            detector_rows.push_str(&format!(
                "<tr><td>{}</td><td>{}</td><td>{}</td></tr>",
                esc_html(d.get("detector").and_then(|v| v.as_str()).unwrap_or("-")),
                d.get("count").map(|v| v.to_string()).unwrap_or_default(),
                d.get("blocked").map(|v| v.to_string()).unwrap_or_default(),
            ));
        }
    }

    format!(
        r#"<!doctype html><html lang="es"><head><meta charset="utf-8"/>
<title>Informe de cumplimiento · AIProxy</title>
<style>
:root {{ --ink:#0f172a; --mut:#64748b; --line:#e2e8f0; --brand:#2563eb; }}
* {{ box-sizing:border-box; }}
body {{ font-family:Inter,'Segoe UI',system-ui,sans-serif; color:var(--ink); margin:0; padding:40px; background:#f8fafc; }}
.wrap {{ max-width:980px; margin:0 auto; background:#fff; border:1px solid var(--line); border-radius:16px; padding:40px; }}
h1 {{ margin:0 0 4px; font-size:28px; }}
.sub {{ color:var(--mut); font-size:13px; margin-bottom:24px; }}
.cards {{ display:grid; grid-template-columns:repeat(auto-fit,minmax(150px,1fr)); gap:12px; margin:20px 0 28px; }}
.card {{ border:1px solid var(--line); border-radius:12px; padding:14px 16px; }}
.card .k {{ font-size:11px; text-transform:uppercase; letter-spacing:.08em; color:var(--mut); }}
.card .v {{ font-size:22px; font-weight:800; margin-top:4px; }}
h2 {{ font-size:17px; margin:28px 0 12px; }}
table {{ width:100%; border-collapse:collapse; font-size:12.5px; }}
th,td {{ text-align:left; padding:9px 10px; border-bottom:1px solid var(--line); vertical-align:top; }}
th {{ background:#f1f5f9; font-size:11px; text-transform:uppercase; letter-spacing:.05em; color:#334155; }}
.mono {{ font-family:ui-monospace,Consolas,monospace; font-weight:700; white-space:nowrap; }}
.mut {{ color:var(--mut); }}
.b {{ white-space:nowrap; font-weight:700; font-size:11.5px; }}
.b.ok {{ color:#047857; }} .b.warn {{ color:#b45309; }} .b.plan {{ color:#475569; }}
.foot {{ margin-top:28px; color:var(--mut); font-size:11.5px; border-top:1px solid var(--line); padding-top:14px; }}
@media print {{ body {{ background:#fff; padding:0; }} .wrap {{ border:0; border-radius:0; }} .noprint {{ display:none; }} }}
.noprint {{ margin-bottom:16px; }}
.noprint button {{ background:var(--brand); color:#fff; border:0; border-radius:10px; padding:10px 18px; font-weight:700; cursor:pointer; }}
</style></head><body><div class="wrap">
<div class="noprint"><button onclick="window.print()">🖨️ Imprimir / guardar como PDF</button></div>
<h1>Informe de cumplimiento · AIProxy {ver}</h1>
<div class="sub">Generado: {gen} · Periodo: {range} · Juan Marcos Bravo Medina — JMarc · Hecho en Santiago de Cuba 🇨🇺</div>
<div class="cards">
  <div class="card"><div class="k">Peticiones</div><div class="v">{req}</div></div>
  <div class="card"><div class="k">Bloqueos</div><div class="v">{blocked}</div></div>
  <div class="card"><div class="k">Hallazgos</div><div class="v">{findings}</div></div>
  <div class="card"><div class="k">Coste USD</div><div class="v">{cost}</div></div>
  <div class="card"><div class="k">Alertas abiertas</div><div class="v">{alerts}</div></div>
  <div class="card"><div class="k">Aprobaciones pend.</div><div class="v">{approvals}</div></div>
  <div class="card"><div class="k">Auditoría</div><div class="v">{audit}</div></div>
  <div class="card"><div class="k">Claves activas</div><div class="v">{keys}</div></div>
</div>
<h2>Hallazgos por detector</h2>
<table><thead><tr><th>Detector</th><th>Hallazgos</th><th>Bloqueos</th></tr></thead><tbody>{detrows}</tbody></table>
<h2>Controles RGPD · UE AI Act</h2>
<table><thead><tr><th>ID</th><th>Área</th><th>Referencia</th><th>Estado</th><th>Evidencia</th></tr></thead><tbody>{rows}</tbody></table>
<p class="foot">Informe generado por AIProxy a partir de registros locales. No constituye auditoría legal; para certificación formal involucra a un auditor.</p>
</div></body></html>"#,
        ver = g("version"),
        gen = g("generated_at"),
        range = g("range"),
        req = g("summary.totals.requests"),
        blocked = g("summary.totals.blocked"),
        findings = g("summary.totals.findings"),
        cost = g("summary.totals.cost_usd"),
        alerts = g("summary.open_alerts"),
        approvals = g("summary.pending_approvals"),
        audit = g("summary.audit_events"),
        keys = g("summary.active_virtual_keys"),
        detrows = if detector_rows.is_empty() {
            "<tr><td colspan=3 class=mut>Sin hallazgos en el periodo.</td></tr>".to_string()
        } else {
            detector_rows
        },
        rows = rows,
    )
}
