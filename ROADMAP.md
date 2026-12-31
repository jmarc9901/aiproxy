# AIProxy · Roadmap público

> *Seguridad y control para toda tu IA: local o en la red.*
>
> Este roadmap describe la dirección prevista del producto. Las fechas y el orden pueden ajustarse según la validación con usuarios y el trabajo académico de origen. Los elementos marcados **(previsto)** no están disponibles todavía.

**Leyenda:**

- `[x]` disponible / completado en el repositorio.
- `[~]` en desarrollo activo para la versión indicada.
- `[ ]` planificado.

> **Estado de la instantánea (31-dic-2026):** el repositorio contiene la identidad de marca (`docs/brand.md`), el contrato de API v1 (`docs/api-contract.md`), la configuración de ejemplo (`config/aiproxy.example.yaml`), la migración inicial de SQLite (`migrations/0001_init.sql`), la carga de configuración con overrides por entorno (`src/config.rs`), el cifrado (`src/crypto.rs`), los detectores de `src/policy/` (secretos, PII, inyección ES/EN, reglas, rate limit y MCP) y el scaffold React/Vite del dashboard con su cliente API. La persistencia (`src/db`) y los detectores ya están parcialmente en el árbol; quedan el proxy (`src/proxy`), la API HTTP (`src/httpapi`), el CLI real en `src/main.rs` y el resto de páginas del dashboard. Por eso muchas funciones aparecen como `[~]` aunque el contrato ya las defina.

---

## v0.1 — MVP «Puerta» (local-first, un solo usuario)

Objetivo: colocar a AIProxy delante de OpenAI y Ollama, inspeccionar el tráfico, gobernar claves y presupuesto, y ofrecer visibilidad completa desde el dashboard.

### Base del proyecto

- [x] Identidad de marca, terminología y tono (`docs/brand.md`).
- [x] Contrato de API de gestión y proxy v1 (`docs/api-contract.md`).
- [x] Configuración YAML de ejemplo con todos los módulos (`config/aiproxy.example.yaml`).
- [x] Esquema inicial SQLite: claves, proveedores, tráfico, hallazgos, alertas, auditoría, MCP y aprobaciones (`migrations/0001_init.sql`).
- [x] Manifiesto Rust con dependencias base (Axum, Tokio, reqwest, rusqlite, AES-GCM, regex, clap).
- [~] Estructura de una sola crate con módulos `config`, `crypto`, `db`, `policy`, `proxy`, `httpapi`, `observability`, `state`.
- [~] Dashboard React + Vite + Tailwind con cliente tipado contra `/api/v1`.

### Proxy compatible con OpenAI

- [~] `POST /v1/chat/completions` con inspección, política, enrutado y reenvío.
- [~] **Streaming SSE** de respuestas (tokens en tiempo real).
- [~] `POST /v1/embeddings` con registro mínimo.
- [~] `GET /v1/models` agregando modelos de proveedores habilitados.
- [~] Enrutado por `model_map` y por prefijo `proveedor/modelo` (por ejemplo `ollama/llama3.2`).
- [~] Proveedores OpenAI, Ollama y tipo genérico OpenAI-compatible; tipo `anthropic` reservado.
- [~] Cabeceras `x-aiproxy-request-id`, `x-aiproxy-decision`, `x-aiproxy-provider`.
- [~] Formato de error de política con hallazgos y códigos (`policy_blocked`, `budget_exceeded`, `rate_limited`, …).

### Motor de políticas (DLP y guardrails)

- [~] Detector de **secretos** (claves de proveedores/tokens; acción `allow`/`redact`/`block`).
- [~] Detector de **PII** (`email`, `phone`, `credit_card`, `iban`, `dni`, `ip`) con redacción.
- [~] Detector de **prompt injection en español e inglés** con umbral configurable.
- [~] **Reglas personalizadas** con expresiones regulares Rust (sin *lookaround*), alcance request/response/both y severidad.
- [~] Modos **`audit`** (solo registro) y **`enforce`** (aplicación real).
- [~] Escaneo de respuestas (`scan_responses`).
- [~] Presupuesto mensual por clave con umbrales de alerta y `block`/`warn`.
- [~] Rate limit por clave (RPM) con `429 rate_limited`.
- [~] Cifrado AES-256-GCM de claves de proveedor con clave maestra local.

