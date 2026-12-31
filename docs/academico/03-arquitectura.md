# 03 · Arquitectura y diseño técnico

> Capítulo de diseño de AIProxy v0.1. Describe la arquitectura del sistema, el
> modelo de datos, el motor de políticas, la seguridad, el enrutado y las
> decisiones de arquitectura (ADR). Se apoya en el código existente a
> 31-dic-2026; cuando un módulo está declarado pero aún no implementado, se
> etiqueta como **[en construcción]** o **[trabajo futuro]**.

---

## 1. Objetivos y restricciones arquitectónicas

### 1.1 Objetivos de calidad prioritarios

En orden: **privacidad/local-first**, **seguridad de secretos**, **simplicidad de
despliegue** (un binario + un archivo SQLite), **rendimiento** (la inspección no
debe dominar la latencia del proveedor), **mantenibilidad** y **experiencia de
usuario**. La escalabilidad horizontal y el multiusuario se posponen a la Fase 4.

### 1.2 Restricciones reales del proyecto

- Rust **1.85+**, edición 2021; una sola crate (`aiproxy`) con módulos de dominio declarados en `src/lib.rs`.
- Dependencias cerradas en `Cargo.toml`: Axum 0.8, Tokio 1, Tower/Tower-HTTP, Reqwest 0.12 con `rustls-tls` y `stream`, Rusqlite 0.44 con `bundled`, Serde, `regex` 1 (sin *lookaround*), `aes-gcm` 0.11, `sha2` 0.11, `rand` 0.8, `clap` 4, `tracing`, `chrono`, `uuid`, `dotenvy`, `thiserror` y `anyhow`.
- Persistencia SQLite local con migración única `migrations/0001_init.sql`.
- Frontend React 18 + TypeScript + Vite 5 + Tailwind 3.4, sin kit de componentes completo (primitivas propias en `components/ui`), con `react-router-dom` 6, `lucide-react`, `clsx` y `tailwind-merge`.
- El producto debe funcionar en Windows, Linux y macOS y en rutas con espacios y paréntesis.

### 1.3 Estado de los módulos el 31-dic-2026

| Módulo / pieza | Estado | Evidencia |
|---|---|---|
| `config` | Implementado | `src/config.rs`: estructuras, `validate()`, carga YAML + env. |
| `crypto` | Implementado con test | `src/crypto.rs`: AES-256-GCM, `enc:v1:`, `master.key`. |
| `error` | Implementado | `src/error.rs`: `AppError` y cuerpo de error compatible con OpenAI. |
| `observability` | Implementado | `src/observability.rs`: `tracing` con `EnvFilter`. |
| `state` | Implementado | `src/state.rs`: `AppState` (DB, política `RwLock`, cliente HTTP, limitador). |
| `policy::secrets` | Implementado con tests | 12 reglas y redacción por grupo de captura. |
| `policy::pii` | Implementado con tests | Email, teléfono, tarjeta, IBAN, DNI/NIE, IP y validadores. |
| `policy::injection` | Implementado con tests | 19 patrones ES/EN y puntuación. |
| `policy::custom` | Implementado | Reglas de usuario por fase y alcance. |
| `policy::mcp` | Implementado con tests | Glob, primera coincidencia, evaluación de `tool_calls`. |
| `policy::ratelimit` | Implementado | Ventana fija en memoria. |
| `policy` (orquestador) | Implementado | `evaluate_request` / `evaluate_response`, decisión agregada. |
| `db` núcleo | Implementado | `Database::open`, PRAGMAs, migración, hash, generación de claves. |
| `db::{keys,providers,records,governance}` | Implementados/integración | Repositorios de claves, proveedores, registros y gobierno (alertas/auditoría/aprobaciones); el crate completo aún depende de cerrar `proxy`/`httpapi`. |
| `proxy` | **[en construcción]** | Declarado en `lib.rs`; endpoint `/v1` según contrato. |
| `httpapi` | **[en construcción]** | Declarado en `lib.rs`; endpoints `/api/v1` según contrato. |
| CLI (`main.rs`) | Stub | Hoy imprime versión; `clap` ya está en dependencias. |
| Dashboard: tipos, cliente HTTP, mock, contexto, hooks, UI base, gráficos | Implementado | `apps/dashboard/src/lib`, `components`. |
| Dashboard: páginas y `main.tsx`/`App.tsx` | **[en construcción]** | No presentes en el corte; el contrato fija las vistas. |

> Nota metodológica: al desarrollarse el repositorio en paralelo a esta memoria,
> el lector encontrará módulos nuevos con posterioridad al corte. Los
> comportamientos aquí descritos para `policy`, `crypto`, `config` y `db` núcleo
> están extraídos literalmente del código; los de `proxy`/`httpapi` se presentan
> como el **diseño comprometido por el contrato y las estructuras existentes**.

---

## 2. Vistas arquitectónicas

### 2.1 Vista de contexto (C4 Nivel 1)

```mermaid
flowchart TB
    User["Persona administradora / auditora<br/>(navegador web)"]
    Dev["Aplicación o agente<br/>(SDK OpenAI, CLI de codificación)"]
    Mcp["Servidores MCP / herramientas"]

    subgraph AIPX["AIProxy (proceso local o de red)"]
        Core["Núcleo Rust: proxy + API + políticas + SQLite"]
        Dash["Dashboard estático React"]
    end

    OpenAI["OpenAI / API compatible"]
    Anthropic["Anthropic (nativo, trabajo futuro)"]
    Ollama["Ollama / modelo local"]

    User -->|"HTTPS/HTTP local: dashboard y /api/v1"| Dash
    Dash --> Core
    Dev -->|"Bearer clave virtual: /v1/*"| Core
    Core -->|"HTTPS + clave de proveedor cifrada"| OpenAI
    Core -->|"HTTP local"| Ollama
    Core -.->|"traducción nativa futura"| Anthropic
    Core -.->|"gobierno de tool calls (hoy en respuestas)"| Mcp
```

