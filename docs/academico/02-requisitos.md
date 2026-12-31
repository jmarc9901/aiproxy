# 02 · Ingeniería de requisitos

> Capítulo de requisitos del sistema AIProxy v0.1. Los requisitos se derivan del
> contrato real `docs/api-contract.md`, el esquema `migrations/0001_init.sql`, la
> configuración `config/aiproxy.example.yaml`, el manifiesto `Cargo.toml` y el
> código existente a 31-dic-2026. Los valores numéricos de rendimiento son
> **objetivos de aceptación de diseño**, aún no medidos; la campaña de medidas se
> define en el capítulo 04.

---

## 1. Introducción

### 1.1 Propósito

Especificar qué debe hacer AIProxy, para quién y con qué criterios de calidad,
estableciendo la trazabilidad entre cada necesidad, su implementación y su
prueba. El capítulo cubre:

- metodología de elicitación y especificación;
- personas y escenarios de uso;
- historias de usuario con criterios de aceptación;
- requisitos funcionales (RF) y no funcionales (RNF);
- priorización MoSCoW;
- matriz de trazabilidad;
- casos de uso principales.

### 1.2 Alcance de la versión 0.1

**Dentro del alcance:** proxy OpenAI-compatible para `chat/completions`,
`embeddings` y `models`; proveedores OpenAI-compatible y Ollama; detección de
secretos, PII, inyección y reglas propias; claves virtuales; presupuesto y rate
limit; registro, hallazgos, alertas y auditoría; gestión de servidores MCP y
aprobaciones; dashboard web; despliegue en binario y Docker.

**Fuera del alcance de 0.1 (trabajo futuro):** proxy MCP con transporte
`stdio`/HTTP y retención real de llamadas (hoy se evalúan los `tool_calls` de las
respuestas no streaming del modelo, según el comentario de `src/policy/mcp.rs`);
cliente Anthropic nativo (hoy se recomienda el conector OpenAI-compatible);
aplicación de escritorio Tauri; RBAC multiusuario; PostgreSQL y alta
disponibilidad; SSO/OIDC; clasificación de inyección con ML/ONNX; TLS propio;
métricas Prometheus; caché y *fallback* de proveedores.

### 1.3 Referencias del capítulo

Se siguen como guía **ISO/IEC/IEEE 29148** (requisitos), **ISO/IEC 25010**
(calidad), el formato de historias de usuario con criterios de aceptación tipo
Given/When/Then y la priorización MoSCoW (DSDM/Agile Business Consortium).

---

## 2. Metodología de ingeniería de requisitos

### 2.1 Fuentes de requisitos

| Fuente | Tipo de requisito que aporta |
|---|---|
| `docs/api-contract.md` | Contrato de endpoints, tipos, códigos de error y comportamiento del frontend. |
| `migrations/0001_init.sql` | Requisitos de persistencia, entidades y relaciones. |
| `config/aiproxy.example.yaml` | Parámetros de política, valores por defecto y semántica operativa. |
| `Cargo.toml` | Restricciones tecnológicas y capacidades de las que se dispone realmente. |
| `docs/brand.md` | Requisitos de terminología, tono, accesibilidad y enmascarado. |
| Código `src/` y `apps/dashboard/src/` | Requisitos ya implementados y decisiones de diseño verificables. |
| Estudio de mercado (capítulo 01) | Necesidades no cubiertas y requisitos diferenciadores. |
| Personas y escenarios definidos en este capítulo | Necesidades de usuario y criterios de aceptación. |

### 2.2 Proceso iterativo

```mermaid
flowchart LR
    E["Elicitación<br/>(código, contrato, mercado, personas)"] --> A["Análisis y<br/>modelado"]
    A --> S["Especificación<br/>(RF/RNF/HU)"]
    S --> V["Validación<br/>(contrato + pruebas)"]
    V --> T["Trazabilidad<br/>(módulo · tabla · test)"]
    T -.cambios.-> E
```

Los requisitos se consideran **baseline** cuando tienen: identificador,
descripción verificable, prioridad, origen y prueba asociada. Los cambios en el
contrato o el esquema obligan a revisar esta matriz.

### 2.3 Criterios de calidad de un requisito

Cada RF/RNF debe ser: **necesario, inequívoco, verificable, consistente,
completo y trazable**. Se evitan formulaciones como «rápido» o «seguro» sin
métrica o mecanismo concreto; los RNF incluyen umbral o evidencia.