### Claves, proveedores y dashboard

- [~] **Claves virtuales** `aipx_live_…`/`aipx_test_…`: creación, copia del secreto una sola vez, hash SHA-256, revocación y eliminación; presupuesto, RPM, modelos permitidos y caducidad.
- [~] Pantalla de **Resumen** con series, modelos, detectores y hallazgos recientes (24 h/7 d/30 d).
- [~] Pantalla de **Tráfico** con filtros y detalle (extractos redactados + hallazgos).
- [~] Pantalla de **Políticas** (formulario completo y validación de regex).
- [~] Pantalla de **Proveedores** con alta/edición y botón **Probar** (latencia y mensaje).
- [~] Pantalla de **Alertas** con resolución.
- [~] Pantalla de **Auditoría** de acciones de gestión.
- [~] Pantalla de **Ajustes** con versión y rutas reales (`db_path`, `data_dir`, `config_path`).
- [~] Modo **demo** del dashboard sin backend (`VITE_USE_MOCK=true` / botón en el login).
- [~] Autenticación de gestión con token admin (`Authorization: Bearer` o `x-admin-token`).

### Agentes y MCP (gobierno)

- [~] **Registro de servidores MCP** (`stdio`/`http`/`sse`) con comando, args, URL y entorno.
- [~] **Reglas de herramientas** (`tool_rules`) con acción por defecto y patrones.
- [~] **Cola de aprobaciones** con aprobar/denegar y trazabilidad.
- [ ] **Proxy MCP real** que intercepte y gobierne llamadas stdio/http extremo a extremo → v0.2.

### Operación y empaquetado

- [~] CLI `aiproxy run` (servidor), `aiproxy init`, `aiproxy key create/list/revoke`, `aiproxy doctor`.
- [~] `deploy/docker/Dockerfile` multi-etapa y `docker-compose.yml` con servicio `aiproxy` y volumen `./data`.
- [~] Health checks `/healthz` y `/api/v1/health`.
- [x] Documentación: manual de usuario, despliegue, seguridad, conducta, licencias y contribución.

**Criterio de salida de v0.1:** una persona instala AIProxy en menos de 15 minutos, conecta una app de ejemplo con una clave virtual, ve un bloqueo de inyección y una redacción de secreto en el dashboard, y puede hacer backup de sus datos.

---

## v0.2 — «Profundidad»: proxy MCP, streaming y clientes

Objetivo: gobernar también el tráfico de agentes y herramientas, reducir la fuga de datos en respuestas en tiempo real y facilitar la conexión automática de clientes.

- [ ] **Proxy MCP real** con transportes **stdio y HTTP/SSE**: descubrimiento de herramientas, interceptación de `tools/call`, aplicación de reglas y aprobaciones en línea.
- [ ] **Redacción en streaming**: inspección y sustitución de datos sensibles en respuestas SSE por fragmentos, sin esperar al mensaje completo.
- [ ] Traductor/conector **Anthropic nativo** (`/v1/messages`) para Claude Code y SDK de Anthropic.
- [ ] **Auto-configuración de clientes**: detección y escritura guiada de configuraciones de Cursor, Continue, Claude Code, Open WebUI y variables de entorno.
- [ ] Asistente de **primer arranque** en el dashboard (wizard de proveedor + primera clave + prueba de bloqueo).
- [ ] **Alertas por webhook** (Slack/Discord/Teams/endpoint genérico) y correo electrónico (SMTP).
- [ ] Comandos CLI completos: `aiproxy init` interactivo, `key`, `doctor`, `backup`/`restore` y `migrate`.
- [ ] Gestión de **reglas y listas** importables/exportables (YAML/JSON) y suscripción a listas de expresiones.
- [ ] Métricas Prometheus (`/metrics`) y trazas OpenTelemetry opcionales.
- [ ] Pruebas de integración de extremo a extremo con proveedores de grabación/reproducción (sin depender de APIs de pago).
- [ ] Endurecimiento del empaquetado: imágenes multi-arquitectura (amd64/arm64), firma de releases y SBOM.