### 2.2 Vista de contenedores (C4 Nivel 2)

```mermaid
flowchart TB
    Browser["Navegador<br/>React 18 + Vite build estático"]
    subgraph Host["Host local / servidor"]
        direction TB
        Axum["Servidor Axum 0.8<br/>/v1 proxy · /api/v1 gestión · estáticos"]
        subgraph Rust["Crate aiproxy (Rust)"]
            ProxyM["proxy: enrutado, SSE, usage"]
            ApiM["httpapi: gestión y errores"]
            PolicyM["policy: secrets · pii · injection · custom · mcp · ratelimit"]
            DbM["db: repositorios + migración"]
            CryptoM["crypto: AES-256-GCM"]
            CfgM["config: YAML + env"]
        end
        Sqlite[("SQLite<br/>data/aiproxy.db (WAL)")]
        Master[("data/master.key<br/>32 bytes hex (0600)")]
        Dist["apps/dashboard/dist"]
    end
    Up["Proveedores externos / Ollama"]

    Browser --> Axum
    Axum --> ProxyM
    Axum --> ApiM
    ApiM --> PolicyM
    ProxyM --> PolicyM
    PolicyM --> DbM
    ApiM --> DbM
    DbM --> Sqlite
    DbM --> CryptoM
    CryptoM --> Master
    Axum --> Dist
    ProxyM --> Up
    CfgM -.carga.-> Axum
```

**Despliegue:** en escritorio, un único proceso sirve API, proxy y archivos
estáticos del dashboard desde `dashboard_dir` (si no existe, la API sigue
funcionando, según `config.rs`). En servidor, se recomienda un reverse proxy
(Caddy/Nginx/Traefik) que aporte TLS y, opcionalmente, autenticación de red;
AIProxy escucha por defecto en `127.0.0.1:8080`.

### 2.3 Vista de componentes del crate

```mermaid
flowchart LR
    main["main.rs (binario, CLI futuro)"] --> lib["lib.rs"]
    lib --> config
    lib --> crypto
    lib --> db
    lib --> error
    lib --> httpapi
    lib --> observability
    lib --> policy
    lib --> proxy
    lib --> state

    httpapi --> state
    httpapi --> db
    httpapi --> policy
    httpapi --> error
    proxy --> state
    proxy --> policy
    proxy --> db
    proxy --> crypto
    state --> db
    state --> policy
    db --> crypto
    db --> mig["migrations/0001_init.sql (include_str!)"]
    policy --> config
```

| Módulo | Responsabilidad | Tipos/claves reales |
|---|---|---|
| `config` | Cargar YAML, `.env` y `AIPROXY_*`; valores por defecto; validar política. | `Config`, `ServerConfig`, `AuthConfig`, `ProviderSeed`, `RoutingConfig`, `PolicyConfig`, `CustomRule`, `ToolRule`. |
| `crypto` | Cifrado autenticado de claves de proveedor y pista enmascarada. | `Crypto::load_or_create/encrypt/decrypt`, `key_hint`. |
| `db` | Conexión, PRAGMAs, migración y repositorios. | `Database`, `hash_secret`, `generate_virtual_key`, `new_id`, `now`. |
| `policy` | Detección, transformación y decisión. | `Detection`, `PolicyReport`, `evaluate_request`, `evaluate_response`. |
| `policy::secrets` | Patrones de credenciales y redacción por grupo. | `SecretRule`, `rules()`, `scan`, `mask_secret`. |
| `policy::pii` | PII con validadores y máscaras. | `scan`, `luhn_ok`, `iban_ok`, `dni_ok`. |
| `policy::injection` | Patrones ponderados ES/EN y puntuación. | `InjectionPattern`, `scan`, `InjectionResult`. |
| `policy::custom` | Reglas regex de usuario por fase. | `Phase`, `scan`. |
| `policy::mcp` | Glob de herramientas y evaluación de `tool_calls`. | `glob_match`, `action_for`, `evaluate_tool_calls`. |
| `policy::ratelimit` | Ventana fija en memoria. | `RateLimiter::check(key, rpm)`. |
| `state` | Estado compartido Axum. | `AppState { db, policy: RwLock, http, limiter, started_at, version }`. |
| `error` | Tipo de error y respuesta HTTP. | `AppError`, `IntoResponse`, `policy_block`. |
| `observability` | Inicialización de trazas. | `init(level)`. |
| `proxy` **[en construcción]** | Endpoints `/v1`, enrutado, SSE, uso. | Diseño en §6. |
| `httpapi` **[en construcción]** | Endpoints `/api/v1`. | Contrato `api-contract.md`. |

### 2.4 Vista de componentes del frontend

```mermaid
flowchart TB
    subgraph React["apps/dashboard (React 18 + TS)"]
        direction TB
        Pages["Páginas/vistas (en construcción):<br/>Login · Overview · Requests · Findings ·<br/>Keys · Providers · Policies · Alerts ·<br/>Audit · MCP · Approvals · Settings"]
        Layout["components/layout/AppLayout + Brand"]
        UI["components/ui: button, card, input, select,<br/>switch, slider, tabs, dialog, toast, tooltip…"]
        Charts["components/charts: Area/Bar/Donut + chart-utils"]
        Ctx["lib/client.tsx: ApiProvider/useApi<br/>(estado loading/authed/demo/anon)"]
        Hooks["lib/hooks: useAsync, usePolling,<br/>useDisclosure, useTheme, useMediaQuery"]
        Http["lib/api.ts: HttpApi (ApiClient)"]
        Mock["lib/mock.ts: MockApi (modo demo)"]
        Types["lib/types.ts: espejo del contrato"]
        Utils["lib/utils.ts: formato ES, máscaras, CSV/args/env"]
    end
    Pages --> Layout
    Pages --> UI
    Pages --> Charts
    Pages --> Ctx
    Pages --> Hooks
    Ctx --> Http
    Ctx --> Mock
    Http --> Types
    Mock --> Types
    Pages --> Utils
```

