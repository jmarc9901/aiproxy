//! AIProxy — núcleo de la aplicación.
//!
//! Arquitectura de una sola crate con módulos de dominio:
//! - [`config`]: configuración YAML + entorno.
//! - [`crypto`]: cifrado local de secretos de proveedores.
//! - [`db`]: persistencia SQLite y repositorios.
//! - [`policy`]: motor de políticas (DLP, secretos, inyección, reglas, presupuesto, MCP).
//! - [`proxy`]: endpoint compatible con OpenAI y enrutado a proveedores.
//! - [`httpapi`]: API de gestión para el dashboard.
//! - [`observability`]: trazas y registro.

pub mod config;
pub mod crypto;
pub mod db;
pub mod error;
pub mod httpapi;
pub mod mcp_proxy;
pub mod observability;
pub mod policy;
pub mod proxy;
pub mod server;
pub mod state;

pub const VERSION: &str = env!("CARGO_PKG_VERSION");
pub const NAME: &str = env!("CARGO_PKG_NAME");
