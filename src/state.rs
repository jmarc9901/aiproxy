//! Estado compartido de la aplicación (inyectado en Axum como `State<AppState>`).

use std::sync::Arc;
use std::time::Instant;

use tokio::sync::RwLock;

use crate::config::PolicyConfig;
use crate::db::Database;
use crate::policy::ratelimit::RateLimiter;

#[derive(Clone)]
pub struct AppState {
    pub db: Arc<Database>,
    /// Política activa en runtime (editada desde el dashboard y persistida en BD).
    pub policy: Arc<RwLock<PolicyConfig>>,
    pub http: reqwest::Client,
    pub limiter: Arc<RateLimiter>,
    pub started_at: Instant,
    pub version: &'static str,
    pub admin_token: String,
    pub routing: crate::config::RoutingConfig,
    pub require_virtual_key: bool,
    pub config_path: String,
    pub dashboard_dir: String,
}

impl AppState {
    pub async fn policy_snapshot(&self) -> PolicyConfig {
        self.policy.read().await.clone()
    }
}
