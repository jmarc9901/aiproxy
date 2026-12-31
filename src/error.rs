//! Tipo de error único de la aplicación y conversión a respuestas HTTP.

use axum::http::StatusCode;
use axum::response::{IntoResponse, Response};
use axum::Json;
use serde_json::{json, Value};

pub type AppResult<T> = Result<T, AppError>;

#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("No autorizado: {0}")]
    Unauthorized(String),

    #[error("Prohibido: {0}")]
    Forbidden(String),

    #[error("No encontrado: {0}")]
    NotFound(String),

    #[error("Solicitud inválida: {0}")]
    BadRequest(String),

    #[error("Conflicto: {0}")]
    Conflict(String),

    #[error("Demasiadas solicitudes: {0}")]
    TooManyRequests(String),

    #[error("Servicio no disponible: {0}")]
    Unavailable(String),

    /// Bloqueo generado por el motor de políticas.
    #[error("{message}")]
    Policy {
        status: StatusCode,
        code: String,
        message: String,
        findings: Vec<Value>,
        request_id: Option<String>,
    },

    #[error("Error de base de datos: {0}")]
    Db(#[from] rusqlite::Error),

    #[error("Error de E/S: {0}")]
    Io(#[from] std::io::Error),

    #[error("Error HTTP aguas arriba: {0}")]
    Reqwest(#[from] reqwest::Error),

    #[error("Error JSON: {0}")]
    Json(#[from] serde_json::Error),

    #[error("Error de configuración: {0}")]
    Config(String),

    #[error(transparent)]
    Other(#[from] anyhow::Error),
}

impl AppError {
    pub fn bad_request(msg: impl Into<String>) -> Self {
        Self::BadRequest(msg.into())
    }

    pub fn policy_block(
        code: impl Into<String>,
        message: impl Into<String>,
        findings: Vec<Value>,
        request_id: Option<String>,
    ) -> Self {
        Self::Policy {
            status: StatusCode::FORBIDDEN,
            code: code.into(),
            message: message.into(),
            findings,
            request_id,
        }
    }

    #[allow(clippy::too_many_arguments)]
    pub fn policy_full(
        status: StatusCode,
        code: impl Into<String>,
        message: impl Into<String>,
        findings: Vec<Value>,
        request_id: Option<String>,
    ) -> Self {
        Self::Policy {
            status,
            code: code.into(),
            message: message.into(),
            findings,
            request_id,
        }
    }

    pub fn with_status(
        status: StatusCode,
        code: impl Into<String>,
        message: impl Into<String>,
    ) -> Self {
        if status == StatusCode::TOO_MANY_REQUESTS {
            Self::TooManyRequests(message.into())
        } else if status == StatusCode::UNAUTHORIZED {
            Self::Unauthorized(message.into())
        } else if status == StatusCode::NOT_FOUND {
            Self::NotFound(message.into())
        } else if status == StatusCode::SERVICE_UNAVAILABLE {
            Self::Unavailable(message.into())
        } else {
            Self::Policy {
                status,
                code: code.into(),
                message: message.into(),
                findings: vec![],
                request_id: None,
            }
        }
    }

    fn status_code(&self) -> StatusCode {
        match self {
            AppError::Unauthorized(_) => StatusCode::UNAUTHORIZED,
            AppError::Forbidden(_) => StatusCode::FORBIDDEN,
            AppError::NotFound(_) => StatusCode::NOT_FOUND,
            AppError::BadRequest(_) => StatusCode::BAD_REQUEST,
            AppError::Conflict(_) => StatusCode::CONFLICT,
            AppError::TooManyRequests(_) => StatusCode::TOO_MANY_REQUESTS,
            AppError::Unavailable(_) => StatusCode::SERVICE_UNAVAILABLE,
            AppError::Policy { status, .. } => *status,
            AppError::Db(_)
            | AppError::Io(_)
            | AppError::Reqwest(_)
            | AppError::Json(_)
            | AppError::Config(_)
            | AppError::Other(_) => StatusCode::INTERNAL_SERVER_ERROR,
        }
    }

    fn code(&self) -> &str {
        match self {
            AppError::Unauthorized(_) => "unauthorized",
            AppError::Forbidden(_) => "forbidden",
            AppError::NotFound(_) => "not_found",
            AppError::BadRequest(_) => "bad_request",
            AppError::Conflict(_) => "conflict",
            AppError::TooManyRequests(_) => "rate_limited",
            AppError::Unavailable(_) => "unavailable",
            AppError::Policy { code, .. } => code.as_str(),
            AppError::Db(_) => "database_error",
            AppError::Io(_) => "io_error",
            AppError::Reqwest(_) => "upstream_error",
            AppError::Json(_) => "json_error",
            AppError::Config(_) => "config_error",
            AppError::Other(_) => "internal_error",
        }
    }
}

impl IntoResponse for AppError {
    fn into_response(self) -> Response {
        let status = self.status_code();
        let code = self.code().to_string();

        let (message, findings, request_id) = match &self {
            AppError::Policy {
                message,
                findings,
                request_id,
                ..
            } => (message.clone(), findings.clone(), request_id.clone()),
            other => (other.to_string(), vec![], None),
        };

        // Cuerpo con forma compatible con errores de OpenAI + extensión aiproxy.
        let mut error_obj = json!({
            "message": message,
            "type": "aiproxy_error",
            "code": code,
        });
        if !findings.is_empty() {
            error_obj["findings"] = Value::Array(findings.clone());
        }

        let mut body = json!({ "error": error_obj });
        if code == "policy_blocked" || code == "approval_required" || code == "budget_exceeded" {
            body["aiproxy"] = json!({
                "decision": if code == "approval_required" { "review" } else { "block" },
                "request_id": request_id,
            });
        }

        if status == StatusCode::INTERNAL_SERVER_ERROR {
            tracing::error!(error = ?self, "error interno");
        } else {
            tracing::debug!(%status, %code, %message, "respuesta de error");
        }

        (status, Json(body)).into_response()
    }
}