---

## v0.3 — «Escritorio»: app local y detección avanzada

Objetivo: experiencia de producto instalable para usuarios no técnicos, con detección local más robusta.

- [ ] **App de escritorio con Tauri** para Windows, macOS y Linux.
- [ ] **Instaladores** (MSI/EXE, DMG, AppImage/deb/rpm), firma de código y actualizaciones automáticas.
- [ ] Icono en **bandeja**, arranque con el sistema, notificaciones de bloqueos y apertura del dashboard.
- [ ] **Clasificador de inyección ONNX local** (modelo pequeño en el dispositivo) como capa semántica complementaria a las reglas.
- [ ] Perfiles de política predefinidos (Desarrollo, Privacidad máxima, Solo local, Auditoría).
- [ ] **Interruptor de emergencia** (*kill switch*) para cortar todo el tráfico proxy con un clic.
- [ ] Visor de tráfico en vivo tipo terminal y inspector de petición/respuesta.
- [ ] Gestión de múltiples entornos/localizaciones (equipo personal vs. servidor del equipo).
- [ ] Copias de seguridad cifradas y restauración asistida desde la app.

---

## v0.4 — «Equipos»: multiusuario, cumplimiento y escala

Objetivo: uso compartido en equipos y pequeñas organizaciones con gobierno, identidad y cumplimiento.

- [ ] Base de datos **PostgreSQL** además de SQLite, con migraciones compatibles.
- [ ] **RBAC**: roles administrador, auditor, desarrollador/lector; permisos por clave, proveedor y política.
- [ ] **SSO/OIDC** (y SAML en edición comercial) e inicio de sesión de equipo.
- [ ] Espacios de trabajo y políticas heredadas por equipo/proyecto.
- [ ] Alta disponibilidad: réplicas sin estado detrás de balanceador y sesiones compartidas.
- [ ] Registro de auditoría inmutable con exportación a **SIEM** (syslog/webhook/OCSF).
- [ ] **Informes de cumplimiento UE AI Act** (registros de uso, intervención humana, gobernanza de datos) y plantillas para ISO 27001/RGPD.
- [ ] **Threat intelligence**: feeds de indicadores (claves filtradas, dominios maliciosos, patrones de inyección) con actualización local.
- [ ] **Plugin de navegador** para auditar/redactar en aplicaciones web de IA que no permiten cambiar el `base_url`.
- [ ] Despliegue **Kubernetes/Helm** y modo *sidecar* para agentes.
- [ ] Cuotas y presupuestos jerárquicos (organización → equipo → clave) con carga de costes por centro.

---

## Más allá del roadmap actual (ideas en evaluación)

- Escaneo de respuestas con modelos locales de clasificación de datos.
- Gobierno de *prompts* y plantillas aprobadas.
- Detección de uso de código con licencias incompatibles en respuestas.
- Modo pasarela para múltiples cuentas del mismo proveedor con balanceo y conmutación por error.
- Marketplace de políticas y reglas de la comunidad.
- Integración con gestores de secretos (Vault, AWS Secrets Manager, Azure Key Vault).

---

## Cómo influir en el roadmap

1. Abre un **issue** con la plantilla de solicitud de función en `github.com/jmarc9901/aiproxy`.
2. Describe tu escenario real, el proveedor/cliente afectado y cómo medirías el éxito.
3. Vota con 👍 los issues que te importen; las decisiones de priorización los tienen en cuenta.
4. Si quieres contribuir código, lee [`CONTRIBUTING.md`](./CONTRIBUTING.md). Las funciones de equipo (RBAC/SSO/Postgres) se coordinan de forma especial por la doble licencia; consulta [`LICENSING.md`](./LICENSING.md).

> Las marcas y nombres de terceros (OpenAI, Anthropic, Ollama, Cursor, Continue, Claude, etc.) pertenecen a sus respectivos titulares; AIProxy es un proyecto independiente no afiliado a ellos.