---

## 3. Personas (*personas*)

| Persona | Contexto | Objetivo principal | Dolor actual | Funciones clave que usa |
|---|---|---|---|---|
| **Laura, usuaria preocupada por la privacidad** | Trabaja en un portátil Windows con Ollama y herramientas de IA; pega documentos de trabajo. | Usar IA sin filtrar datos de sus clientes o claves. | No sabe qué envía cada app; las extensiones y CLIs usan sus claves. | Proxy local, DLP secretos/PII, modo auditoría, dashboard en localhost. |
| **Diego, desarrollador de agentes** | Construye agentes que llaman modelos y herramientas MCP. | Integrar un endpoint estable y gobernar las herramientas de su agente. | Cada agente gestiona claves distintas; una tool call puede ejecutar comandos peligrosos. | API OpenAI-compatible, claves virtuales por app, reglas MCP, aprobaciones, logs. |
| **Marta, administradora de una pyme/equipo** | Gestiona 15 personas y un presupuesto de IA; usa proveedores cloud y local. | Controlar gasto, accesos y cumplimiento sin un equipo de seguridad. | Facturas sorpresa, shadow AI, nadie sabe qué se envió. | Presupuestos, rate limit, alertas, proveedores cifrados, dashboard, auditoría. |
| **Carlos, auditor/responsable de cumplimiento** | Revisa evidencias para RGPD/ISO 42001 y responde a incidentes. | Reconstruir qué pasó, cuándo y qué decisión tomó el sistema. | Logs incompletos, secretos en texto claro, falta de trazabilidad. | `requests`, `findings`, `audit_events`, `approvals`, extractos redactados. |
| **Agente autónomo (actor no humano)** | CLI de codificación o agente MCP que realiza llamadas repetidas. | Completar tareas con mínima fricción. | Los bloqueos opacos rompen su flujo; necesita errores procesables. | Respuestas de error con código y `findings`, cabeceras `x-aiproxy-*`, flujo de aprobación. |

### 3.1 Escenarios de contexto

- **E1 · Portátil:** Laura instala AIProxy en Windows, configura su `OPENAI_API_KEY`
  una sola vez, apunta sus herramientas a `http://127.0.0.1:8080/v1` y revisa en el
  dashboard qué se habría redactado en modo auditoría antes de pasar a enforce.
- **E2 · Pyme:** Marta despliega AIProxy en un pequeño servidor Linux detrás de
  un reverse proxy con TLS, crea una clave virtual por equipo, fija 25 USD/mes y
  120 RPM por defecto, y recibe alertas al 80 % y 100 % del presupuesto.
- **E3 · Agente:** Diego conecta su agente con MCP; la herramienta `shell.exec`
  queda en `deny`, `filesystem.write_file` en `review` y las `*.read_*` en
  `allow`; una llamada de escritura genera una aprobación que Marta resuelve
  desde el panel.
- **E4 · Incidente:** Carlos filtra las peticiones bloqueadas, abre el detalle,
  revisa los hallazgos enmascarados y exporta la evidencia (hoy mediante la API
  y la base SQLite; exportación CSV/JSON masiva, trabajo futuro).

---

## 4. Historias de usuario y criterios de aceptación

### Épica A · Conectividad y proxy

**HU-A1 · Aplicación compatible.** Como desarrollador, quiero cambiar solo la
`base_url` de mi SDK OpenAI a AIProxy para que mi aplicación funcione sin cambios
de código.

Criterios de aceptación:

1. Dado AIProxy arrancado y un proveedor habilitado, cuando hago `POST /v1/chat/completions` con un cuerpo OpenAI válido, recibo una respuesta con el mismo esquema (incluyendo `choices`, `usage`).
2. Si el cuerpo pide `stream: true`, la respuesta es `text/event-stream` y los fragmentos se reenvían en orden.
3. Las cabeceras `x-aiproxy-request-id`, `x-aiproxy-decision` y `x-aiproxy-provider` están presentes.
4. `GET /v1/models` agrega los modelos de proveedores habilitados y `GET /healthz` responde `{"status":"ok"}`.

**HU-A2 · Enrutado.** Como administrador, quiero que los modelos locales
(`llama3.2`, `qwen2.5`, `deepseek-r1`) se enruten a Ollama y el resto al
proveedor por defecto, y poder forzar `proveedor/modelo`.

