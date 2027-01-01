//! CLI de AIProxy.
//!
//! Subcomandos: `run` (servidor, por defecto), `init`, `key` y `doctor`.

use std::path::PathBuf;

use clap::{Parser, Subcommand};

use aiproxy::config::Config;
use aiproxy::db::{self, keys};
use aiproxy::server;

#[derive(Parser)]
#[command(
    name = "aiproxy",
    version,
    about = "AIProxy: firewall y centro de control local para cualquier IA (local o en la red)",
    long_about = None,
    after_help = "Hecho en Santiago de Cuba · Juan Marcos Bravo Medina — JMarc"
)]
struct Cli {
    /// Ruta al archivo de configuración YAML (por defecto: aiproxy.yaml o config/aiproxy.yaml).
    #[arg(long, global = true)]
    config: Option<PathBuf>,

    #[command(subcommand)]
    command: Option<Command>,
}

#[derive(Subcommand)]
enum Command {
    /// Inicia el servidor proxy + API + dashboard (comando por defecto).
    Run,
    /// Crea un archivo de configuración de ejemplo.
    Init {
        /// Sobrescribe si ya existe.
        #[arg(long)]
        force: bool,
    },
    /// Gestiona claves virtuales.
    Key {
        #[command(subcommand)]
        cmd: KeyCommand,
    },
    /// Comprueba la instalación, la base de datos y los proveedores.
    Doctor,
    /// Proxy MCP por stdio: `aiproxy mcp-proxy -- <comando-servidor-mcp>`.
    McpProxy {
        /// Comando y argumentos del servidor MCP (después de `--`).
        #[arg(trailing_var_arg = true, allow_hyphen_values = true)]
        command: Vec<String>,
    },
}

#[derive(Subcommand)]
enum KeyCommand {
    /// Crea una clave virtual y muestra el secreto una sola vez.
    Create {
        /// Nombre descriptivo (p. ej. "Cursor en portátil").
        name: String,
        /// Etiqueta de aplicación/equipo.
        #[arg(long)]
        app: Option<String>,
        /// Presupuesto mensual en USD.
        #[arg(long)]
        budget: Option<f64>,
        /// Límite de peticiones por minuto.
        #[arg(long)]
        rpm: Option<i64>,
    },
    /// Lista las claves (sin secretos).
    List,
    /// Revoca una clave por su id.
    Revoke { id: String },
}

fn init_config(config_path: Option<PathBuf>, force: bool) -> anyhow::Result<()> {
    let path = config_path.unwrap_or_else(|| PathBuf::from("aiproxy.yaml"));
    if path.exists() && !force {
        println!(
            "Ya existe {} (usa --force para sobrescribir).",
            path.display()
        );
        return Ok(());
    }
    std::fs::write(&path, Config::example_yaml())?;
    println!("Configuración de ejemplo escrita en {}", path.display());
    println!("Siguiente: edítala y ejecuta `aiproxy run` (o `cargo run -- run`).");
    Ok(())
}

async fn key_command(config_path: Option<PathBuf>, cmd: KeyCommand) -> anyhow::Result<()> {
    let (config, _) = Config::load(config_path.as_deref())?;
    let database = db::Database::open(&config.server.data_dir)?;

    match cmd {
        KeyCommand::Create {
            name,
            app,
            budget,
            rpm,
        } => {
            let (dto, secret) = keys::create(
                &database,
                &name,
                app.as_deref(),
                budget,
                rpm,
                &[],
                None,
                "app",
            )?;
            println!("Clave creada: {} ({})", dto.name, dto.id);
            if let Some(b) = dto.budget_monthly_usd {
                println!("Presupuesto mensual: ${b:.2}");
            }
            if let Some(r) = dto.rate_limit_per_min {
                println!("Límite: {r} rpm");
            }
            println!("\nCopia este secreto ahora (no se volverá a mostrar):\n  {secret}\n");
        }
        KeyCommand::List => {
            let items = keys::list(&database)?;
            if items.is_empty() {
                println!("No hay claves. Crea una con `aiproxy key create \"Mi app\"`.");
                return Ok(());
            }
            for k in items {
                let status = if k.revoked_at.is_some() {
                    "revocada"
                } else if k.enabled {
                    "activa"
                } else {
                    "deshabilitada"
                };
                println!(
                    "{:<28} {:<18} {:<24} {:<10} budget={} rpm={}",
                    k.id,
                    k.key_prefix,
                    k.name,
                    status,
                    k.budget_monthly_usd
                        .map(|b| format!("${b:.2}"))
                        .unwrap_or_else(|| "-".into()),
                    k.rate_limit_per_min
                        .map(|r| r.to_string())
                        .unwrap_or_else(|| "-".into()),
                );
            }
        }
        KeyCommand::Revoke { id } => {
            keys::revoke(&database, &id)?;
            println!("Clave {id} revocada.");
        }
    }
    Ok(())
}

async fn doctor(config_path: Option<PathBuf>) -> anyhow::Result<()> {
    let (config, path) = Config::load(config_path.as_deref())?;
    println!("AIProxy doctor\n");

    println!(
        "  Archivo de config: {} ({})",
        path.display(),
        if path.exists() {
            "encontrado"
        } else {
            "no existe; se usan valores por defecto"
        }
    );

    let database = db::Database::open(&config.server.data_dir)?;
    println!(
        "  Base de datos:     {} [{}]",
        database.path.display(),
        if database.ping() { "OK" } else { "ERROR" }
    );

    let providers = db::providers::list(&database)?;
    println!("  Proveedores:       {}", providers.len());
    for p in &providers {
        println!(
            "    - {:<12} kind={:<8} enabled={:<5} clave={}",
            p.name,
            p.kind,
            p.enabled,
            if p.has_api_key {
                "configurada"
            } else {
                "sin clave"
            }
        );
    }

    match config.policy.validate() {
        Ok(()) => println!("  Política YAML:     válida"),
        Err(errs) => println!("  Política YAML:     ERRORES -> {}", errs.join("; ")),
    }

    let index = config.server.dashboard_dir.join("index.html");
    println!(
        "  Dashboard:          {} [{}]",
        config.server.dashboard_dir.display(),
        if index.exists() {
            "compilado"
        } else {
            "sin compilar (solo API)"
        }
    );

    println!("\nDoctor finalizado.");
    Ok(())
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let cli = Cli::parse();
    match cli.command.unwrap_or(Command::Run) {
        Command::Run => server::run(cli.config).await,
        Command::Init { force } => init_config(cli.config, force),
        Command::Key { cmd } => key_command(cli.config, cmd).await,
        Command::Doctor => doctor(cli.config).await,
        Command::McpProxy { command } => aiproxy::mcp_proxy::run(cli.config, command).await,
    }
}
