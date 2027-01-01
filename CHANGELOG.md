# Changelog

Todos los cambios relevantes de AIProxy se documentan aquí. Formato basado en
[Keep a Changelog](https://keepachangelog.com/es/1.1.0/) y versionado semántico.

## [Unreleased]

### Añadido
- Informe de cumplimiento en formato **HTML autónomo imprimible a PDF**
  (`?format=html`) y botón **HTML/PDF** en la página Auditoría.

## [0.3.0] — 2027-01-01

### Añadido
- **Dashboard embebido en el binario** con la feature `embed-dashboard`
  (`rust-embed` + `mime_guess`): el `.exe` de release sirve la SPA y los assets
  sin necesidad de `apps/dashboard/dist`; fallback SPA a `index.html` y cabeceras
  de caché para assets hasheados.
- **Informe de cumplimiento** `GET /api/v1/reports/compliance?format=md|json`
  con agregación real y 12 controles RGPD/UE AI Act con evidencia.
- Botones de exportación Markdown/JSON en la página Auditoría del dashboard.

### Verificación
- Binario embebido probado desde un directorio vacío (UI, rutas SPA, assets y API).
- Informe verificado con datos reales y `401` sin token.

## [0.2.0] — 2027-01-01

### Añadido
- **Conector nativo Anthropic Messages** (`POST /v1/messages`): permite colocar
  Claude Code y clientes Anthropic detrás de AIProxy. Inspecciona `system`,
  mensajes, bloques `tool_result` (inyección indirecta desde archivos, web o
  estado de un juego), descripciones/esquemas de herramientas y bloques
  `tool_use` con gobierno MCP. Soporta streaming SSE con captura de uso y
  autenticación `x-api-key`/`anthropic-version`.
- **Proxy MCP stdio real** (`aiproxy mcp-proxy -- <servidor>`): relé JSON-RPC
  newline-delimited entre un cliente MCP y un servidor local; aplica
  `allow / review / deny` en `tools/call`; las llamadas denegadas reciben error
  JSON-RPC y no se ejecutan; las revisadas se retienen hasta la aprobación del
  dashboard/API (timeout 120 s); todo queda auditado.
- Servidor MCP falso (`scripts/fake-mcp-server.mjs`) y smokes E2E
  `scripts/smoke-anthropic.mjs` (13 comprobaciones) y
  `scripts/smoke-mcp-proxy.mjs` (5 comprobaciones).
- Atribución de autor en CLI, dashboard, README y `AUTHORS.md`.

### Cambiado
- Dashboard modernizado a **React 19, Vite 8, Tailwind CSS 4 (migración de tema a
  `@theme`/PostCSS), TypeScript 7, lucide-react 1 y tailwind-merge 3**.
- `rand` 0.8 → 0.10 (API `rng`/`RngExt`/`fill`).
- Acciones de CI `actions/checkout` y `actions/setup-node` a v7.
- Dependabot: 12 PR de actualización resueltos mediante actualización
  consolidada verificada (0 PR abiertos, 0 alertas abiertas).

### Verificación
- 12/12 tests unitarios Rust; 40/40 smoke OpenAI; 13/13 smoke Anthropic;
  5/5 smoke del proxy MCP. Build estricto `tsc --noEmit && vite build` correcto.

## [0.1.0] — 2026-12-31

### Añadido
- Proxy OpenAI-compatible (`/v1/chat/completions` con streaming, `/v1/models`,
  `/v1/embeddings`) con enrutado multi-proveedor (OpenAI, Ollama, genérico).
- Motor de políticas: secretos (12 patrones), PII (email, teléfono, tarjeta con
  Luhn, IBAN mód-97, DNI/NIE, IP), inyección ES/EN (19 patrones ponderados),
  reglas regex personalizadas y gobierno MCP. Modos enforce/audit.
- Claves virtuales (hash SHA-256), token admin, rate limit y presupuesto mensual.
- Persistencia SQLite (WAL): peticiones, hallazgos, alertas, auditoría,
  proveedores (claves cifradas AES-256-GCM), servidores MCP y aprobaciones.
- Dashboard React/TS/Tailwind con 9 secciones, gráficas SVG, modo demo y tema
  claro/oscuro.
- Seguridad: CSP, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`,
  `Permissions-Policy`, CORS restringido, límite de cuerpo y contención de rutas
  en el fallback del SPA.
- Documentación EN/ES, manual de usuario, guía de despliegue, documentación
  académica (TFG), Dockerfile/compose, smoke E2E y release con binario Windows.

[0.3.0]: https://github.com/jmarc9901/aiproxy/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/jmarc9901/aiproxy/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/jmarc9901/aiproxy/releases/tag/v0.1.0