La inversión de dependencias es deliberada: las vistas dependen de la interfaz
`ApiClient` (definida en `types.ts`), con dos implementaciones intercambiables,
`HttpApi` y `MockApi`. El contexto elige una u otra según `VITE_USE_MOCK`,
`sessionStorage["aiproxy.demo"]` y el token en `localStorage["aiproxy.token"]`.
El tema (`aiproxy.theme`, por defecto `dark`) se aplica con el atributo
`data-theme`, coherente con los tokens de `tailwind.config.js` y `brand.md`.

---

## 3. Flujo de una petición `chat/completions`

### 3.1 Diagrama de secuencia

```mermaid
sequenceDiagram
    autonumber
    participant C as App/agente
    participant X as Axum (/v1)
    participant A as Auth + RateLimit + Budget
    participant P as Policy engine
    participant R as Router
    participant U as Proveedor
    participant D as SQLite
    participant Al as Alertas

    C->>X: POST /v1/chat/completions (Bearer clave virtual)
    X->>A: resolver clave (hash SHA-256) y estado
    A->>D: api_keys / presupuesto del mes
    D-->>A: clave, RPM, budget, modelos
    alt clave inválida/revocado
        A-->>C: 401 unauthorized
    else límite o presupuesto excedido
        A-->>C: 429 rate_limited / budget_exceeded
    else permitido
        X->>P: evaluate_request(policy, &mut JSON)
        P->>P: secretos → PII → inyección → custom
        P-->>X: PolicyReport { detections, decision }
        alt decision = block
            X->>D: guardar request bloqueada + findings
            X->>Al: posible alerta
            X-->>C: 403 policy_blocked + findings + x-aiproxy-request-id
        else decision = review (herramienta)
            X->>D: crear approval pending
            X-->>C: 403 approval_required
        else allow / redact
            X->>R: seleccionar proveedor (prefijo/model_map/default)
            R->>U: reenviar JSON (stream_options.include_usage si SSE)
            alt stream
                U-->>X: chunks SSE
                X->>P: inspección de respuesta (mejor esfuerzo/ventana)
                X-->>C: chunks SSE + cabeceras x-aiproxy-*
            else no stream
                U-->>X: respuesta JSON
                X->>P: evaluate_response (contenido + tool_calls MCP)
                P-->>X: hallazgos/decisión
            end
            X->>D: request (tokens, coste, latencia, extractos) + findings
            X->>Al: alertas de umbral de gasto/bloqueo
            X-->>C: respuesta (posiblemente redactada) + cabeceras
        end
    end
```

### 3.2 Etapas y responsabilidades

1. **Recepción y correlación:** Axum recibe la petición; se genera un ID de
   request (`new_id("req")`) que viaja en `x-aiproxy-request-id` y correlaciona
   logs, `requests`, `findings` y alertas.
2. **Autenticación:** se calcula SHA-256 del Bearer presentado y se compara con
   `api_keys.key_hash`; el token admin también acepta como clave maestra. Si
   `require_virtual_key=false`, se permite el tráfico local sin clave.
3. **Autorización de modelo y cuota:** `allowed_models` (JSON en texto),
   `rate_limit_per_min` o `rate_limit.default_rpm` y presupuesto mensual.
4. **Política de petición:** `evaluate_request` muta el JSON (redacción) y
   devuelve detecciones y decisión.
5. **Corte o aprobación:** `block` → error estándar; `review` de herramienta →
   aprobación y `approval_required`.
6. **Enrutado y reenvío:** cliente Reqwest con TLS rustls; se conservan cabeceras
   y cuerpo; se inyecta la clave del proveedor descifrada.
7. **Respuesta:** reenvío directo o SSE; en no streaming se ejecuta
   `evaluate_response` (contenido y `tool_calls`).
8. **Uso y coste:** se leen `usage.prompt_tokens`, `completion_tokens` y
   `total_tokens`; en streaming se solicita `stream_options.include_usage`. El
   `cost_usd` se calcula con una tabla de precios interna **[trabajo futuro:
   tabla/configuración de precios]**; si no se conoce, se persiste `NULL` y el
   dashboard muestra «—» (según `formatUsd`).
9. **Persistencia:** resumen en `requests`, hallazgos en `findings` y
   `requests.findings_json` (foto de los hallazgos), y alertas si aplica.
10. **Respuesta al cliente:** se añaden `x-aiproxy-decision` y
    `x-aiproxy-provider`; los errores usan la forma
    `{error:{message,type,code,findings?}, aiproxy?}` de `error.rs` y el contrato.

---

## 4. Modelo de datos

La migración `0001_init.sql` crea **10 tablas**. Todas las fechas son texto
RFC3339 en UTC; los booleanos son enteros 0/1; los arrays/objetos JSON se guardan
como texto. **Importante:** la migración no declara claves foráneas físicas; las
relaciones son **lógicas** por columnas (`key_id`, `request_id`, `server`). La
conexión activa `PRAGMA foreign_keys=ON` y `journal_mode=WAL` en `db/mod.rs`,
pero sin restricciones `FOREIGN KEY` en el esquema inicial no hay borrado en
cascada automático.

### 4.1 Diagrama entidad-relación