Criterios: (i) `model_map` dirige el modelo exacto al proveedor; (ii) el prefijo
`proveedor/modelo` selecciona ese proveedor; (iii) si no hay proveedor capaz, se
responde `503 no_provider`.

**HU-A3 · Embeddings.** Como desarrollador, quiero usar `POST /v1/embeddings`
con registro mínimo para no romper flujos RAG. Criterio: la petición se reenvía
y se registra con el modelo y el proveedor, sin aplicar el pipeline completo de
chat en v0.1.

### Épica B · Autenticación y claves

**HU-B1 · Claves virtuales.** Como Marta, quiero crear una clave por aplicación,
ver solo su prefijo y revocarla sin tocar la clave del proveedor.

Criterios:

1. Al crear, la respuesta incluye el `secret` completo **una sola vez** (`ApiKeyCreated.secret`); la lista solo muestra `key_prefix`.
2. La base guarda `key_hash` SHA-256 y no el secreto.
3. Una clave revocada o eliminada deja de autenticar con `401 unauthorized`.
4. Puedo definir presupuesto, RPM, modelos permitidos y caducidad por clave.

**HU-B2 · Modo local sin clave.** Como Laura, quiero poder usar el proxy en
localhost sin claves virtuales si `auth.require_virtual_key: false`. Criterio:
con `true` (valor por defecto del ejemplo), `/v1` exige clave virtual o token
admin; con `false`, permite tráfico local sin clave.

### Épica C · Protección de datos

**HU-C1 · Secretos.** Como Laura, quiero que las claves que pego se detecten y
redacten antes de salir de mi equipo. Criterios: se detectan al menos los
patrones implementados (OpenAI, Anthropic, Google, GitHub, AWS, Slack, Stripe,
clave privada, JWT, Bearer y asignación genérica); en acción `redact` el
proveedor recibe marcadores `[REDACTED:<REGLA>]`; el hallazgo guarda el valor
enmascarado.

**HU-C2 · PII.** Como Carlos, quiero que los datos personales se detecten con
validación para reducir falsos positivos. Criterios: email, teléfono, tarjeta
(Luhn), IBAN (módulo 97), DNI/NIE (letra de control) e IP se detectan solo si
pasan el validador; los valores se guardan enmascarados.

**HU-C3 · Inyección.** Como Diego, quiero que los intentos de inyección en
español e inglés se bloqueen por umbral. Criterios: una puntuación ≥
`injection.threshold` (0.60 por defecto) con acción `block` devuelve `403
policy_blocked` con los hallazgos; en modo `audit` la petición sigue y el
registro muestra la acción que se habría aplicado.

**HU-C4 · Reglas propias.** Como Marta, quiero añadir regex propias (por ejemplo
bloquear el nombre interno «Proyecto Fénix») con alcance request/response/both.
Criterios: una regex inválida se rechaza al guardar con `400` y detalle; una
regla `block` genera el `403` correspondiente; una regla `redact` sustituye el
texto.

### Épica D · Gobierno y coste

**HU-D1 · Presupuesto.** Como Marta, quiero un tope mensual en USD y alertas al
80 % y 100 %. Criterios: al superar el umbral de aviso se crea una alerta; con
`on_exceed: block` y presupuesto agotado, las nuevas peticiones se rechazan con
`429 budget_exceeded`; con `warn` se permite y se alerta.

**HU-D2 · Rate limit.** Como Marta, quiero limitar peticiones por minuto y clave.
Criterio: superar `rate_limit_per_min` de la clave o el `default_rpm` (120)
devuelve `429 rate_limited`; el contador es de ventana fija de 60 s en memoria.

**HU-D3 · Alertas.** Como Carlos, quiero ver alertas abiertas y resolverlas.
Criterios: `GET /api/v1/alerts?status=open`, `POST /alerts/{id}/resolve` y
persistencia en la tabla `alerts`.

**HU-D4 · Auditoría.** Como Carlos, quiero un registro inmutable (a nivel de
aplicación) de las acciones de gestión. Criterio: crear/revocar claves, editar
políticas, proveedores y decisiones de aprobación generan eventos en
`audit_events` con actor, acción, objetivo, fecha e IP.

### Épica E · Agentes y MCP

