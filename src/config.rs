//! Configuración de la aplicación: archivo YAML + variables de entorno + valores por defecto.

use std::collections::HashMap;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

/// Configuración raíz (coincide con `config/aiproxy.example.yaml`).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct Config {
    pub server: ServerConfig,
    pub auth: AuthConfig,
    pub providers: Vec<ProviderSeed>,
    pub routing: RoutingConfig,
    pub policy: PolicyConfig,
}

impl Default for Config {
    fn default() -> Self {
        Self {
            server: ServerConfig::default(),
            auth: AuthConfig::default(),
            providers: Vec::new(),
            routing: RoutingConfig::default(),
            policy: PolicyConfig::default(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct ServerConfig {
    pub host: String,
    pub port: u16,
    /// Token admin en texto (puede venir de env). Si está vacío se genera y guarda en BD.
    pub admin_token: String,
    pub data_dir: PathBuf,
    pub dashboard_dir: PathBuf,
    pub log_level: String,
}

impl Default for ServerConfig {
    fn default() -> Self {
        Self {
            host: "127.0.0.1".to_string(),
            port: 8080,
            admin_token: String::new(),
            data_dir: PathBuf::from("./data"),
            dashboard_dir: PathBuf::from("./apps/dashboard/dist"),
            log_level: "info".to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct AuthConfig {
    pub require_virtual_key: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct ProviderSeed {
    pub name: String,
    /// openai | ollama | anthropic | generic
    pub kind: String,
    pub base_url: String,
    /// Nombre de variable de entorno con la clave (si se siembra desde YAML).
    pub api_key_env: Option<String>,
    /// Clave directa en YAML (no recomendado; se cifra al importar).
    pub api_key: Option<String>,
    pub enabled: bool,
    pub models: Vec<String>,
}

impl Default for ProviderSeed {
    fn default() -> Self {
        Self {
            name: String::new(),
            kind: "openai".to_string(),
            base_url: String::new(),
            api_key_env: None,
            api_key: None,
            enabled: true,
            models: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct RoutingConfig {
    pub default_provider: Option<String>,
    pub model_map: HashMap<String, String>,
}

// ---------------------------------------------------------------------------
// Políticas (también es el DTO que consume/edita el dashboard)
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct PolicyConfig {
    /// enforce | audit
    pub mode: String,
    pub scan_responses: bool,
    pub secrets: ToggleAction,
    pub pii: PiiConfig,
    pub injection: InjectionConfig,
    pub custom_rules: Vec<CustomRule>,
    pub budget: BudgetConfig,
    pub rate_limit: RateLimitConfig,
    pub mcp: McpPolicyConfig,
}

impl Default for PolicyConfig {
    fn default() -> Self {
        Self {
            mode: "enforce".to_string(),
            scan_responses: true,
            secrets: ToggleAction::new(true, "redact"),
            pii: PiiConfig::default(),
            injection: InjectionConfig::default(),
            custom_rules: Vec::new(),
            budget: BudgetConfig::default(),
            rate_limit: RateLimitConfig::default(),
            mcp: McpPolicyConfig::default(),
        }
    }
}

impl PolicyConfig {
    pub fn is_audit(&self) -> bool {
        self.mode.eq_ignore_ascii_case("audit")
    }

    /// Valida rangos, acciones y expresiones regulares. Devuelve errores legibles.
    pub fn validate(&self) -> Result<(), Vec<String>> {
        let mut errs = Vec::new();

        if !matches!(self.mode.as_str(), "enforce" | "audit") {
            errs.push(format!("mode inválido '{}' (usa enforce|audit)", self.mode));
        }
        validate_action("secrets.action", &self.secrets.action, &mut errs);
        validate_action("pii.action", &self.pii.action, &mut errs);
        validate_action("injection.action", &self.injection.action, &mut errs);
        validate_action("mcp.default_action", &self.mcp.default_action, &mut errs);

        if !(0.0..=1.0).contains(&self.injection.threshold) {
            errs.push("injection.threshold debe estar entre 0.0 y 1.0".to_string());
        }
        if self.rate_limit.default_rpm == 0 {
            errs.push("rate_limit.default_rpm debe ser > 0".to_string());
        }
        if let Some(v) = self.budget.default_monthly_usd {
            if v < 0.0 {
                errs.push("budget.default_monthly_usd no puede ser negativo".to_string());
            }
        }
        for (i, r) in self.custom_rules.iter().enumerate() {
            if r.id.trim().is_empty() {
                errs.push(format!("custom_rules[{i}].id no puede estar vacío"));
            }
            if let Err(e) = regex::Regex::new(&r.pattern) {
                errs.push(format!("custom_rules[{}].pattern inválido: {e}", r.id));
            }
            if !matches!(r.scope.as_str(), "request" | "response" | "both") {
                errs.push(format!("custom_rules[{}].scope inválido", r.id));
            }
            validate_action(
                &format!("custom_rules[{}].action", r.id),
                &r.action,
                &mut errs,
            );
        }
        for (i, t) in self.mcp.tool_rules.iter().enumerate() {
            if t.match_pattern.trim().is_empty() {
                errs.push(format!("mcp.tool_rules[{i}].match vacío"));
            }
            validate_action(
                &format!("mcp.tool_rules[{}].action", t.match_pattern),
                &t.action,
                &mut errs,
            );
        }

        if errs.is_empty() {
            Ok(())
        } else {
            Err(errs)
        }
    }
}

fn validate_action(field: &str, action: &str, errs: &mut Vec<String>) {
    if !matches!(action, "allow" | "redact" | "block" | "review" | "warn") {
        errs.push(format!("{field}: acción inválida '{action}'"));
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct ToggleAction {
    pub enabled: bool,
    pub action: String,
}

impl ToggleAction {
    pub fn new(enabled: bool, action: &str) -> Self {
        Self {
            enabled,
            action: action.to_string(),
        }
    }
}

impl Default for ToggleAction {
    fn default() -> Self {
        Self::new(true, "redact")
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct PiiConfig {
    pub enabled: bool,
    pub action: String,
    pub entities: Vec<String>,
}

impl Default for PiiConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            action: "redact".to_string(),
            entities: vec![
                "email".into(),
                "phone".into(),
                "credit_card".into(),
                "iban".into(),
                "dni".into(),
                "ip".into(),
            ],
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct InjectionConfig {
    pub enabled: bool,
    pub action: String,
    pub threshold: f64,
}

impl Default for InjectionConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            action: "block".to_string(),
            threshold: 0.6,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct CustomRule {
    pub id: String,
    #[serde(default)]
    pub description: Option<String>,
    pub pattern: String,
    pub action: String,
    /// request | response | both
    pub scope: String,
    pub severity: String,
    #[serde(default = "default_true")]
    pub enabled: bool,
}

fn default_true() -> bool {
    true
}

impl Default for CustomRule {
    fn default() -> Self {
        Self {
            id: "regla".to_string(),
            description: None,
            pattern: String::new(),
            action: "block".to_string(),
            scope: "request".to_string(),
            severity: "high".to_string(),
            enabled: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct BudgetConfig {
    pub default_monthly_usd: Option<f64>,
    /// block | warn
    pub on_exceed: String,
    pub alert_at: Vec<f64>,
}

impl Default for BudgetConfig {
    fn default() -> Self {
        Self {
            default_monthly_usd: Some(25.0),
            on_exceed: "block".to_string(),
            alert_at: vec![0.8, 1.0],
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct RateLimitConfig {
    pub default_rpm: u32,
}

impl Default for RateLimitConfig {
    fn default() -> Self {
        Self { default_rpm: 120 }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct McpPolicyConfig {
    pub enabled: bool,
    pub default_action: String,
    pub tool_rules: Vec<ToolRule>,
}

impl Default for McpPolicyConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            default_action: "review".to_string(),
            tool_rules: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolRule {
    /// Coincidencia exacta de herramienta o prefijo `servidor.*`.
    #[serde(rename = "match")]
    pub match_pattern: String,
    pub action: String,
}

// ---------------------------------------------------------------------------
// Carga
// ---------------------------------------------------------------------------

impl Config {
    /// Carga la configuración desde `path` o desde las rutas por defecto.
    /// Devuelve también la ruta efectiva (para mostrarla en Ajustes).
    pub fn load(path: Option<&Path>) -> anyhow::Result<(Self, PathBuf)> {
        let _ = dotenvy::dotenv();

        let path = path
            .map(PathBuf::from)
            .or_else(|| std::env::var("AIPROXY_CONFIG").ok().map(PathBuf::from))
            .unwrap_or_else(default_config_path);

        let mut cfg = if path.exists() {
            let text = std::fs::read_to_string(&path)
                .map_err(|e| anyhow::anyhow!("no se pudo leer {}: {e}", path.display()))?;
            let parsed: Config = serde_yaml::from_str(&text)
                .map_err(|e| anyhow::anyhow!("YAML inválido en {}: {e}", path.display()))?;
            parsed
        } else {
            tracing::warn!(ruta = %path.display(), "no existe archivo de configuración; usando valores por defecto");
            Config::default()
        };

        // Overrides por entorno (despliegue 12-factor / contenedores).
        if let Ok(t) = std::env::var("AIPROXY_ADMIN_TOKEN") {
            if !t.trim().is_empty() {
                cfg.server.admin_token = t;
            }
        }
        if let Ok(p) = std::env::var("AIPROXY_PORT") {
            if let Ok(n) = p.parse() {
                cfg.server.port = n;
            }
        }
        if let Ok(h) = std::env::var("AIPROXY_HOST") {
            if !h.trim().is_empty() {
                cfg.server.host = h;
            }
        }
        if let Ok(d) = std::env::var("AIPROXY_DATA_DIR") {
            if !d.trim().is_empty() {
                cfg.server.data_dir = PathBuf::from(d);
            }
        }
        if let Ok(l) = std::env::var("AIPROXY_LOG_LEVEL") {
            if !l.trim().is_empty() {
                cfg.server.log_level = l;
            }
        }

        Ok((cfg, path))
    }

    /// Texto de la configuración de ejemplo embebido en el binario.
    pub fn example_yaml() -> &'static str {
        include_str!("../config/aiproxy.example.yaml")
    }
}

fn default_config_path() -> PathBuf {
    for candidate in [
        "aiproxy.yaml",
        "aiproxy.yml",
        "config/aiproxy.yaml",
        "config/aiproxy.yml",
    ] {
        if Path::new(candidate).exists() {
            return PathBuf::from(candidate);
        }
    }
    PathBuf::from("aiproxy.yaml")
}