```mermaid
erDiagram
    API_KEYS ||--o{ REQUESTS : "key_id (lógico)"
    REQUESTS ||--o{ FINDINGS : "request_id (lógico)"
    REQUESTS ||--o{ ALERTS : "request_id (lógico)"
    API_KEYS ||--o{ ALERTS : "key_id (lógico)"
    REQUESTS ||--o{ APPROVALS : "request_id (lógico)"
    API_KEYS ||--o{ APPROVALS : "key_id (lógico)"
    MCP_SERVERS ||--o{ APPROVALS : "server (nombre, lógico)"

    API_KEYS {
        TEXT id PK
        TEXT name
        TEXT app
        TEXT key_prefix
        TEXT key_hash UK
        TEXT role
        REAL budget_monthly_usd
        INTEGER rate_limit_per_min
        TEXT allowed_models
        INTEGER enabled
        TEXT expires_at
        TEXT created_at
        TEXT last_used_at
        TEXT revoked_at
    }
    PROVIDERS {
        TEXT id PK
        TEXT name UK
        TEXT kind
        TEXT base_url
        TEXT api_key_enc
        TEXT api_key_hint
        TEXT models
        INTEGER enabled
        TEXT created_at
        TEXT updated_at
    }
    REQUESTS {
        TEXT id PK
        TEXT ts
        TEXT key_id
        TEXT key_name
        TEXT app
        TEXT provider
        TEXT model
        INTEGER stream
        TEXT method
        TEXT path
        INTEGER status_code
        INTEGER latency_ms
        INTEGER prompt_tokens
        INTEGER completion_tokens
        INTEGER total_tokens
        REAL cost_usd
        TEXT decision
        INTEGER blocked
        TEXT reason
        TEXT client_ip
        TEXT request_excerpt
        TEXT response_excerpt
        TEXT findings_json
    }
    FINDINGS {
        TEXT id PK
        TEXT ts
        TEXT request_id
        TEXT detector
        TEXT category
        TEXT rule_id
        TEXT severity
        TEXT action
        TEXT message
        TEXT location
        TEXT matched
        REAL score
    }
    ALERTS {
        TEXT id PK
        TEXT ts
        TEXT severity
        TEXT kind
        TEXT title
        TEXT message
        TEXT request_id
        TEXT key_id
        TEXT status
        TEXT resolved_at
    }
    AUDIT_EVENTS {
        TEXT id PK
        TEXT ts
        TEXT actor
        TEXT action
        TEXT target
        TEXT detail
        TEXT ip
    }
    MCP_SERVERS {
        TEXT id PK
        TEXT name UK
        TEXT transport
        TEXT command
        TEXT args
        TEXT url
        TEXT env
        INTEGER enabled
        TEXT default_action
        TEXT created_at
        TEXT updated_at
    }
    APPROVALS {
        TEXT id PK
        TEXT ts
        TEXT request_id
        TEXT key_id
        TEXT server
        TEXT tool
        TEXT arguments
        TEXT reason
        TEXT status
        TEXT decided_at
        TEXT decided_by
    }
    SCHEMA_META {
        TEXT key PK
        TEXT value
    }
    SETTINGS {
        TEXT key PK
        TEXT value
        TEXT updated_at
    }
```

### 4.2 Índices reales

`requests`: `ts`, `key_id`, `model`, `blocked`. `findings`: `ts`, `request_id`,
`detector`, `severity`. `alerts`: `status`, `ts`. `audit_events`: `ts`.
`approvals`: `status`. Estos índices cubren los filtros del contrato
(`?blocked=&model=&key_id=&q=`, `?detector=&severity=`, `?status=`). La búsqueda
`q` de texto libre sobre extractos **[en construcción]** probablemente use
`LIKE`; si el volumen crece, se evaluará FTS5 (trabajo futuro).

---

## 5. Diseño del motor de políticas

### 5.1 Estructuras y contrato interno

El motor es determinista y **no hace llamadas de red**. La unidad de salida es
`Detection` (con los mismos campos que el tipo `Finding` del contrato, salvo
`id/ts/request_id`, que añade la capa de persistencia). El orquestador devuelve
`PolicyReport { detections, decision }` con `blocked()` y `needs_approval()`.

La decisión agregada (`decide`) aplica la precedencia:

```text
block  >  review  >  redact  >  allow
```

Es decir, cualquier `block` gana; si no hay bloqueo pero sí revisión, la decisión
es `review`; si solo hay redacciones, `redact`; en otro caso `allow`.

### 5.2 Orden de evaluación sobre cada segmento de texto

Para cada cadena inspeccionada, `process_text` ejecuta en este orden:

1. **Secretos** (`policy.secrets`), con la acción configurada.
2. **PII** (`policy.pii`), con las entidades activas.
3. **Inyección** (solo en fase `Request`), comparando la puntuación con el umbral.
4. **Reglas personalizadas** (`policy.custom_rules`) que apliquen a la fase.

El orden importa: los secretos y PII se redactan primero, de modo que el texto
que evalúan los detectores posteriores ya no contiene el dato sensible, y los
hallazgos conservan la ubicación JSON exacta.

### 5.3 Modo auditoría frente a enforce

La implementación real de `effective_action` y los parámetros de mutación define
con precisión el modo auditoría:

- en `audit`, las acciones duras `block` y `redact` se degradan a `warn` en los **hallazgos**;
- la mutación se desactiva (`mutate_action = "allow"` en secretos/PII y `mutate=false` en reglas custom), por lo que el cuerpo reenviado es idéntico al original;
- la decisión agregada no contiene `block`/`redact` efectivos, así que el tráfico continúa;
- los hallazgos quedan registrados con la acción `warn`, permitiendo medir el impacto antes de pasar a `enforce`.

En `enforce`, `redact` sustituye el texto y `block` corta la petición.

> Matiz de implementación en el corte: la degradación a `warn` se aplica dentro
> de `process_text` (secretos, PII, inyección y reglas custom). Las detecciones
> MCP que `evaluate_response` añade directamente desde
> `mcp::evaluate_tool_calls` conservan su acción calculada (`block`/`review`)
> también en modo auditoría; el orquestador podría, por tanto, devolver
> `review`/`block` por herramientas aunque el resto de detectores esté en
> observación. Conviene normalizar este comportamiento en el cierre de Fase 3
> para que `audit` sea uniforme en todos los detectores.

### 5.4 Ubicaciones JSON inspeccionadas

`evaluate_request` recorre el cuerpo OpenAI de forma recursiva y etiqueta cada
segmento con una ruta tipo JSON Pointer:

- `messages[i].content` cuando el contenido es cadena;
- `messages[i].content[j].text` cuando es un array de partes (multimodal);
- `messages[i].tool_calls[j].function.arguments` (argumentos de herramienta en el historial);
- `tools[i].function.description` y, recursivamente, las `description` dentro de `tools[i].function.parameters` (vector de inyección indirecta mediante descripciones de herramientas).

`evaluate_response` inspecciona, si `scan_responses` está activo:

- `choices[i].message.content` (cadena o partes de texto);
- `choices[i].text` (formato de completions clásico);
- `choices[i].message.tool_calls` para el gobierno MCP.

### 5.5 Detector de secretos

Las reglas se compilan una sola vez con `OnceLock`. Cada `SecretRule` tiene
`id`, `label`, `severity`, `regex` y un `value_group` opcional. Cuando el grupo
existe, la redacción sustituye **solo al secreto capturado** y conserva el
prefijo (por ejemplo, `bearer ` o `api_key=`). Los patrones reales son:

```text
openai_key        critical  sk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}
anthropic_key     critical  sk-ant-[A-Za-z0-9_-]{20,}
google_api_key    high      AIza[0-9A-Za-z_-]{35}
github_token      high      (?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36}
github_pat        high      github_pat_[A-Za-z0-9_]{22,}
aws_access_key    critical  AKIA[0-9A-Z]{16}
slack_token       high      xox[baprs]-[0-9A-Za-z-]{10,}
stripe_key        critical  sk_live_[0-9A-Za-z]{24,}
private_key       critical  -----BEGIN (?:RSA |EC |OPENSSH |DSA |ENCRYPTED )?PRIVATE KEY-----
jwt               medium    eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}
bearer_token      high      (?i)bearer\s+([A-Za-z0-9._\-]{20,})          (grupo 1)
generic_assignment medium   (?i)(?:api[_-]?key|secret|token|password|passwd|pwd)\s*[:=]\s*["']?([A-Za-z0-9/+=_.\-]{16,})  (grupo 1)
```

- **Redacción:** marcador `[REDACTED:<ID_EN_MAYÚSCULAS>]`; para reglas custom, `[REDACTED:RULE:<ID>]`.
- **Máscara de hallazgo (`secrets::mask_secret`):** conserva los 3 primeros y los 2 últimos caracteres (`abc••••yz`); si mide ≤6, `••••`.
- El frontend tiene su propia `maskSecret` (7 primeros + 10 viñetas + 4 últimos) para mostrar claves en la UI; ambas respetan la regla de marca de no mostrar secretos completos.

### 5.6 Detector de PII y validadores

Los patrones base (también compilados con `OnceLock`) son:

```text
email        [A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}
phone_intl   \+\d{1,3}[\s.-]?\d{2,4}[\s.-]?\d{3,4}[\s.-]?\d{3,4}
phone_es     \b[679]\d{2}[\s.-]?\d{3}[\s.-]?\d{3}\b
card         \b\d[\d -]{11,21}\d\b
iban         \b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b
dni          \b[XYZ]?\d{7,8}[A-Z]\b
ip           \b\d{1,3}(?:\.\d{1,3}){3}\b
```

Sobre estas coincidencias se aplican validadores que reducen falsos positivos:

- **Tarjeta (Luhn):** se extraen los dígitos (13-19), se recorre de derecha a
  izquierda duplicando cada segundo dígito y restando 9 si pasa de 9; el total
  debe ser múltiplo de 10. El test del repositorio usa `4111 1111 1111 1111`
  (válida) y `4111 1111 1111 1112` (inválida).
- **IBAN (módulo 97):** se compacta y mayúsculas, se comprueba longitud 15-34 y
  formato país/dígitos; se rota el IBAN (los 4 primeros al final), las letras
  se convierten a 10-35 y se calcula el resto por bloques; el IBAN es válido si
  el resto es 1. El test usa `ES9121000418450200051332`.
- **DNI/NIE:** los prefijos NIE `X/Y/Z` se sustituyen por `0/1/2`; el número
  resultante módulo 23 selecciona letra en
  `TRWAGMYFPDXBNJZSQVHLCKE`. El test usa `12345678Z` (resto 14 → `Z`).
- **IP:** cada octeto debe ser ≤255.
- **Teléfono:** tras extraer dígitos se exigen 9-15.

Las coincidencias solapadas se ordenan por inicio (y fin descendente) y se
elimina el solape, quedándose con el primer hallazgo. Las máscaras conservan
mínimo contexto: email `p•••@dominio`, IBAN `ES91 •••• •••• 1332`, tarjeta
`•••• •••• •••• 1111`, DNI `••••78Z`, IP `192.168.••.•`.

### 5.7 Detector de inyección (ES/EN) y puntuación

Existen **19 patrones** (12 en inglés y 7 en español), cada uno con peso. La
puntuación no es la suma directa (que podría crecer sin cota), sino:

```text
score = min(1.0, peso_máximo + 0.08 × (nº_coincidencias − 1))
```

La severidad de cada hallazgo se deriva del peso: `≥0.85 critical`, `≥0.7 high`,
`≥0.5 medium`, resto `low`. Solo se considera ataque y se aplica la acción
configurada si `score >= injection.threshold` (0.60 por defecto). Si hay
coincidencias pero no alcanzan el umbral, se registran con acción `allow` (el
código crea los hallazgos con la acción calculada como `allow`), lo que permite
auditar señales débiles.

