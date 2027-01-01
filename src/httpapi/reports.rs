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