**HU-E1 · Política de herramientas.** Como Diego, quiero declarar reglas por
herramienta con comodines (`shell.exec` deny, `filesystem.write_file` review,
`*.read_*` allow). Criterio: la primera regla que coincide decide; si ninguna,
se usa `mcp.default_action` (`review` en el ejemplo).

**HU-E2 · Aprobación humana.** Como Marta, quiero que una herramienta en
`review` genere una aprobación pendiente que yo pueda aprobar o denegar.
Criterios: se crea fila en `approvals` con argumentos (enmascarados), estado
`pending`; los endpoints de decisión actualizan estado, fecha y decisor; el
código de error es `approval_required` (403).

### Épica F · Experiencia y despliegue

**HU-F1 · Dashboard.** Como Marta, quiero un panel en español con resumen,
tráfico, hallazgos, claves, proveedores, políticas, alertas, auditoría, MCP y
aprobaciones. Criterios: usa el contrato `/api/v1`, tolera campos nulos, guarda
el token en `localStorage` (`aiproxy.token`), vuelve a login ante 401 y ofrece
modo demo sin backend (`VITE_USE_MOCK=true`).

**HU-F2 · Primer arranque.** Como Laura, quiero que al arrancar sin token
configurado se genere uno y se guarde, y que la clave de proveedor se cifre.
Criterios: `data/master.key` se crea con 32 bytes aleatorios (0600 en Unix); las
claves de proveedor se guardan como `enc:v1:<hex(nonce||cifrado+tag)>`;
`GET /api/v1/settings` informa si el token está configurado.

**HU-F3 · Instalación.** Como administrador de servidor, quiero binario y
contenedor. Criterios: `cargo build --release` genera un único binario con
SQLite embebido (`rusqlite/bundled`); existe ruta de despliegue Docker (el
Dockerfile definitivo se completa en la Fase 1/4); el futuro instalador Tauri
para Windows/macOS/Linux se marca como Fase 3.

---

## 5. Requisitos funcionales

### 5.1 Tabla maestra

| ID | Requisito | Resumen verificable | Prioridad | Origen |
|---|---|---|---|---|
| RF-01 | Servidor proxy OpenAI-compatible | `POST /v1/chat/completions`, `GET /v1/models`, `POST /v1/embeddings`, `GET /healthz`. | Must | Contrato |
| RF-02 | Enrutado multi-proveedor | Prefijo `proveedor/modelo`, `routing.model_map`, `default_provider`; error `no_provider` 503. | Must | Config/contrato |
| RF-03 | Streaming SSE | Reenvío de `stream:true`, cabeceras y captura de uso con `stream_options`. | Must | Contrato |
| RF-04 | Autenticación proxy | Clave virtual Bearer o token admin; `require_virtual_key`; 401 `unauthorized`. | Must | Contrato/config |
| RF-05 | Gestión de claves virtuales | Crear/listar/revocar/eliminar; hash SHA-256; prefijo; presupuesto, RPM, modelos, caducidad. | Must | API/BD |
| RF-06 | Detección de secretos | 12 reglas de proveedor/genéricas con severidad y grupo de captura. | Must | `policy/secrets.rs` |
| RF-07 | Detección de PII | Email, teléfono, tarjeta Luhn, IBAN mod97, DNI/NIE, IP con validadores. | Must | `policy/pii.rs` |
| RF-08 | Detección de inyección | 19 patrones ES/EN ponderados; puntuación máx+bonificación; umbral 0.60. | Must | `policy/injection.rs` |
| RF-09 | Reglas personalizadas | Regex de usuario con acción, alcance y severidad; validación al guardar. | Must | Config/API |
| RF-10 | Motor de acciones y modos | `allow/redact/block/review/warn`; `audit` vs `enforce`; hallazgos y errores estándar. | Must | Contrato |
| RF-11 | Presupuestos | Mensual USD por clave y por defecto; `alert_at [0.8,1.0]`; `block/warn`. | Must | Config/BD |
| RF-12 | Rate limit | Ventana fija 60 s por clave; RPM por clave y `default_rpm 120`; 429. | Must | `ratelimit.rs` |
| RF-13 | Registro de tráfico | Resumen por petición, tokens, coste, latencia, decisión, extractos redactados. | Must | Tabla `requests` |
| RF-14 | Hallazgos | Un registro por detector con severidad, acción, ubicación y coincidencia enmascarada. | Must | Tabla `findings` |
| RF-15 | Alertas | Generación, listado por estado y resolución. | Should | Tabla `alerts` |
| RF-16 | Auditoría de gestión | Registro de acciones administrativas con actor, acción, objetivo, IP. | Should | Tabla `audit_events` |
| RF-17 | Gestión de proveedores | CRUD, prueba de conexión, modelos, clave cifrada y pista `••••últimos4`. | Must | API/`crypto.rs` |
| RF-18 | Gobierno MCP | CRUD de servidores; reglas glob; evaluación de `tool_calls` en respuestas. | Should (Fase 2/3) | `mcp.rs`/API |
| RF-19 | Aprobaciones humanas | Bandeja `pending`, aprobar/denegar, persistencia de decisión. | Should | Tabla `approvals` |
| RF-20 | Dashboard web | Vistas completas del contrato, login, modo demo, diseño de marca y responsive. | Must | `apps/dashboard` |
| RF-21 | CLI | Binario con `clap`: arranque, `--config`, `check` de políticas, generación de token. | Should (parcial: stub hoy) | `Cargo.toml`/`main.rs` |
| RF-22 | Configuración | YAML + `.env` + variables `AIPROXY_*`; rutas por defecto; validación de política. | Must | `config.rs` |
| RF-23 | Observabilidad | Logs `tracing` con nivel configurable, `request_id`, errores estructurados. | Should | `observability.rs` |
| RF-24 | API de gestión | `/api/v1` JSON `snake_case`, token admin por Bearer o `x-admin-token`. | Must | Contrato |
| RF-25 | Instalación escritorio | Empaquetado Tauri para Windows/macOS/Linux con el dashboard embebido. | Could (Fase 3) | Roadmap |
| RF-26 | Despliegue servidor | Binario Linux/Windows, imagen Docker, documentación y ejemplo de reverse proxy TLS. | Must/Should | Roadmap Fase 1/4 |