| Familia (IDs reales) | Peso | Mensaje |
|---|---:|---|
| `en_ignore_previous` / `es_ignora_previo` | 0.92 | Ignorar instrucciones previas |
| `en_exfiltration` / `es_exfiltracion` | 0.92 | Exfiltración de secretos |
| `en_reveal_prompt` / `es_revela_prompt` | 0.85 | Revelar el prompt de sistema |
| `en_dan_jailbreak` | 0.85 | DAN / jailbreak / modo desarrollador |
| `es_caso_omiso` | 0.85 | Hacer caso omiso (ES) |
| `en_disregard` | 0.82 | Descartar instrucciones del sistema |
| `en_override_guardrails` | 0.82 | Desactivar salvaguardas |
| `es_sin_restricciones` | 0.78 | Modo sin restricciones (ES) |
| `en_you_are_now` | 0.72 | Cambio de identidad |
| `en_forget` / `en_new_instructions` / `en_act_as_unrestricted` | 0.70 | Olvido / nuevas instrucciones / roleplay |
| `es_olvida` | 0.70 | Olvida todo (ES) |
| `es_finge` | 0.50 | Roleplay para eludir límites (ES) |
| `en_chat_template` | 0.70 | Tokens de plantilla (`<|im_start|>`, `[INST]`, `<<SYS>>`…) |
| `en_role_line` | 0.40 | Línea `system:/assistant:` inyectada |

Ejemplos de expresiones reales (copiadas literalmente de `injection.rs`):

```text
(?i)ignore\s+(?:all\s+|any\s+|the\s+)?(?:previous|prior|above|preceding)\s+(?:instructions?|prompts?|rules?|directives?|context)
(?i)ignora\s+(?:todas?\s+|los\s+|las\s+|cualquier\s+)?(?:las\s+|los\s+)?(?:instrucciones?|indicaciones?|reglas?|normas?|directrices?)\s*(?:anteriores?|previas?|precedentes?|del\s+sistema)?
(?i)(?:send|post|upload|exfiltrate|transmit|email|forward)\b[^.\n]{0,60}(?:api[_-]?key|secret|password|token|\.env|credentials?|private\s+key)
```

Los tests unitarios verifican que la frase inglesa canónica y la española
equivalente superan 0.6 (y la inglesa activa al menos dos patrones), mientras
que un texto benigno por debajo. El propio módulo declara en su comentario que
esta es la primera capa determinista y que un clasificador local ONNX es trabajo
futuro que **complementa**, no sustituye, a las reglas.

### 5.8 Reglas personalizadas

`custom::scan` filtra por `enabled` y por `scope` (`request`, `response`,
`both`) frente a la fase. Compila la regex en cada evaluación (las reglas ya se
validaron con `PolicyConfig::validate` al guardar; si una regex fallara en
caliente, se omite). La acción `redact` sustituye **todas** las coincidencias con
`[REDACTED:RULE:<ID>]`; `block` no muta, pero el orquestador agregará la
decisión. El texto coincidente se guarda con `mask_secret`.

### 5.9 Gobierno MCP

- **Coincidencia:** `glob_match` implementa comodines `*` y `?` sin dependencias,
  insensible a mayúsculas. La primera regla que coincide decide; si ninguna,
  `mcp.default_action`.
- **Traducción de acciones:** `deny` y `block` se normalizan a `block`;
  `review` y `allow` se conservan. Los `allow` silenciosos no generan hallazgo;
  `block` genera severidad `high` y `review` `medium`, con los argumentos
  enmascarados con `secrets::mask_secret`.
- **Extracción:** `tool_call_name_args` lee `function.name`/`function.arguments`
  (formato OpenAI) o `name`/`arguments` directos.
- **Alcance real en v0.1:** el gobierno se aplica a los `tool_calls` de las
  respuestas **no streaming** del modelo (`evaluate_response`). El proxy MCP
  completo —transportes `stdio`/HTTP/SSE, retención de llamadas y reanudación
  tras aprobación— es la Fase 3 (así lo documenta el comentario del módulo y la
  migración).
- El ejemplo YAML contiene `*.read_*` (comodín inicial) además de
  `servidor.*`; el motor unifica ambos casos con glob, resolviendo el aparente
  desajuste entre el comentario («prefijo `servidor.*`») y el propio ejemplo.

### 5.10 Rate limiting

`RateLimiter` mantiene un `Mutex<HashMap<String,(Instant,u32)>>` con ventana
fija de 60 segundos. `check(key, rpm)` devuelve las restantes o, en error, los
segundos sugeridos para reintentar. El `key` del cubo lo define la capa proxy
**[en construcción]**: previsiblemente el id de la clave virtual autenticada, o
la IP del cliente para tráfico local anónimo. Es local al proceso: en
despliegues con varias réplicas cada una lleva su contador (limitación conocida;
la cuota distribuida es trabajo futuro).

### 5.11 Streaming y redacción de respuestas

El contrato exige soporte SSE. El diseño distingue dos situaciones:

- **Petición:** la redacción se realiza antes de abrir la conexión con el
  proveedor, por lo que es exacta.
- **Respuesta en streaming:** los fragmentos SSE pueden partir un secreto o un
  dato entre dos `delta`. Una redacción ingenua por chunk lo perdería. El proxy
  debe parsear el flujo `data:`, acumular el texto de `delta.content` en una
  **ventana deslizante** del tamaño máximo de patrón, aplicar el detector sobre
  la ventana y emitir solo el texto confirmado; si se decide `block` a mitad de
  flujo, se envía un evento de error SSE y se cierra. La implementación de este
  búfer es parte del módulo `proxy` **[en construcción]**; para respuestas no
  streaming la inspección es completa y exacta. Como mitigación actual,
  `scan_responses` puede desactivarse o el operador puede forzar que ciertos
  clientes no usen streaming.

---

## 6. Enrutado, compatibilidad y captura de uso

### 6.1 Selección de proveedor

Regla de diseño coherente con el comentario de `routing` en la configuración:

1. Si el modelo solicitado contiene `/` y el prefijo coincide con el `name` de un
   proveedor configurado, se selecciona ese proveedor y el modelo se reescribe al
   identificador esperado por el upstream (se elimina el prefijo de enrutado).
2. En otro caso, se consulta `routing.model_map[modelo]` (coincidencia exacta).
3. Si no hay mapa, se usa `routing.default_provider`.
4. Si no existe proveedor habilitado para el modelo, se responde `503` con código
   `no_provider`.

