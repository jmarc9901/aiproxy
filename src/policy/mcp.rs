//! Gobierno de llamadas a herramientas de agentes / MCP.
//!
//! En v0.1 las reglas se aplican sobre los `tool_calls` de las respuestas del modelo
//! (modo no streaming) y el registro de servidores/aprobaciones vive en la BD.
//! El proxy MCP completo (transporte stdio/HTTP con retención de llamadas) es Fase 3.

use serde_json::Value;

use super::{Detection, PolicyConfig};
use crate::config::ToolRule;

/// Coincidencia glob sencilla (`*` y `?`), insensible a mayúsculas.
pub fn glob_match(pattern: &str, text: &str) -> bool {
    let p: Vec<char> = pattern.to_lowercase().chars().collect();
    let t: Vec<char> = text.to_lowercase().chars().collect();

    let (mut pi, mut ti) = (0usize, 0usize);
    let mut star_p: Option<usize> = None;
    let mut star_t = 0usize;

    while ti < t.len() {
        if pi < p.len() && (p[pi] == '?' || p[pi] == t[ti]) {
            pi += 1;
            ti += 1;
        } else if pi < p.len() && p[pi] == '*' {
            star_p = Some(pi);
            star_t = ti;
            pi += 1;
        } else if let Some(sp) = star_p {
            pi = sp + 1;
            star_t += 1;
            ti = star_t;
        } else {
            return false;
        }
    }
    while pi < p.len() && p[pi] == '*' {
        pi += 1;
    }
    pi == p.len()
}

/// Primera regla que coincide; si ninguna, la acción por defecto.
pub fn action_for<'a>(tool_name: &str, rules: &'a [ToolRule], default_action: &'a str) -> &'a str {
    for rule in rules {
        if glob_match(&rule.match_pattern, tool_name) {
            return rule.action.as_str();
        }
    }
    default_action
}

/// Extrae `(nombre, argumentos)` de un objeto tool_call de OpenAI.
pub fn tool_call_name_args(tc: &Value) -> (Option<String>, Option<String>) {
    let name = tc
        .pointer("/function/name")
        .and_then(|v| v.as_str())
        .or_else(|| tc.get("name").and_then(|v| v.as_str()))
        .map(|s| s.to_string());
    let args = tc
        .pointer("/function/arguments")
        .and_then(|v| v.as_str())
        .or_else(|| tc.get("arguments").and_then(|v| v.as_str()))
        .map(|s| s.to_string());
    (name, args)
}

/// Evalúa las tool_calls de una respuesta. Genera detecciones `mcp` con acción
/// `allow|review|block`. `deny` se traduce a `block`.
pub fn evaluate_tool_calls(tool_calls: &[Value], policy: &PolicyConfig) -> Vec<Detection> {
    if !policy.mcp.enabled {
        return Vec::new();
    }

    let mut out = Vec::new();
    for tc in tool_calls {
        let (name, args) = tool_call_name_args(tc);
        let name = match name {
            Some(n) if !n.is_empty() => n,
            _ => continue,
        };

        let raw_action = action_for(&name, &policy.mcp.tool_rules, &policy.mcp.default_action);
        let action = match raw_action {
            "deny" | "block" => "block",
            "review" => "review",
            "allow" => "allow",
            other => other,
        };

        // No generamos hallazgo para allows silenciosos; sí para review/block.
        if action == "allow" {
            continue;
        }

        let severity = if action == "block" { "high" } else { "medium" };
        let arg_preview = args.as_deref().map(crate::policy::secrets::mask_secret);

        out.push(Detection {
            detector: "mcp".to_string(),
            category: Some("tool_call".to_string()),
            rule_id: Some(name.clone()),
            severity: severity.to_string(),
            action: action.to_string(),
            message: format!("Herramienta '{name}' requiere política '{action}'"),
            location: Some("choices[].message.tool_calls".to_string()),
            matched: arg_preview,
            score: None,
        });
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::ToolRule;

    #[test]
    fn glob_prefix() {
        assert!(glob_match("*.read_*", "fs.read_file"));
        assert!(glob_match("shell.*", "shell.exec"));
        assert!(!glob_match("shell.*", "fs.write"));
    }

    #[test]
    fn first_match_wins() {
        let rules = vec![
            ToolRule {
                match_pattern: "shell.exec".into(),
                action: "deny".into(),
            },
            ToolRule {
                match_pattern: "shell.*".into(),
                action: "review".into(),
            },
        ];
        assert_eq!(action_for("shell.exec", &rules, "allow"), "deny");
        assert_eq!(action_for("shell.ls", &rules, "allow"), "review");
        assert_eq!(action_for("other", &rules, "allow"), "allow");
    }
}