### 5.2 Detalle de comportamientos críticos

**RF-10 · Semántica de modos.** En `enforce`, las acciones `redact` modifican el
cuerpo reenviado y `block` corta con el error de política; `review` crea una
aprobación y devuelve `approval_required` en el flujo de herramientas. En
`audit`, el tráfico no se altera ni se bloquea: se persisten los hallazgos con la
acción *calculada* y `requests.decision` refleja `allow` efectivo, mientras el
mensaje del hallazgo conserva la acción propuesta. Esta distinción permite medir
falsos positivos antes de endurecer.

**RF-13 · Privacidad de los extractos.** `request_excerpt` y
`response_excerpt` se guardan **redactados y truncados** (el esquema lo indica en
su comentario); `findings.matched` se guarda siempre enmascarado. El frontend
además aplica `maskSecret` (conserva prefijo y últimos 4) para mostrar claves.

**RF-17 · Cifrado de proveedores.** La clave maestra es un archivo local
`data/master.key` de 32 bytes en hex; las claves de proveedor se cifran con
AES-256-GCM y nonce aleatorio de 12 bytes, con formato versionado
`enc:v1:<hex(nonce || texto_cifrado+etiqueta)>`.

---

## 6. Requisitos no funcionales

| ID | Categoría (ISO 25010) | Requisito y umbral | Verificación |
|---|---|---|---|
| RNF-01 | Rendimiento | Sobrecarga del motor de políticas **< 5 ms p95** para payloads ≤16 KB en hardware de referencia; sobrecarga total del proxy **< 15 ms p95** en ruta `allow` sin contar la latencia del proveedor. **Objetivo de diseño**, pendiente de benchmark. | Benchmark con upstream mock y `oha`/`hey` (cap. 04). |
| RNF-02 | Capacidad | ≥ 300 peticiones/s por instancia con upstream local simulado y payload típico, sin errores, en máquina de 4 vCPU/8 GB (objetivo). | Prueba de carga. |
| RNF-03 | Disponibilidad | Arranque en < 2 s en equipo de desarrollo; el proxy sigue operativo si el dashboard está ausente (`dashboard_dir` opcional). | Prueba de arranque con y sin `dist`. |
| RNF-04 | Tolerancia a fallos | Los errores de dependencias se convierten en respuestas JSON del contrato (`AppError`); la indisponibilidad del proveedor devuelve `502/503` legible. La política de fallo de BD en ruta caliente es *fail-open* con registro de error en v0.1; el modo *fail-closed* queda como opción futura. | Pruebas de integración. |
| RNF-05 | Privacidad | Local-first: sin telemetría ni llamadas salientes distintas de los proveedores configurados; datos en `data_dir` y SQLite local. | Revisión de código y tráfico en reposo. |
| RNF-06 | Seguridad de secretos | Claves virtuales solo como SHA-256; claves de proveedor AES-256-GCM; `master.key` con permiso 0600 en Unix; nunca mostrar secretos completos (marca §6). | Tests `crypto`/revisión. |
| RNF-07 | Portabilidad | Windows 10/11, Linux x86_64 y macOS (Intel/ARM); binario único con SQLite estático; funciona en rutas con espacios y paréntesis (el propio repositorio se desarrolla en una). | Builds y pruebas en los tres SO (Fase 4 para CI matricial). |
| RNF-08 | Accesibilidad | Dashboard conforme a WCAG 2.1 AA: contraste ≥4.5:1, estados con icono+texto (no solo color), navegación por teclado, foco visible, etiquetas en formularios. | Checklist + navegación por teclado; auditoría con herramienta (trabajo futuro). |
| RNF-09 | Internacionalización | Español como idioma principal; cadenas centralizadas para facilitar inglés; formatos `es-ES` (números, fechas, moneda) ya en `utils.ts`. | Revisión de cadenas. |
| RNF-10 | Mantenibilidad | Módulos con responsabilidad única (`config`, `crypto`, `db`, `policy`, `proxy`, `httpapi`, `state`, `observability`, `error`); tipos TS espejo del contrato; `cargo fmt`/`clippy` sin avisos mayores. | Revisión de código, CI futura. |
| RNF-11 | Observabilidad | Logs estructurados por `tracing` con nivel configurable (`trace…error`); ID de petición correlacionado; errores 5xx con `tracing::error!`. | Inspección de logs. |
| RNF-12 | Compatibilidad | Clientes OpenAI oficiales y compatibles; navegadores Chromium/Firefox/Safari modernos; Node 18+ para desarrollo del dashboard. | Pruebas manuales/automatizadas. |
| RNF-13 | Integridad de datos | Fechas RFC3339 UTC; booleanos reales en JSON; SQLite con índices de consulta; migraciones versionadas. | Revisión de esquema y API. |
| RNF-14 | Licencia y cumplimiento | Núcleo AGPL-3.0-only; doble licencia comercial; dependencias compatibles; aviso de licencia en distribución. | Revisión legal y `cargo deny` (futuro). |
| RNF-15 | Recuperación | Copia de seguridad por copia del archivo SQLite y `master.key`; documentar que sin `master.key` las claves de proveedor no se descifran. | Procedimiento de backup. |

