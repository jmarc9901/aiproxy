//! Detector de credenciales y secretos conocidos (proveedores cloud, tokens, claves).

use once_like::OnceLock;
use regex::{Captures, Regex};

use super::Detection;

// Usamos OnceLock de std (alias mínimo para no añadir dependencias).
mod once_like {
    pub use std::sync::OnceLock;
}

pub struct SecretRule {
    pub id: &'static str,
    pub label: &'static str,
    pub severity: &'static str,
    pub regex: Regex,
    /// Grupo de captura que contiene el secreto (para preservar prefijos como `api_key=`).
    pub value_group: Option<usize>,
}

fn rule(
    id: &'static str,
    label: &'static str,
    severity: &'static str,
    pattern: &str,
) -> SecretRule {
    SecretRule {
        id,
        label,
        severity,
        regex: Regex::new(pattern).expect("regex de secreto válida"),
        value_group: None,
    }
}

fn rule_g(
    id: &'static str,
    label: &'static str,
    severity: &'static str,
    pattern: &str,
    group: usize,
) -> SecretRule {
    SecretRule {
        id,
        label,
        severity,
        regex: Regex::new(pattern).expect("regex de secreto válida"),
        value_group: Some(group),
    }
}

pub fn rules() -> &'static Vec<SecretRule> {
    static RULES: OnceLock<Vec<SecretRule>> = OnceLock::new();
    RULES.get_or_init(|| {
        vec![
            rule("openai_key", "clave de OpenAI", "critical", r"sk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}"),
            rule("anthropic_key", "clave de Anthropic", "critical", r"sk-ant-[A-Za-z0-9_-]{20,}"),
            rule("google_api_key", "clave de Google API", "high", r"AIza[0-9A-Za-z_-]{35}"),
            rule("github_token", "token de GitHub", "high", r"(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36}"),
            rule("github_pat", "token fine-grained de GitHub", "high", r"github_pat_[A-Za-z0-9_]{22,}"),
            rule("aws_access_key", "identificador de acceso AWS", "critical", r"AKIA[0-9A-Z]{16}"),
            rule("slack_token", "token de Slack", "high", r"xox[baprs]-[0-9A-Za-z-]{10,}"),
            rule("stripe_key", "clave secreta de Stripe", "critical", r"sk_live_[0-9A-Za-z]{24,}"),
            rule("private_key", "clave privada", "critical", r"-----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----"),
            rule("jwt", "JSON Web Token", "medium", r"eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}"),
            rule_g(
                "bearer_token",
                "token Bearer",
                "high",
                r"(?i)bearer\s+([A-Za-z0-9._\-]{20,})",
                1,
            ),
            rule_g(
                "generic_assignment",
                "secreto en una asignación",
                "medium",
                r#"(?i)(?:api[_-]?key|secret|token|password|passwd|pwd)\s*[:=]\s*["']?([A-Za-z0-9/+=_.\-]{16,})"#,
                1,
            ),
        ]
    })
}

/// Enmascara un secreto para mostrarlo en hallazgos/logs.
pub fn mask_secret(s: &str) -> String {
    let chars: Vec<char> = s.chars().collect();
    if chars.len() <= 6 {
        return "••••".to_string();
    }
    let head: String = chars[..3].iter().collect();
    let tail: String = chars[chars.len() - 2..].iter().collect();
    format!("{head}••••{tail}")
}

/// Escanea y, si `action == "redact"`, sustituye los secretos por marcadores.
/// Para `block`/`allow` no modifica el texto.
pub fn scan(text: &str, action: &str) -> (String, Vec<Detection>) {
    let mut detections = Vec::new();
    let mut current = text.to_string();

    for r in rules() {
        if !r.regex.is_match(&current) {
            continue;
        }

        // Hallazgos (sobre el texto actual, antes de redactar esta regla).
        for caps in r.regex.captures_iter(&current) {
            let target = r
                .value_group
                .and_then(|g| caps.get(g))
                .or_else(|| caps.get(0));
            if let Some(m) = target {
                detections.push(Detection {
                    detector: "secrets".to_string(),
                    category: Some("secret".to_string()),
                    rule_id: Some(r.id.to_string()),
                    severity: r.severity.to_string(),
                    action: action.to_string(),
                    message: format!("Posible {} detectado", r.label),
                    location: None,
                    matched: Some(mask_secret(m.as_str())),
                    score: None,
                });
            }
        }

        if action == "redact" {
            let token = format!("[REDACTED:{}]", r.id.to_uppercase());
            current = replace_target(&current, &r.regex, r.value_group, &token);
        }
    }

    (current, detections)
}

/// Sustituye el grupo indicado (o la coincidencia completa) por `replacement`,
/// preservando el resto de la coincidencia cuando hay grupo de captura.
fn replace_target(text: &str, re: &Regex, group: Option<usize>, replacement: &str) -> String {
    let g = group.unwrap_or(0);
    let mut out = String::with_capacity(text.len());
    let mut last = 0;

    for caps in re.captures_iter(text) {
        let whole = match caps.get(0) {
            Some(w) => w,
            None => continue,
        };
        let target = caps.get(g).unwrap_or(whole);

        out.push_str(&text[last..target.start()]);
        out.push_str(replacement);
        last = target.end();

        // Si reemplazamos solo un grupo interno, el sufijo de la coincidencia
        // se conserva en el siguiente tramo (o en el tramo final).
        let _ = whole;
    }
    out.push_str(&text[last..]);
    out
}

/// Utilidad para otros detectores: reemplaza todas las coincidencias completas.
pub fn replace_all(text: &str, re: &Regex, replacement: &str) -> String {
    re.replace_all(text, replacement).to_string()
}

/// Evita warnings de Captures no usado en algunos builds.
#[allow(dead_code)]
fn _capture_type(_c: &Captures) {}
