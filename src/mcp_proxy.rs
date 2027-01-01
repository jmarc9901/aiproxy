//! Proxy MCP por transporte **stdio**.
//!
//! Se intercala entre un cliente MCP (Claude Code, Cursor, OpenCode…) y un
//! servidor MCP local lanzado como proceso hijo:
//!
//! ```text
//! cliente MCP  ──stdin/stdout JSON-RPC──▶  aiproxy mcp-proxy  ──▶  servidor MCP
//! ```
//!
//! - Relé transparente de JSON-RPC del servidor (inicialización, tools/list…).
//! - En `tools/call` evalúa la política MCP (`allow | review | deny`) con las
//!   mismas reglas que el dashboard.
//! - `deny` responde un error JSON-RPC sin ejecutar la herramienta.
//! - `review` crea una aprobación en la base de datos y **retiene** la llamada
//!   hasta que el dashboard (o la API) la aprueba/deniega, con timeout.
//! - Todas las decisiones quedan en el registro de auditoría.
//!
//! El canal estándar de salida (`stdout`) se usa exclusivamente para JSON-RPC;
//! los logs/diagnósticos van a `stderr`.

use std::path::PathBuf;
use std::time::Duration;

use serde_json::{json, Value};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::Command;
use tokio::sync::mpsc;

use crate::config::Config;
use crate::db::{self, governance, Database};

const APPROVAL_TIMEOUT_SECS: u64 = 120;
const POLL_INTERVAL_MS: u64 = 500;