---

## 7. Priorización MoSCoW

| Prioridad | Requisitos |
|---|---|
| **Must have (v0.1)** | RF-01, RF-02, RF-03, RF-04, RF-05, RF-06, RF-07, RF-08, RF-09, RF-10, RF-11, RF-12, RF-13, RF-14, RF-17, RF-20, RF-22, RF-24; RNF-01..07, RNF-10, RNF-13. |
| **Should have (v0.1/v0.2)** | RF-15, RF-16, RF-18 (evaluación de `tool_calls`), RF-19, RF-21 (CLI `check`/arranque), RF-23, RF-26 (Docker); RNF-08, RNF-09, RNF-11, RNF-12. |
| **Could have (Fase 3)** | RF-25 (Tauri), proxy MCP completo con transportes, exportación de informes, modo de alta disponibilidad ligera. |
| **Won't have (esta versión)** | RBAC multiusuario, SSO/OIDC, PostgreSQL, TLS propio, ML local de inyección, caché/fallback avanzado, facturación automática, firma de imágenes. |

---

## 8. Matriz de trazabilidad (requisito → módulo → datos/API → prueba)

| RF | Módulo(s) de código | Persistencia / endpoint | Prueba principal (cap. 04) |
|---|---|---|---|
| RF-01/03 | `proxy` (diseño), `httpapi` | `/v1/chat/completions`, `/v1/embeddings`, `/v1/models` | TC-28, TC-30, TC-35; integración con mock |
| RF-02 | `proxy::routing` (diseño), `config.routing` | `model_map`, `default_provider` | TC-28, TC-29 |
| RF-04/05 | `httpapi`, `db`, `crypto`/hash | `api_keys`; `/api/v1/keys` | TC-23, TC-24, TC-25 |
| RF-06 | `policy::secrets` | `findings`, `requests.findings_json` | TC-01..TC-06; tests unitarios del módulo |
| RF-07 | `policy::pii` | `findings` | TC-07..TC-15; tests `detects_valid_card`, `rejects_bad_luhn`, `detects_dni`, `detects_iban_es` |
| RF-08 | `policy::injection` | `findings` | TC-16..TC-20; tests `detects_english/spanish_injection`, `benign_text_low_score` |
| RF-09 | `config.validate`, `httpapi` | `policy.custom_rules` (BD `settings`/config) | TC-21, TC-22 |
| RF-10 | `policy` (pipeline), `error.rs` | `requests.decision/blocked/reason` | TC-20, TC-21, TC-31..33 |
| RF-11 | `policy::budget` (diseño), `db` | `api_keys.budget_monthly_usd`, `alerts` | TC-27 |
| RF-12 | `policy::ratelimit` | `api_keys.rate_limit_per_min` | TC-26; test de ventana |
| RF-13/14 | `db`, `proxy`, `httpapi` | `requests`, `findings`; `/requests`, `/findings` | TC-36; consultas API |
| RF-15 | `httpapi`, `db` | `alerts` | TC-27; endpoint alerts |
| RF-16 | `httpapi`, `db` | `audit_events` | Prueba de acción administrativa |
| RF-17 | `crypto`, `db`, `httpapi` | `providers.api_key_enc/api_key_hint` | Test roundtrip crypto; `/providers/test` |
| RF-18/19 | `policy::mcp`, `httpapi` | `mcp_servers`, `approvals` | TC-31..TC-33; tests `glob_prefix`, `first_match_wins` |
| RF-20 | `apps/dashboard` (React) | Todos los `/api/v1` | Pruebas de componentes/E2E (Fase 2/3) |
| RF-22 | `config.rs` | YAML + env | Tests de carga/validación (a añadir) |
| RF-24 | `httpapi`, `error.rs` | `/api/v1/*` | Pruebas de API con curl |

