//! Composición y arranque del servidor HTTP (API de gestión + proxy + dashboard estático).

use std::net::SocketAddr;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::Instant;

use axum::extract::{DefaultBodyLimit, Request, State};
use axum::http::header::{AUTHORIZATION, CONTENT_TYPE};
use axum::http::{HeaderValue, Method, StatusCode};
use axum::middleware::{self, Next};
use axum::response::{IntoResponse, Response};
use axum::routing::get;
use axum::{Json, Router};
use serde_json::json;
use tokio::sync::RwLock;
use tower::ServiceExt;
use tower_http::cors::{AllowOrigin, CorsLayer};
use tower_http::services::ServeFile;

use crate::config::{Config, PolicyConfig};
use crate::db::{self, governance};
use crate::httpapi;
use crate::observability;
use crate::policy::ratelimit::RateLimiter;
use crate::proxy;
use crate::state::AppState;
use crate::VERSION;

/// Punto de entrada del modo servidor (`aiproxy run`).
pub async fn run(config_path: Option<PathBuf>) -> anyhow::Result<()> {
    let (config, resolved_path) = Config::load(config_path.as_deref())?;
    observability::init(&config.server.log_level);

    let database = db::Database::open(&config.server.data_dir)?;
    let seeded = db::providers::seed_from_config(&database, &config.providers)?;
    if seeded > 0 {
        tracing::info!(proveedores = seeded, "proveedores sembrados desde YAML");
    }

    // Política activa: la persistida en BD manda sobre el YAML! (el YAML es el valor inicial).
    let policy = match governance::get_setting(&database, "policy") {
        Some(raw) => serde_json::from_str::<PolicyConfig>(&raw).unwrap_or_else(|e| {
            tracing::warn!(error = %e, "política persistida inválida; usando YAML");
            config.policy.clone()
        }),
        None => config.policy.clone(),
    };
    let policy = if policy.validate().is_ok() {
        policy
    } else {
        tracing::warn!("política persistida no válida; usando la del archivo de configuración");
        config.policy.clone()
    };

    // Token admin: YAML/env > BD > generado en el primer arranque.
    let mut token_generated_now = false;
    let admin_token = if !config.server.admin_token.trim().is_empty() {
        config.server.admin_token.clone()
    } else if let Some(stored) = governance::get_setting(&database, "admin_token") {
        stored
    } else {
        let generated = db::generate_admin_token();
        governance::set_setting(&database, "admin_token", &generated)?;
        token_generated_now = true;
        generated
    };

    let http = reqwest::Client::builder().build()?;

    let state = AppState {
        db: database.clone(),
        policy: Arc::new(RwLock::new(policy)),
        http,
        limiter: Arc::new(RateLimiter::new()),
        started_at: Instant::now(),
        version: VERSION,
        admin_token: admin_token.clone(),
        routing: config.routing.clone(),
        require_virtual_key: config.auth.require_virtual_key,
        config_path: resolved_path.display().to_string(),
        dashboard_dir: config.server.dashboard_dir.display().to_string(),
    };

    // CORS: la consola se sirve desde el mismo origen; solo se permite explícitamente
    // el servidor de desarrollo de Vite (5173). Nada de orígenes comodín en producción.
    let dev_origins = [
        HeaderValue::from_static("http://localhost:5173"),
        HeaderValue::from_static("http://127.0.0.1:5173"),
    ];
    let cors = CorsLayer::new()
        .allow_origin(AllowOrigin::list(dev_origins))
        .allow_methods([
            Method::GET,
            Method::POST,
            Method::PUT,
            Method::DELETE,
            Method::OPTIONS,
        ])
        .allow_headers([AUTHORIZATION, CONTENT_TYPE]);

    // Dashboard SPA: el fallback sirve activos estáticos si existen y, para rutas
    // de cliente (p. ej. /traffic), devuelve index.html con 200 (no 404).
    let app = Router::new()
        .nest("/api/v1", httpapi::router())
        .nest("/v1", proxy::router())
        .route(
            "/healthz",
            get(|| async { Json(json!({ "status": "ok", "service": "aiproxy" })) }),
        )
        .fallback(spa_fallback)
        .layer(middleware::from_fn(security_headers))
        .layer(cors)
        .layer(DefaultBodyLimit::max(32 * 1024 * 1024))
        .with_state(state);

    let addr: SocketAddr = format!("{}:{}", config.server.host, config.server.port).parse()?;
    let listener = tokio::net::TcpListener::bind(addr).await?;

    let dashboard_ready = {
        let on_disk = config.server.dashboard_dir.join("index.html").exists();
        // En los binarios de distribución el dashboard viaja embebido.
        if cfg!(feature = "embed-dashboard") {
            true
        } else {
            on_disk
        }
    };
    println!();
    println!("  ┌──────────────────────────────────────────────────────┐");
    println!("  │  AIProxy v{VERSION:<42}│");
    println!("  │  Firewall y centro de control local para IA          │");
    println!("  └──────────────────────────────────────────────────────┘");
    println!("  Escuchando en:      http://{}", addr);
    println!("  Dashboard:          http://{}/", addr);
    println!("  API de gestión:     http://{}/api/v1", addr);
    println!("  Proxy OpenAI:       http://{}/v1", addr);
    println!(
        "  Dashboard estático: {}",
        if dashboard_ready {
            "detectado (apps/dashboard/dist)"
        } else {
            "no compilado (solo API) · cd apps/dashboard && npm.cmd run build"
        }
    );
    if token_generated_now {
        println!("  Token admin:        {admin_token}");
        println!(
            "  (Generado ahora y guardado en la BD. Guárdalo; puedes fijar AIPROXY_ADMIN_TOKEN.)"
        );
    } else {
        println!("  Token admin:        configurado por archivo/entorno o ya existente en la BD.");
        println!("  (Si lo olvidas, define AIPROXY_ADMIN_TOKEN al arrancar para rotarlo.)");
    }
    println!("  Hecho en Santiago de Cuba · Juan Marcos Bravo Medina — JMarc");
    println!();

    axum::serve(listener, app).await?;
    Ok(())
}

