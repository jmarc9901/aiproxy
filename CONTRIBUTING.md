# Contribuir a AIProxy

¡Gracias por querer mejorar AIProxy! Este documento explica cómo configurar el entorno, la estructura del proyecto, el flujo de trabajo y los estándares de código. Si vienes por una vulnerabilidad de seguridad, **no abras un issue público**: lee [`SECURITY.md`](./SECURITY.md).

---

## 1. Código de conducta

Al participar en este proyecto aceptas cumplir el [Código de Conducta de AIProxy](./CODE_OF_CONDUCT.md), adaptado del Contributor Covenant 2.1. En resumen: sé respetuoso, tolerante y constructivo; el acoso, los ataques personales y el comportamiento excluyente no se toleran. Los incidentes se reportan a **contacto@aiproxy.dev**.

---

## 2. Configuración del entorno de desarrollo

### 2.1 Requisitos

- **Rust 1.85+** (el proyecto fija `rust-version = "1.85"`; verificado con Rust 1.100). Instálalo con [rustup](https://rustup.rs/).
  - **Windows**: instala *Visual Studio Build Tools 2019/2022* con la carga de trabajo **Desarrollo de escritorio con C++** (necesitas `link.exe` de MSVC).
  - **Linux**: `build-essential`, `pkg-config`, `libssl-dev`.
  - **macOS**: Xcode Command Line Tools (`xcode-select --install`).
- **Node.js 20+** y npm (verificado con Node v26 y npm 11).
  - En **Windows PowerShell**, si `npm` falla por la política de ejecución de scripts, usa **`npm.cmd`** en todos los comandos (`npm.cmd install`, `npm.cmd run dev`, …).
- **Git** y, opcionalmente, [pre-commit](https://pre-commit.com/).
- Opcional: **Ollama** para probar el proveedor local.

### 2.2 Clonar y preparar

```bash
git clone https://github.com/jmarc9901/aiproxy.git
cd aiproxy
```

Copia la configuración de ejemplo:

```powershell
# Windows PowerShell
Copy-Item config\aiproxy.example.yaml aiproxy.yaml
```

```bash
# Linux/macOS
cp config/aiproxy.example.yaml aiproxy.yaml
```

Define `OPENAI_API_KEY` en tu entorno o en un `.env` si vas a probar contra OpenAI. **No hace falta una clave real para la mayor parte del desarrollo**: puedes usar Ollama, un proveedor genérico de prueba o el modo demo del dashboard.

### 2.3 Backend (Rust)

```bash
cargo build
cargo run
cargo test
cargo fmt --all -- --check
cargo clippy --all-targets --all-features -- -D warnings
```

El binario se llama `aiproxy` (`src/main.rs`) y la lógica vive en la librería (`src/lib.rs`).

> **Estado actual de integración:** en la instantánea del repositorio, `src/main.rs` es un stub y `src/lib.rs` declara módulos que se están añadiendo (`config`, `crypto`, `db`, `error`, `httpapi`, `observability`, `policy`, `proxy`, `state`). Si `cargo build` falla porque falta alguno de esos archivos, estás viendo la rama de integración de v0.1 en curso; coordina en el issue/PR correspondiente antes de duplicar trabajo.

### 2.4 Dashboard (React + Vite + Tailwind)

```powershell
cd apps\dashboard
npm.cmd install
npm.cmd run dev      # http://localhost:5173, proxy /api y /v1 -> 127.0.0.1:8080
npm.cmd run build    # tsc -b && vite build: comprueba tipos y genera dist/
npm.cmd run preview  # sirve el build de producción
```

```bash
cd apps/dashboard
npm install
npm run dev
npm run build
```

> El `package.json` actual (React 18 + Vite 5 + Tailwind 3) define solo los scripts `dev`, `build` y `preview`; ESLint y Prettier se añadirán como scripts de desarrollo. Mientras tanto, `npm run build` es la comprobación de tipos obligatoria.

Para desarrollar solo el frontend sin backend, activa el modo demo:

```text
# apps/dashboard/.env.local
VITE_USE_MOCK=true
```

o pulsa **«Entrar en modo demo»** en la pantalla de acceso.

---

## 3. Estructura del repositorio

```text
aiproxy/
├── Cargo.toml                 # Manifiesto Rust (crate + binario `aiproxy`)
├── migrations/
│   └── 0001_init.sql          # Esquema SQLite (fuente de verdad de la BD)
├── config/
│   └── aiproxy.example.yaml   # Configuración de referencia comentada
├── src/
│   ├── main.rs                # Punto de entrada del binario / CLI (hoy: stub; CLI clap en integración)
│   ├── lib.rs                 # Declaración de módulos de la librería
│   ├── config.rs             # Carga YAML + entorno (AIPROXY_*) + .env y validación de políticas
│   ├── crypto.rs             # Cifrado AES-256-GCM de claves de proveedor y master.key
│   ├── error.rs               # Tipos de error compartidos
│   ├── observability.rs       # tracing / logs
│   ├── state.rs              # Estado compartido de la aplicación
│   ├── policy/               # Motor de políticas
│   │   ├── mod.rs            # Tipos Detection y orquestación de detectores
│   │   ├── secrets.rs        # Secretos (OpenAI, Anthropic, AWS, GitHub, JWT, ...)
│   │   ├── pii.rs            # Email, teléfono, tarjeta (Luhn), IBAN, DNI/NIE, IP
│   │   ├── injection.rs      # Prompt injection ES/EN con puntuación ponderada
│   │   ├── custom.rs         # Reglas regex del usuario
│   │   ├── ratelimit.rs      # Ventana de rate limit por clave
│   │   └── mcp.rs            # Reglas de herramientas y aprobaciones MCP
│   ├── db/                   # SQLite, migraciones y repositorios (mod.rs, keys.rs; en ampliación)
│   ├── proxy/                # (pendiente/en integración) Endpoint /v1, streaming, enrutado y proveedores
│   └── httpapi/              # (pendiente/en integración) API de gestión /api/v1 (Axum)
├── apps/
│   └── dashboard/            # React 18 + Vite 5 + Tailwind 3; cliente API y páginas en integración
├── deploy/
│   └── docker/                # Dockerfile (empaquetado oficial)
├── docs/                      # Marca, contrato API, manual, despliegue
└── assets/                    # Logotipos e isotipo de marca
```

Reglas de oro:

- El **contrato de la API** (`docs/api-contract.md`) y la **migración SQL** son fuentes de verdad. Si cambias un endpoint, un tipo o una tabla, actualiza los tres sitios (código, contrato y, si procede, migración nueva).
- Los textos visibles del producto y la documentación de usuario van en **español**; el código, identificadores, commits y comentarios técnicos pueden ir en inglés.
- No introduzcas dependencias nuevas sin justificarlo en el PR (peso, licencia, mantenimiento).

---

## 4. Flujo de trabajo con Git

### 4.1 Ramas

Crea ramas desde `main` con prefijo según el tipo de cambio:

| Prefijo | Uso |
|---|---|
| `feat/` | Funcionalidad nueva (`feat/detector-dni-nie`). |
| `fix/` | Corrección de un error (`fix/streaming-headers`). |
| `docs/` | Documentación (`docs/manual-mcp`). |
| `refactor/` | Refactorización sin cambio de comportamiento. |
| `test/` | Añadir o corregir tests. |
| `chore/` | Herramientas, dependencias, CI, empaquetado. |
| `perf/` | Mejora de rendimiento. |

Mantén las ramas pequeñas y de un solo tema. Si una función es grande, abre antes un issue de diseño o un borrador de PR (`draft`) para acordar el enfoque.

### 4.2 Commits: Conventional Commits en inglés

Usamos [Conventional Commits](https://www.conventionalcommits.org/) en **inglés**:

```text
feat(policy): add IBAN detector with checksum validation
fix(proxy): preserve SSE headers on streamed responses
docs(manual): document Cursor base URL override
chore(deps): update axum to 0.8.x
test(secrets): cover github token patterns
```

Formato:

```text
<type>(<scope>): <imperative short description>

<cuerpo opcional: qué y por qué, no el cómo>

<footer opcional: BREAKING CHANGE, Closes #123>
```

Tipos admitidos: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`.

### 4.3 Firma de commits (DCO)

El proyecto trabaja con **Developer Certificate of Origin (DCO)**. Firma cada commit:

```bash
git commit -s -m "feat(policy): add custom rule scope validation"
```

Esto añade una línea `Signed-off-by: Tu Nombre <tu@email.com>` certificando que tienes derecho a contribuir el código. En el primer PR se puede solicitar además aceptar el **CLA** de contribución (ver [§8](#8-derechos-de-autor-dco-y-doble-licencia)).

---

## 5. Estándares de código

### 5.1 Rust

- Formatea con `cargo fmt` (rustfmt por defecto del repositorio).
- `cargo clippy --all-targets -- -D warnings` debe pasar sin avisos.
- Prefiere tipos fuertes y `thiserror`/`anyhow` para errores; no uses `unwrap()` en rutas de petición (solo en tests o inicialización con mensaje claro).
- Los secretos **nunca** se registran en claro: usa los tipos/máscaras del módulo `crypto` y los campos `matched` enmascarados de los hallazgos.
- Las expresiones regulares de usuario se compilan una vez y se validan al guardar la política (sin *lookaround*, porque usamos el motor `regex` de Rust).
- Toda la API usa `snake_case` en JSON y fechas RFC3339 en UTC.
- Añade tests unitarios junto al código (`#[cfg(test)]`) y, cuando tenga sentido, pruebas de integración en `tests/`.

### 5.2 Frontend (TypeScript/React)

- Cuando se incorporen, usa **Prettier** y **ESLint** con la configuración del dashboard; mientras no existan esos scripts, respeta el estilo del código circundante y verifica siempre con `npm run build` (`tsc -b`).
- Componentes funcionales y hooks; tipos compartidos coherentes con `docs/api-contract.md` (el cliente y los tipos viven en `src/lib/`).
- El token se guarda en `localStorage` bajo `aiproxy.token`; el cliente debe gestionar el `401` volviendo al login.
- Las listas consumen sobres `{items,total}`; los detalles son objetos planos; tolera campos opcionales `null` o ausentes.
- No uses el color como único canal de estado: añade icono y texto (accesibilidad WCAG AA).
- Respeta los tokens de diseño de `docs/brand.md` (colores, tipografías Inter/JetBrains Mono, espaciado).
- Toda pantalla nueva debe funcionar con los datos del modo demo cuando sea razonable.

### 5.3 Documentación

- Español claro, tuteando al lector, con verbos en imperativo para las acciones.
- Comandos y rutas reales del proyecto; si algo es roadmap, indícalo con **(previsto)** y enlaza el `ROADMAP.md`.
- No inventes endpoints, variables de entorno ni flags: compruébalos en `docs/api-contract.md`, `config/aiproxy.example.yaml` y el código.

---

## 6. Cómo añadir un detector

Los detectores viven en el módulo `policy` (en integración). Un detector convierte contenido de petición/respuesta en `Finding`s. Pasos generales:

1. **Define el detector y sus patrones** en un archivo del módulo, por ejemplo `src/policy/detectors/mi_detector.rs` (la ruta exacta sigue la organización que adopte el módulo `policy`).
2. **Implementa la función de escaneo** con una firma equivalente a:

   ```rust,ignore
   // Forma conceptual; los tipos exactos se definen en src/policy.
   pub fn scan(text: &str, location: &str, cfg: &MiDetectorConfig) -> Vec<Finding>
   ```

   Cada hallazgo debe rellenar:
   - `detector`: nombre estable en `snake_case` (por ejemplo `secrets`, `pii`, `injection`, `custom`).
   - `category` y `rule_id` (si aplica).
   - `severity`: `info|low|medium|high|critical`.
   - `action`: la acción efectiva (`allow|redact|block|review|warn`).
   - `message`: explicación clara de qué pasó, por qué y qué hacer.
   - `location`: ruta del campo (`messages[1].content`).
   - `matched`: **siempre enmascarado** (prefijo + `••••` + últimos caracteres).
   - `score`: puntuación numérica si el detector es heurístico.
3. **Conéctalo al motor de políticas** para que se ejecute en request y/o response según `scan_responses`, respetando el modo `audit`/`enforce` y la acción configurada.
4. **Añade su configuración** al tipo `PolicyConfig` del contrato (`docs/api-contract.md`), al YAML de ejemplo (`config/aiproxy.example.yaml`) y, si requiere persistencia propia, a una nueva migración numerada (`migrations/0002_*.sql`).
5. **Exponlo en el dashboard** (Políticas) con etiquetas y descripciones en español, y en los filtros de Hallazgos/Tráfico si añade una categoría nueva.
6. **Tests**:
   - Positivos: ejemplos que deben detectarse (incluye variantes y falsos positivos conocidos).
   - Negativos: textos legítimos que no deben disparar.
   - Enmascaramiento: el `matched` nunca contiene el secreto completo.
   - Política: en `audit` no bloquea; en `enforce` con `block` devuelve el error `policy_blocked`; con `redact` el contenido que sale al proveedor está sustituido.
   - Prueba de integración contra `/v1/chat/completions` con un proveedor de prueba.
7. **Documenta** el detector en `docs/manual-usuario.md` (sección Políticas) y, si aporta patrones nuevos, en el `ROADMAP.md` si es una función destacable.

> Para detectores de PII respeta la lista de entidades del contrato (`email`, `phone`, `credit_card`, `iban`, `dni`, `ip`); si añades una entidad nueva (por ejemplo `nie`), actualiza contrato, YAML, dashboard y manual en el mismo PR.

---

## 7. Cómo añadir un proveedor

Los adaptadores de proveedor viven en `src/proxy` (en integración). Pasos:

1. Comprueba el **tipo** en el contrato: `openai`, `ollama`, `anthropic` o `generic`. Si el nuevo proveedor es OpenAI-compatible, probablemente baste con `generic`/`openai` y una URL base; no hace falta código.
2. Si necesita un adaptador propio (autenticación, rutas o transformaciones distintas):
   - Añade el tipo al enum de proveedores y su construcción en el enrutado.
   - Implementa la cabecera de autenticación correcta (por ejemplo `Authorization: Bearer`, `x-api-key`, etc.) sin registrar la clave.
   - Implementa la traducción de petición/respuesta si el esquema no es OpenAI nativo (caso Anthropic).
   - Asegura el soporte de **streaming SSE** y el paso de cabeceras de error del upstream.
3. Añade la configuración de ejemplo en `config/aiproxy.example.yaml` (con `api_key_env` cuando use variable de entorno) y los modelos por defecto razonables.
4. Implementa/comprueba `POST /api/v1/providers/{id}/test`: debe devolver `{ok, latency_ms, message}` sin filtrar la clave.
5. Añade tests con un servidor HTTP de prueba (por ejemplo una instancia mínima de Axum/wiremock) que simule el upstream, incluyendo error 401/429/5xx y streaming.
6. Actualiza `docs/api-contract.md` si el tipo o los campos cambian, y el manual (sección Proveedores y clientes).

---

## 8. Derechos de autor, DCO y doble licencia

AIProxy se distribuye bajo **AGPL-3.0-only** con una **licencia comercial dual** (ver [`LICENSING.md`](./LICENSING.md)).

- Al enviar una contribución, certificas el **DCO** con `git commit -s`: tu contribución es original (o tienes derecho a enviarla) y se licencia bajo los mismos términos del proyecto.
- Para contribuciones sustanciales, el equipo puede solicitar la firma de un **CLA** que permita al proyecto ofrecer el código bajo la licencia AGPL y bajo licencias comerciales. **No se aceptan contribuciones que no puedan redistribuirse bajo este esquema de doble licencia.**
- Conserva los avisos de copyright y licencia de los archivos que modifiques; no añadas código copiado de proyectos con licencias incompatibles sin comentar primero el origen y la licencia.
- Las marcas «AIProxy», el isotipo y los logotipos **no** se licencian con el código (ver `docs/brand.md` y el futuro `TRADEMARK.md`). Los forks deben usar su propio nombre e imagen.

---

## 9. Proceso de Pull Request

1. Abre un issue o comenta uno existente para cambios grandes.
2. Crea tu rama (`feat/...`, `fix/...`, `docs/...`).
3. Haz commits pequeños y firmados (`-s`) con mensajes Conventional Commits en inglés.
4. Ejecuta localmente:

   ```bash
   cargo fmt --all
   cargo clippy --all-targets --all-features -- -D warnings
   cargo test
   ```

   Y en `apps/dashboard` (hoy no hay script `lint`; el build ya ejecuta `tsc -b`):

   ```bash
   npm.cmd run build
   ```

5. Abre el PR contra `main` con:
   - Qué cambia y por qué (en español o inglés).
   - Issue relacionado (`Closes #123`).
   - Capturas/GIF si cambia la UI.
   - Notas de migración si tocas la base de datos o el contrato.
   - Lista de comprobación de tests y documentación.
6. El CI (cuando esté definido) ejecutará formato, lint, tests y build. Un maintainer revisará el código; puede pedir cambios. Los PR se mantienen con **squash merge** o merge convencional según el historial.
7. Tras aprobarse, tu contribución se incluye en la siguiente versión y en el `ROADMAP.md`/notas de release cuando proceda.

### Criterios de revisión

- Seguridad: ningún secreto en logs, respuestas o capturas; validación de entrada; rutas de error seguras.
- Privacidad: los datos sensibles se tratan según la política y se almacenan redactados.
- Compatibilidad: no se rompe el contrato `/api/v1` ni `/v1` sin una migración de versión.
- Tests y documentación: toda función nueva lleva prueba y actualiza el manual/contrato.
- Accesibilidad y marca en la UI.

---

## 10. Reportar errores funcionales

Para bugs que **no** sean de seguridad:

1. Busca issues existentes (incluidos los cerrados).
2. Abre uno con la plantilla de bug e incluye:
   - Versión de AIProxy (`aiproxy --version` o `GET /api/v1/settings`).
   - SO, versión de Rust/Node y método de instalación (cargo, binario, Docker).
   - Proveedor y modelo implicados.
   - Pasos de reproducción, comportamiento esperado y real.
   - Logs relevantes **sin secretos** y el `x-aiproxy-request-id` si lo tienes.

---

## 11. ¿Necesitas ayuda?

- Documentación: [`docs/manual-usuario.md`](./docs/manual-usuario.md) y [`docs/despliegue.md`](./docs/despliegue.md).
- Contrato de la API: [`docs/api-contract.md`](./docs/api-contract.md).
- Marca y tono: [`docs/brand.md`](./docs/brand.md).
- Licencias: [`LICENSING.md`](./LICENSING.md).
- Conducta: **contacto@aiproxy.dev**.
- Seguridad: **security@aiproxy.dev** y [`SECURITY.md`](./SECURITY.md).

Gracias por ayudar a que la IA sea más segura y controlable para todos.