---

## 9. Casos de uso principales

### 9.1 Vista general de actores y casos de uso

```mermaid
flowchart LR
    U1["Aplicación / agente"] --- UC1["UC-01 Enviar chat gobernado"]
    U2["Administrador (Marta)"] --- UC2["UC-02 Gestionar claves"]
    U2 --- UC3["UC-03 Configurar políticas"]
    U2 --- UC4["UC-04 Revisar aprobación MCP"]
    U3["Auditor (Carlos)"] --- UC5["UC-05 Investigar incidente"]
    U4["Usuario local (Laura)"] --- UC6["UC-06 Instalar y primer arranque"]
    UC1 -.incluye.-> UC7["Aplicar política y enrutar"]
    UC1 -.incluye.-> UC8["Registrar y alertar"]
    UC4 -.extiende.-> UC1
```

### 9.2 UC-01 · Enviar una petición de chat gobernada

- **Actores:** aplicación cliente (principal); motor de políticas, proveedor (secundarios).
- **Precondiciones:** AIProxy arrancado; existe un proveedor habilitado; `require_virtual_key` según configuración.
- **Flujo principal:**
  1. La app envía `POST /v1/chat/completions` con su clave virtual.
  2. AIProxy autentica la clave y comprueba modelo permitido, RPM y presupuesto.
  3. El motor inspecciona el cuerpo (secretos, PII, inyección, reglas).
  4. Si la decisión es `redact`, se reescribe el JSON; si es `block`, se devuelve el error de política.
  5. Se selecciona proveedor por prefijo/`model_map`/defecto y se reenvía.
  6. Se retransmite la respuesta (SSE si aplica), se captura uso y se inspecciona la respuesta si `scan_responses`.
  7. Se persisten resumen, hallazgos y posibles alertas; se añaden cabeceras `x-aiproxy-*`.
- **Flujos alternativos:** clave inválida (401); límite (429); presupuesto (429); proveedor ausente (503); proveedor con error (502); tool call en revisión (403 `approval_required`).
- **Postcondición:** la petición queda registrada con su decisión y sus hallazgos.