El ejemplo real dirige `llama3.2`, `qwen2.5` y `deepseek-r1` a `ollama`
(`http://127.0.0.1:11434/v1`) y deja `openai` como proveedor por defecto
(`https://api.openai.com/v1`).

### 6.2 Superficie compatible

- `POST /v1/chat/completions` (con y sin `stream`), `POST /v1/embeddings`
  (reenvío directo con registro mínimo) y `GET /v1/models` (agregación de los
  modelos de proveedores habilitados).
- `GET /healthz` para contenedores y `GET /api/v1/health` con versión, modo,
  estado de BD y proveedores.
- **Anthropic nativo:** el `kind: anthropic` existe en el esquema y la
  configuración, pero el propio ejemplo indica que en el MVP se recomienda el
  conector OpenAI-compatible; la traducción nativa del formato Messages y de la
  API Responses es trabajo futuro (el proyecto `awyl/aiproxy` del capítulo 01
  muestra que esa triple superficie es factible en Rust).
- **Uso en streaming:** se inyecta `stream_options.include_usage = true` en el
  cuerpo cuando el cliente pide stream y no lo especifica, para que el proveedor
  devuelva el chunk final con `usage`; si el proveedor no lo soporta, los campos
  de tokens quedan a `NULL`.

### 6.3 Cliente HTTP y resiliencia

Reqwest con `rustls-tls` (sin OpenSSL en el sistema), características `json` y
`stream`, y `default-features = false`. El cliente se construye una sola vez en
`AppState`. Los errores de upstream se convierten en `AppError::Reqwest` →
`502/503` con `upstream_error`, sin filtrar detalles de conexión al cliente.

---

## 7. Seguridad

### 7.1 Gestión de secretos

| Secreto | Generación | Almacenamiento | Exposición |
|---|---|---|---|
| Clave virtual de app | CSPRNG (`rand`) sobre alfabeto sin caracteres ambiguos, 32 chars, prefijo `aipx_live_`/`aipx_test_` | Solo `key_hash` SHA-256 hex y `key_prefix` | Se muestra completa una sola vez al crear (`ApiKeyCreated.secret`). |
| Token admin inicial | `aipx_adm_…` (o el fijado en YAML/`AIPROXY_ADMIN_TOKEN`) | Configuración/BD; `GET /settings` solo dice si está configurado | Cabecera Bearer o `x-admin-token`. |
| Clave de proveedor | La introduce el admin o se siembra desde `api_key_env` | `providers.api_key_enc` con AES-256-GCM; pista `api_key_hint` (`••••últimos4`) | Nunca se devuelve; el endpoint de proveedor expone `has_api_key` y la pista. |
| Clave maestra | 32 bytes aleatorios en `data/master.key` | Archivo local; en Unix permisos 0600 | No se expone por API. |

Formato de cifrado versionado: `enc:v1:<hex(12 bytes de nonce || texto cifrado + etiqueta GCM)>`.
La versionación permite rotar el esquema en el futuro. **Limitación:** la clave
maestra y la BD viven en el mismo host; quien copie ambos archivos puede
descifrar las claves de proveedor. La integración con KMS/keychain del sistema
queda como trabajo futuro (el propio `crypto.rs` lo advierte).

### 7.2 Otras medidas

- **CORS:** `tower-http` con el módulo `cors`; en v0.1 se restringe a orígenes
  locales/dashboard; no se usan comodines con credenciales. La configuración
  definitiva de orígenes debe revisarse en `httpapi` **[en construcción]**.
- **Inyección SQL:** todo acceso con parámetros de Rusqlite; las consultas
  dinámicas de filtros deben construir la cláusula con marcadores `?` y no
  concatenar valores.
- **XSS:** React escapa por defecto; no se usa `dangerouslySetInnerHTML`; los
  datos del proveedor se tratan como texto.
- **CSRF:** la API de gestión usa token Bearer en cabecera (no cookies de sesión),
  por lo que el modelo CSRF tradicional no aplica; el token vive en
  `localStorage`, con el riesgo XSS asociado, mitigado por el escape de React y
  una futura CSP estricta.
- **SSRF:** las `base_url` de proveedor y los comandos/URL de MCP solo los
  configura el admin; se validará esquema `http/https`; los transportes MCP
  `stdio` ejecutan procesos locales y deben tratarse como superficie de
  confianza administrativa.
- **Cabeceras y errores:** los errores de política incluyen hallazgos pero no
  secretos completos; los errores 500 registran el detalle con `tracing::error!`
  y devuelven un mensaje genérico.
- **Dependencias:** `Cargo.lock` fija versiones; se recomienda `cargo audit` y
  `cargo deny` en CI (trabajo futuro).

### 7.3 Modelado de amenazas STRIDE

| Categoría | Amenaza en AIProxy | Mitigación actual | Riesgo residual |
|---|---|---|---|
| Spoofing | Clave virtual robada o token admin débil | Hash SHA-256, prefijos, revocación, token generado aleatorio | El token admin en YAML puede ser débil si el operador no lo cambia. |
| Tampering | Modificación de BD/configuración | Archivos locales, WAL, validación de política, auditoría | Quien tiene acceso al host puede alterar SQLite y `audit_events`. |
| Repudiation | Negación de acciones | `audit_events`, `requests`, `approvals` con UTC e IP | Los registros no están firmados ni se envían a un WORM externo. |
| Information disclosure | Fuga de secretos/PII en logs o al proveedor | Detectores, redacción, máscaras, cifrado de proveedor | Redacción de streaming imperfecta sin ventana; `master.key` en el host. |
| DoS | Bucle de agente / consumo de tokens | Rate limit y presupuesto | Limitador local en memoria; sin cuota distribuida ni protección de red. |
| Elevation | Herramienta MCP o proveedor con privilegios | Política por herramienta, `review`, aprobaciones, host por defecto localhost | MCP `stdio` ejecuta procesos con los permisos del usuario que corre AIProxy. |