/// Punto de entrada de `aiproxy mcp-proxy -- <comando> [args...]`.
pub async fn run(config_path: Option<PathBuf>, command: Vec<String>) -> anyhow::Result<()> {
    // Los logs del proxy MCP deben ir a stderr para no corromper el protocolo.
    let _ = tracing_subscriber::fmt()
        .with_writer(std::io::stderr)
        .with_target(false)
        .try_init();

    let (config, _) = Config::load(config_path.as_deref())?;
    let database = db::Database::open(&config.server.data_dir)?;

    // Política activa: la persistida en BD manda sobre el YAML (igual que el servidor).
    let policy = match governance::get_setting(&database, "policy") {
        Some(raw) => serde_json::from_str(&raw).unwrap_or_else(|_| config.policy.clone()),
        None => config.policy.clone(),
    };

    if command.is_empty() {
        anyhow::bail!("Uso: aiproxy [--config c.yaml] mcp-proxy -- <comando-mcp> [args...]");
    }

    let mut child = Command::new(&command[0])
        .args(&command[1..])
        .stdin(std::process::Stdio::piped())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::inherit())
        .spawn()
        .map_err(|e| anyhow::anyhow!("no se pudo lanzar el servidor MCP '{}': {e}", command[0]))?;

    let mut child_stdin = child
        .stdin
        .take()
        .ok_or_else(|| anyhow::anyhow!("stdin del hijo no disponible"))?;
    let child_stdout = child
        .stdout
        .take()
        .ok_or_else(|| anyhow::anyhow!("stdout del hijo no disponible"))?;

    // Canal único de salida hacia el stdout del proxy (evita escritores concurrentes).
    let (out_tx, mut out_rx) = mpsc::channel::<String>(256);

    // Tarea escritora: canal -> stdout (JSON-RPC hacia el cliente MCP).
    let writer = tokio::spawn(async move {
        let mut stdout = tokio::io::stdout();
        while let Some(line) = out_rx.recv().await {
            if stdout.write_all(line.as_bytes()).await.is_err() {
                break;
            }
            let _ = stdout.write_all(b"\n").await;
            let _ = stdout.flush().await;
        }
    });

    // Tarea relé: stdout del servidor MCP -> canal de salida.
    let relay_out = out_tx.clone();
    let relay = tokio::spawn(async move {
        let mut lines = BufReader::new(child_stdout).lines();
        while let Ok(Some(line)) = lines.next_line().await {
            if relay_out.send(line).await.is_err() {
                break;
            }
        }
    });

    // Bucle principal: stdin del cliente MCP -> proxy -> stdin del hijo.
    let mut client_lines = BufReader::new(tokio::io::stdin()).lines();

    while let Ok(Some(line)) = client_lines.next_line().await {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }

        let message = match serde_json::from_str::<Value>(trimmed) {
            Ok(v) => v,
            Err(_) => {
                // No es JSON válido: se retransmite tal cual.
                let _ = child_stdin.write_all(line.as_bytes()).await;
                let _ = child_stdin.write_all(b"\n").await;
                let _ = child_stdin.flush().await;
                continue;
            }
        };

        let method = message.get("method").and_then(|m| m.as_str()).unwrap_or("");

        if method == "tools/call" {
            let id = message.get("id").cloned().unwrap_or(Value::Null);
            let params = message.get("params").cloned().unwrap_or_else(|| json!({}));
            let tool = params
                .get("name")
                .and_then(|n| n.as_str())
                .unwrap_or("")
                .to_string();
            let arguments = params.get("arguments").map(|v| v.to_string());

            let action = crate::policy::mcp::action_for(
                &tool,
                &policy.mcp.tool_rules,
                &policy.mcp.default_action,
            )
            .to_string();

            governance::insert_audit(
                &database,
                "mcp-proxy",
                "mcp.tools_call",
                Some(&tool),
                Some(&format!("action={action}")),
                None,
            );

            match action.as_str() {
                "deny" | "block" => {
                    emit_rpc_error(
                        &out_tx,
                        &id,
                        -32001,
                        &format!("AIProxy: la herramienta '{tool}' está bloqueada por política."),
                    )
                    .await;
                    continue; // no se reenvía al servidor MCP
                }
                "review" => {
                    let approval = governance::create_approval(
                        &database,
                        &format!("mcp-stdio-{id}"),
                        None,
                        Some("stdio"),
                        &tool,
                        arguments.as_deref(),
                        "Aprobación requerida por la política MCP (proxy stdio)",
                    );

                    let approval_id = match approval {
                        Ok(a) => a.id,
                        Err(e) => {
                            emit_rpc_error(
                                &out_tx,
                                &id,
                                -32002,
                                &format!("AIProxy: error creando aprobación: {e}"),
                            )
                            .await;
                            continue;
                        }
                    };

                    eprintln!("[aiproxy mcp] herramienta '{tool}' en revisión (aprobación {approval_id}); esperando decisión…");

                    let decision = wait_for_approval(&database, &approval_id).await;
                    match decision.as_str() {
                        "approved" => {
                            eprintln!("[aiproxy mcp] '{tool}' aprobada; reenviando.");
                            // Reenviar la llamada original al hijo.
                            forward_to_child(&mut child_stdin, &line).await;
                        }
                        "denied" => {
                            emit_rpc_error(
                                &out_tx,
                                &id,
                                -32003,
                                &format!("AIProxy: la herramienta '{tool}' fue denegada por un administrador."),
                            )
                            .await;
                        }
                        _ => {
                            emit_rpc_error(
                                &out_tx,
                                &id,
                                -32004,
                                &format!("AIProxy: timeout esperando aprobación para '{tool}'."),
                            )
                            .await;
                        }
                    }
                    continue;
                }
                _ => {
                    // allow: reenvío normal.
                }
            }
        }

        // Mensaje no gobernado (initialize, tools/list, notificaciones, tools/call allow…):
        // se retransmite al servidor MCP.
        forward_to_child(&mut child_stdin, &line).await;
    }

    // El cliente cerró stdin: terminar el hijo y las tareas de relé.
    let _ = child.start_kill();
    let _ = child.wait().await;
    relay.abort();
    drop(out_tx);
    let _ = writer.await;
    Ok(())
}

async fn forward_to_child<W: AsyncWriteExt + Unpin>(child_stdin: &mut W, line: &str) {
    let _ = child_stdin.write_all(line.as_bytes()).await;
    let _ = child_stdin.write_all(b"\n").await;
    let _ = child_stdin.flush().await;
}

async fn emit_rpc_error(tx: &mpsc::Sender<String>, id: &Value, code: i64, message: &str) {
    let error = json!({
        "jsonrpc": "2.0",
        "id": id,
        "error": { "code": code, "message": message }
    });
    if let Ok(s) = serde_json::to_string(&error) {
        let _ = tx.send(s).await;
    }
}

/// Espera la decisión de una aprobación consultando la BD (el dashboard/API
/// la actualizan). Devuelve `approved | denied | timeout`.
async fn wait_for_approval(db: &Database, approval_id: &str) -> String {
    let deadline = tokio::time::Instant::now() + Duration::from_secs(APPROVAL_TIMEOUT_SECS);
    loop {
        if tokio::time::Instant::now() >= deadline {
            return "timeout".to_string();
        }
        if let Ok(items) = governance::list_approvals(db, None, 200) {
            if let Some(a) = items.into_iter().find(|a| a.id == approval_id) {
                if a.status == "approved" || a.status == "denied" {
                    return a.status;
                }
            }
        }
        tokio::time::sleep(Duration::from_millis(POLL_INTERVAL_MS)).await;
    }
}
