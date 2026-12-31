//! Precios de referencia (USD por millón de tokens) para estimación de coste.
//!
//! Son valores de lista aproximados a fecha de referencia; el coste real puede variar
//! según contrato/proveedor. Los modelos locales (Ollama) y desconocidos devuelven 0.

#[derive(Debug, Clone, Copy)]
pub struct Price {
    pub input_per_m: f64,
    pub output_per_m: f64,
}

fn p(input: f64, output: f64) -> Price {
    Price {
        input_per_m: input,
        output_per_m: output,
    }
}

/// Precio por nombre de modelo (se comparan minúsculas y por prefijo).
pub fn price_for(model: &str) -> Option<Price> {
    let m = model.to_lowercase();
    // Quitar prefijo de proveedor si llega en el id.
    let m = m.split('/').next_back().unwrap_or(&m);

    // Orden: reglas más específicas primero.
    if m.contains("gpt-4o-mini") {
        return Some(p(0.15, 0.60));
    }
    if m.contains("gpt-4o") {
        return Some(p(2.50, 10.0));
    }
    if m.contains("gpt-4.1-mini") {
        return Some(p(0.40, 1.60));
    }
    if m.contains("gpt-4.1") {
        return Some(p(2.00, 8.00));
    }
    if m.contains("o4-mini") || m.contains("o3-mini") {
        return Some(p(1.10, 4.40));
    }
    if m.contains("o3") {
        return Some(p(2.00, 8.00));
    }
    if m.contains("claude-3-5-haiku") || m.contains("claude-3.5-haiku") {
        return Some(p(0.80, 4.00));
    }
    if m.contains("claude-3-5-sonnet")
        || m.contains("claude-3.5-sonnet")
        || m.contains("claude-3-7-sonnet")
        || m.contains("claude-3.7-sonnet")
    {
        return Some(p(3.00, 15.0));
    }
    if m.contains("claude-3-opus") || m.contains("claude-3-opus") {
        return Some(p(15.0, 75.0));
    }
    if m.contains("gemini-2.5-flash") || m.contains("gemini-2.0-flash") {
        return Some(p(0.30, 2.50));
    }
    if m.contains("gemini-2.5-pro") {
        return Some(p(1.25, 10.0));
    }
    if m.contains("gemini-1.5-flash") {
        return Some(p(0.075, 0.30));
    }
    if m.contains("gemini-1.5-pro") {
        return Some(p(1.25, 5.00));
    }
    // Modelos locales / desconocidos: coste cero (Ollama, vLLM, etc.).
    None
}

/// Coste estimado en USD para un uso.
pub fn estimate_cost(model: &str, prompt_tokens: i64, completion_tokens: i64) -> f64 {
    match price_for(model) {
        Some(price) => {
            (prompt_tokens as f64 / 1_000_000.0) * price.input_per_m
                + (completion_tokens as f64 / 1_000_000.0) * price.output_per_m
        }
        None => 0.0,
    }
}