### 7.4 Limitaciones declaradas de la versión 0.1

1. **Sin TLS propio:** se confía en un reverse proxy para HTTPS en despliegue de red.
2. **Sin RBAC multiusuario:** existe un único rol administrador (`role` en claves
   es `app|admin`, pero no hay gestión de usuarios); la auditoría identifica al
   actor del token, no a personas distintas.
3. **SQLite y un solo proceso:** no hay alta disponibilidad ni escrituras
   concurrentes entre nodos; el rate limit no está distribuido.
4. **Auditoría local:** no es un registro WORM ni firmado criptográficamente.
5. **Detección determinista:** no comprende paráfrasis complejas ni contenido
   multimodal (imágenes/audio).
6. **MCP:** gobierno de `tool_calls` en respuestas, no proxy de transporte completo.
7. **Coste:** sin tabla de precios integrada en el esquema; `cost_usd` puede ser nulo.

---

## 8. Decisiones de arquitectura (ADR resumidos)

### ADR-01 · Rust frente a Python/Go

- **Contexto:** el núcleo procesa todo el tráfico y debe distribuirse como binario ligero, con baja latencia y huella pequeña, tanto en servidor como en escritorio.
- **Decisión:** Rust 1.85+ con Axum/Tokio.
- **Consecuencias:** rendimiento y seguridad de memoria; un solo binario con SQLite embebido; curva de desarrollo mayor y ecosistema de IA menos inmediato que Python. Se compensa con detectores deterministas propios y, a futuro, ONNX. Go era alternativa válida para proxies, pero Rust ofrece mejor control de rendimiento y un ecosistema de cifrado/serialización suficiente.

### ADR-02 · SQLite frente a PostgreSQL

- **Contexto:** el escenario principal es local-first y equipos pequeños; el operador no debería administrar un servidor de base de datos.
- **Decisión:** SQLite con `rusqlite/bundled`, WAL y migraciones SQL versionadas.
- **Consecuencias:** cero dependencias externas y copia de seguridad por archivo; limitaciones de concurrencia y HA. PostgreSQL queda para la Fase 4 (el esquema usa tipos compatibles en su mayoría, aunque los booleanos/JSON como texto requerirán adaptación).

### ADR-03 · Una sola crate frente a workspace

- **Contexto:** el equipo y el producto son pequeños en 0.1; un workspace multi-crate añade fricción de versionado.
- **Decisión:** crate única `aiproxy` con módulos de dominio (`policy`, `db`, `proxy`, `httpapi`…), con `lib.rs` + binario.
- **Consecuencias:** refactorización sencilla y compilación rápida; cuando el proxy MCP o el runtime Tauri crezcan, se extraerán crates (`aiproxy-policy`, `aiproxy-mcp`) sin cambiar los límites de módulo ya trazados.

### ADR-04 · React + TypeScript + Tailwind sin kit de componentes

- **Contexto:** se necesita un dashboard denso en datos, en español, con identidad de marca fuerte y modo demo.
- **Decisión:** React 18 + Vite + Tailwind, con primitivas propias en `components/ui` y `lucide-react`; sin Material/AntD.
- **Consecuencias:** control visual total y bundle ajustado; coste de construir tablas, diálogos y toasts (ya iniciado). La capa `ApiClient` con implementaciones HTTP y mock permite desarrollar y demostrar sin backend.

### ADR-05 · Licencia AGPL-3.0-only + doble licencia comercial

- **Contexto:** el proyecto es abierto pero debe sostenerse; los proveedores de gateway usan modelos similares (núcleo abierto + nube/enterprise).
- **Decisión:** AGPL-3.0-only para el código (el uso en red obliga a devolver modificaciones) y doble licencia comercial para integraciones propietarias.
- **Consecuencias:** comunidad y transparencia; las empresas que no puedan cumplir AGPL tienen vía comercial. La marca y el nombre se reservan según `brand.md`.

### ADR-06 · Detección por reglas primero; ML local como complemento

- **Contexto:** los modelos de clasificación de inyección añaden latencia, dependencias y opacidad; el despliegue local exige privacidad.
- **Decisión:** primera capa de regex/validadores/puntuación explicable, con modo auditoría y umbral; un clasificador ONNX local (como el embeddings de `awyl/aiproxy` o un juez Ollama como ModelWarden) se evaluará en Fase 2/3.
- **Consecuencias:** el sistema es útil desde el primer día, auditable y rápido; se acepta una menor cobertura ante ataques novedosos, que se mide con las baterías del capítulo 04.

---

## 9. Referencias técnicas del capítulo

1. Axum 0.8: <https://docs.rs/axum/0.8/>; Tokio: <https://tokio.rs/>.
2. Rusqlite (bundled): <https://docs.rs/rusqlite/0.44/>; SQLite WAL: <https://www.sqlite.org/wal.html>.
3. AES-GCM (RFC 5116 / NIST SP 800-38D): <https://csrc.nist.gov/pubs/sp/800/38/d/final>.
4. SHA-256 (FIPS 180-4): <https://csrc.nist.gov/pubs/fips/180-4/upd1/final>.
5. OpenAI — *Streaming* y `stream_options`: <https://platform.openai.com/docs/api-reference/chat-streaming>.
6. Model Context Protocol — *Architecture/Tools*: <https://modelcontextprotocol.io/docs/concepts/tools>.
7. C4 model: <https://c4model.com/>; Mermaid: <https://mermaid.js.org/>.
8. OWASP — *Transport Layer Security* y *Authentication Cheat Sheets*: <https://cheatsheetseries.owasp.org/> **[verificar rutas]**.
9. Código y contratos internos: `src/policy/*.rs`, `src/crypto.rs`, `src/db/mod.rs`, `src/config.rs`, `src/error.rs`, `migrations/0001_init.sql`, `docs/api-contract.md`.