/// Cabeceras de seguridad para todas las respuestas (la CSP protege la consola).
async fn security_headers(req: Request, next: Next) -> Response {
    let mut response = next.run(req).await;
    let headers = response.headers_mut();
    headers.insert(
        "x-content-type-options",
        HeaderValue::from_static("nosniff"),
    );
    headers.insert("x-frame-options", HeaderValue::from_static("DENY"));
    headers.insert("referrer-policy", HeaderValue::from_static("no-referrer"));
    headers.insert(
        "permissions-policy",
        HeaderValue::from_static("camera=(), microphone=(), geolocation=()"),
    );
    // Sin `upgrade-insecure-requests`: en despliegue local por HTTP rompería los assets.
    headers.insert(
        "content-security-policy",
        HeaderValue::from_static(
            "default-src 'self'; \
             script-src 'self'; \
             style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; \
             font-src 'self' https://fonts.gstatic.com data:; \
             img-src 'self' data: blob:; \
             connect-src 'self'; \
             object-src 'none'; \
             base-uri 'self'; \
             frame-ancestors 'none'; \
             form-action 'self'",
        ),
    );
    response
}

/// Dashboard integrado en el binario (solo con `--features embed-dashboard`).
#[cfg(feature = "embed-dashboard")]
#[derive(rust_embed::RustEmbed)]
#[folder = "apps/dashboard/dist"]
struct EmbeddedDashboard;

/// Fallback del SPA (modo disco, desarrollo): sirve el archivo estático real si
/// existe y, en cualquier otra ruta de navegación, `index.html`.
///
/// Seguridad: se rechazan rutas con `..`, `\`, `:` o prefijo de unidad y, como
/// defensa en profundidad, se verifica con rutas canónicas que el archivo final
/// vive dentro del directorio del dashboard (evita lectura arbitraria de archivos).
#[cfg(not(feature = "embed-dashboard"))]
async fn spa_fallback(State(state): State<AppState>, req: Request) -> Response {
    let dist = PathBuf::from(&state.dashboard_dir);
    let dist_canon = dist.canonicalize().unwrap_or_else(|_| dist.clone());
    let rel = req.uri().path().trim_start_matches('/');

    let safe_relative = !rel.is_empty()
        && !rel.contains("..")
        && !rel.contains('\\')
        && !rel.contains(':')
        && !rel.starts_with('/');

    let candidate = if safe_relative {
        dist.join(rel)
    } else {
        dist.join("index.html")
    };

    let file = if candidate.is_file() {
        candidate
    } else {
        dist.join("index.html")
    };

    if !file.is_file() {
        return (
            StatusCode::NOT_FOUND,
            "Dashboard de AIProxy no compilado. Ejecuta: cd apps/dashboard && npm install && npm run build",
        )
            .into_response();
    }

    // Comprobación de contención tras resolver enlaces/símbolos y prefijos de Windows.
    let contained = file
        .canonicalize()
        .ok()
        .map(|canon| canon.starts_with(&dist_canon))
        .unwrap_or(false);
    if !contained {
        tracing::warn!(ruta = %req.uri().path(), "intento de acceso fuera del directorio del dashboard");
        return (StatusCode::NOT_FOUND, "Recurso no encontrado").into_response();
    }

    match ServeFile::new(file).oneshot(req).await {
        Ok(response) => response.map(axum::body::Body::new),
        Err(_) => StatusCode::INTERNAL_SERVER_ERROR.into_response(),
    }
}

/// Fallback del SPA (modo embebido, binario de distribución): sirve los assets
/// compilados dentro del propio ejecutable y hace fallback a `index.html`
/// para las rutas de cliente (React Router).
#[cfg(feature = "embed-dashboard")]
async fn spa_fallback(State(_state): State<AppState>, req: Request) -> Response {
    let path = req.uri().path().trim_start_matches('/');
    let asset_path = if path.is_empty() { "index.html" } else { path };

    let (file, served_path) = match EmbeddedDashboard::get(asset_path) {
        Some(f) => (f, asset_path.to_string()),
        None => match EmbeddedDashboard::get("index.html") {
            Some(index) => (index, "index.html".to_string()),
            None => {
                return (
                    StatusCode::NOT_FOUND,
                    "Dashboard no incluido en este binario.",
                )
                    .into_response();
            }
        },
    };

    // Si la ruta no era un archivo real, servimos el index con tipo HTML.
    let is_spa_fallback = served_path == "index.html" && asset_path != "index.html";
    let content_type: String = if is_spa_fallback {
        "text/html; charset=utf-8".to_string()
    } else {
        mime_guess::from_path(&served_path)
            .first_or_octet_stream()
            .essence_str()
            .to_string()
    };

    let cache_control = if served_path.starts_with("assets/") {
        "public, max-age=31536000, immutable"
    } else {
        "no-cache"
    };

    Response::builder()
        .status(StatusCode::OK)
        .header(axum::http::header::CONTENT_TYPE, content_type)
        .header(axum::http::header::CACHE_CONTROL, cache_control)
        .body(axum::body::Body::from(file.data.into_owned()))
        .unwrap_or_else(|_| StatusCode::INTERNAL_SERVER_ERROR.into_response())
}