### 9.3 UC-02 · Crear y distribuir una clave virtual

1. Marta inicia sesión con el token admin.
2. Abre **Claves → Nueva**, indica nombre, app, presupuesto, RPM y modelos.
3. El sistema genera el secreto con CSPRNG, guarda solo `key_hash` y `key_prefix`, y muestra el secreto una vez.
4. Marta lo copia a la aplicación; el dashboard nunca más lo muestra completo.
5. Si el equipo se pierde, revoca la clave; la app pasa a 401 y genera evento de auditoría.

### 9.4 UC-03 · Ajustar la política antes de aplicarla

1. Marta abre **Políticas**. El dashboard carga `GET /api/v1/policies`.
2. Cambia el modo a `audit`, ajusta el umbral de inyección y añade una regla.
3. Al guardar, `PUT /policies` valida acciones, rango del umbral, RPM>0 y compila cada regex.
4. Si hay error, recibe `400` con la lista de problemas y el formulario los muestra.
5. En modo auditoría observa una semana los hallazgos; luego cambia a `enforce`.

### 9.5 UC-04 · Aprobar una llamada de herramienta

1. Un agente recibe una respuesta del modelo con `tool_calls`; el evaluador MCP marca `filesystem.write_file` como `review`.
2. La petición se resuelve con `403 approval_required` y se crea una `approval` pendiente con los argumentos.
3. Marta abre **Aprobaciones**, revisa servidor, herramienta y argumentos enmascarados.
4. Pulsa **Aprobar** o **Denegar**; se registra `decided_at` y `decided_by`.
5. El agente reintenta; la decisión queda trazada (la retención/reanudación automática de la llamada es trabajo futuro del proxy MCP completo).

### 9.6 UC-05 · Investigar un incidente de fuga

1. Carlos filtra en **Tráfico** por `blocked=true` y rango temporal.
2. Abre una petición: ve modelo, proveedor, tokens, latencia, extractos y hallazgos con ubicación.
3. Cruza con **Hallazgos** por detector/severidad y con **Auditoría** para saber quién cambió la política.
4. Resuelve la alerta asociada y, si procede, revoca la clave implicada.
5. Como la base es local, puede conservar una copia del SQLite como evidencia (con su `master.key` solo si necesita descifrar proveedores).

### 9.7 UC-06 · Instalación y primer arranque (usuario local)

1. Laura descarga el binario (o clona y compila con Rust 1.85+).
2. Copia `config/aiproxy.example.yaml` a `aiproxy.yaml` y define `OPENAI_API_KEY` en `.env`.
3. Ejecuta `aiproxy`; se crean `data/`, `master.key` y la base SQLite con las migraciones.
4. Abre `http://127.0.0.1:8080`, pega el token generado (o el configurado) y entra.
5. En modo demo puede explorar el panel sin backend; en modo real, crea su primera clave y apunta su SDK al proxy.

---

## 10. Criterios de aceptación globales de la versión

La versión 0.1 se considerará aceptada cuando:

1. el flujo UC-01 funcione con un proveedor real y con Ollama, incluidos streaming y errores de política;
2. la suite unitaria de `policy` y `crypto` pase, incluidos los casos Luhn/IBAN/DNI e inyección ES/EN ya codificados;
3. los más de 30 casos del capítulo 04 se ejecuten manual o automáticamente con el resultado esperado;
4. el dashboard cubra las pantallas del contrato y el modo demo;
5. no se almacene ningún secreto de proveedor en texto claro ni ninguna clave virtual recuperable;
6. la documentación de instalación y configuración permita el primer arranque sin ayuda del autor.

---

## 11. Referencias

1. ISO/IEC/IEEE 29148:2018 — *Systems and software engineering — Life cycle processes — Requirements engineering*.
2. ISO/IEC 25010:2023 — *Systems and software quality models*.
3. Agile Business Consortium / DSDM — MoSCoW prioritisation: <https://www.agilebusiness.org/> **[verificar URL exacta]**.
4. OpenAI — *API Reference: Chat Completions* y *Streaming*: <https://platform.openai.com/docs/api-reference/chat>.
5. Model Context Protocol — *Specification*: <https://modelcontextprotocol.io/specification/>.
6. Documento interno `docs/api-contract.md` (contrato v1), `migrations/0001_init.sql`, `config/aiproxy.example.yaml`.
