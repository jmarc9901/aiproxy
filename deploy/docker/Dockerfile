# syntax=docker/dockerfile:1

# =============================================================================
# AIProxy · imagen de producción (dashboard + binario Rust)
# Construye el frontend y el núcleo en etapas separadas.
# =============================================================================

# ---- 1) Dashboard React ------------------------------------------------------
FROM node:22-alpine AS dashboard
WORKDIR /app
COPY apps/dashboard/package.json apps/dashboard/package-lock.json* ./
# npm ci cuando existe lock; si no, instalación normal.
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi
COPY apps/dashboard/ ./
RUN npm run build

# ---- 2) Núcleo Rust ----------------------------------------------------------
FROM rust:1.85-bookworm AS builder
WORKDIR /build

# Dependencias primero (mejor caché). El toolchain de rust ya incluye cc.
COPY Cargo.toml Cargo.lock* ./
RUN mkdir -p src && \
    printf 'fn main() {}\n' > src/main.rs && \
    printf 'pub mod config;\n' > src/lib.rs && \
    cargo build --release || true

# Código y recursos reales.
COPY src ./src
COPY migrations ./migrations
COPY config ./config
# Forzar la recompilación de la crate final con el código real.
RUN touch src/main.rs src/lib.rs && \
    cargo build --release

# ---- 3) Runtime mínimo -------------------------------------------------------
FROM debian:bookworm-slim AS runtime
RUN apt-get update && \
    apt-get install -y --no-install-recommends ca-certificates curl && \
    rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY --from=builder /build/target/release/aiproxy /usr/local/bin/aiproxy
COPY --from=dashboard /app/dist ./apps/dashboard/dist
COPY config/aiproxy.example.yaml ./config/aiproxy.example.yaml

ENV AIPROXY_HOST=0.0.0.0 \
    AIPROXY_PORT=8080 \
    AIPROXY_DATA_DIR=/data \
    RUST_LOG=info

VOLUME ["/data"]
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD curl -fsS http://127.0.0.1:8080/healthz || exit 1

ENTRYPOINT ["aiproxy"]
CMD ["run"]
