//! Reglas definidas por el usuario (regex) con alcance request/response.

use regex::Regex;

use super::Detection;
use crate::config::CustomRule;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Phase {
    Request,
    Response,
}

impl Phase {
    fn as_str(&self) -> &'static str {
        match self {
            Phase::Request => "request",
            Phase::Response => "response",
        }
    }
}

/// Aplica las reglas que corresponden a la fase. Si `mutate` es false (modo auditoría),
/// no se modifica el texto aunque la regla sea de redacción.
pub fn scan(
    text: &str,
    rules: &[CustomRule],
    phase: Phase,
    mutate: bool,
) -> (String, Vec<Detection>) {
    let mut current = text.to_string();
    let mut detections = Vec::new();
    let phase_name = phase.as_str();

    for rule in rules {
        if !rule.enabled {
            continue;
        }
        if rule.scope != "both" && rule.scope != phase_name {
            continue;
        }

        let re = match Regex::new(&rule.pattern) {
            Ok(r) => r,
            Err(_) => continue, // validado al guardar la política
        };

        let first = match re.find(&current) {
            Some(m) => m,
            None => continue,
        };

        let matched = Some(crate::policy::secrets::mask_secret(first.as_str()));
        let message = rule
            .description
            .clone()
            .filter(|d| !d.trim().is_empty())
            .unwrap_or_else(|| format!("Regla personalizada '{}' activada", rule.id));

        detections.push(Detection {
            detector: "custom".to_string(),
            category: Some("custom_rule".to_string()),
            rule_id: Some(rule.id.clone()),
            severity: rule.severity.clone(),
            action: rule.action.clone(),
            message,
            location: None,
            matched,
            score: None,
        });

        if mutate && rule.action == "redact" {
            let token = format!("[REDACTED:RULE:{}]", rule.id.to_uppercase());
            current = re.replace_all(&current, token.as_str()).to_string();
        }
    }

    (current, detections)
}
