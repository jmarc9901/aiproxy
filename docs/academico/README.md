# AIProxy · Documentación académica de la memoria (TFG/TFM)

> **Proyecto:** AIProxy — *The local-first firewall and control plane for every AI.*
> **Versión del producto en el momento del cierre:** 0.1.0 (`Cargo.toml`).
> **Fecha de corte de la documentación:** 31 de diciembre de 2026.
> **Licencia del código:** AGPL-3.0-only con doble licencia comercial.
> **Ubicación de esta carpeta:** `docs/academico/`.

Esta carpeta contiene la **memoria académica** del proyecto AIProxy: el documento
equivalente a un Trabajo de Fin de Grado o Máster en Ingeniería Informática. No es
documentación de uso del producto (que vive en `docs/` y en el futuro `README.md`
raíz), sino la **justificación, el análisis, el diseño, la planificación y la
validación** de la solución.

---

## 1. Qué es AIProxy (resumen ejecutivo)

AIProxy es un **proxy/firewall local-first de código abierto** que se sitúa entre
cualquier aplicación o agente de inteligencia artificial y los proveedores de
modelos (OpenAI, Anthropic, Ollama/local y compatibles con OpenAI). Inspecciona el
tráfico en ambos sentidos para:

1. detectar y redactar **secretos y datos personales (PII)**;
2. detectar **prompt injection y jailbreaks** con patrones ponderados en español e inglés;
3. aplicar **reglas personalizadas** con expresiones regulares;
4. gestionar **claves virtuales**, presupuestos mensuales y límites de tasa;
5. registrar cada petición con **trazabilidad y auditoría**;
6. generar **alertas** operativas;
7. gobernar **herramientas y servidores MCP**, con **aprobaciones humanas**.

El núcleo está escrito en **Rust 1.85+** con **Axum 0.8**, persistencia **SQLite**
vía `rusqlite` con la característica `bundled`, y el panel en **React 18 +
TypeScript + Vite + Tailwind CSS**. Se distribuye para **servidor/Docker/binario**
y, como trabajo futuro de la Fase 3, para **escritorio mediante Tauri**.

La tesis central del proyecto es que el punto de control más eficaz para una
organización pequeña o un usuario preocupado por la privacidad **no es un panel
SaaS externo**, sino un proxy que corre en su propia máquina o red local, con los
datos sensibles sin salir del perímetro salvo hacia el proveedor explícitamente
elegido.

---

## 2. Índice de documentos

| N.º | Documento | Pregunta que responde | Contenido principal |
|---|---|---|---|
| 01 | [`01-estado-del-arte.md`](./01-estado-del-arte.md) | ¿De dónde parte el proyecto y qué existe ya? | Proxy/ gateway LLM; panorama 2025-2026 por categorías con tabla comparativa; proyectos emergentes verificados el 31-dic-2026; marcos OWASP, MITRE ATLAS, NIST, UE AI Act, RGPD, ISO 42001; taxonomía de amenazas; huecos de mercado y posicionamiento; referencias. |
| 02 | [`02-requisitos.md`](./02-requisitos.md) | ¿Qué debe hacer exactamente el sistema? | Metodología de requisitos (ISO/IEC/IEEE 29148); personas y escenarios; historias de usuario con criterios de aceptación; requisitos funcionales RF-01…RF-22; no funcionales RNF-01…RNF-12; MoSCoW; matriz de trazabilidad; casos de uso con diagramas Mermaid. |
| 03 | [`03-arquitectura.md`](./03-arquitectura.md) | ¿Cómo se construye técnicamente? | Vistas C4 de contexto y contenedores; componentes del crate Rust y del frontend; secuencia de una petición; modelo entidad-relación real de `0001_init.sql`; diseño del motor de políticas y sus detectores; seguridad y limitaciones; enrutado y compatibilidad OpenAI/SSE; ADR. |
| 04 | [`04-planificacion-y-pruebas.md`](./04-planificacion-y-pruebas.md) | ¿Cómo se planifica, construye y valida? | Fases 0-4 con esfuerzos y diagrama Gantt; WBS; estrategia de pruebas; más de 30 casos de prueba concretos; pruebas de rendimiento; gestión de riesgos; ética, privacidad y cumplimiento. |

### Documentos de producto referenciados como fuente de verdad

| Fuente | Ruta | Uso en la memoria |
|---|---|---|
| Contrato de la API v1 | [`../api-contract.md`](../api-contract.md) | Endpoints, tipos, códigos de error y comportamiento del frontend. |
| Identidad de marca | [`../brand.md`](../brand.md) | Terminología en español, tono, paleta, reglas de enmascarado y accesibilidad. |
| Configuración de ejemplo | [`../../config/aiproxy.example.yaml`](../../config/aiproxy.example.yaml) | Parámetros reales de política, enrutado, proveedores y MCP. |
| Esquema de base de datos | [`../../migrations/0001_init.sql`](../../migrations/0001_init.sql) | Modelo de datos real (10 tablas e índices). |
| Manifiesto Rust | [`../../Cargo.toml`](../../Cargo.toml) | Dependencias y versión reales del núcleo. |
| Código fuente | [`../../src/`](../../src/) y [`../../apps/dashboard/src/`](../../apps/dashboard/src/) | Implementación en curso; prevalece sobre cualquier descripción. |

---

## 3. Cómo leer esta memoria

### 3.1 Rutas de lectura sugeridas

- **Tribunal técnico (arquitectura/desarrollo):** 01 (§1-3 y §5) → 02 (RF/RNF y trazabilidad) → 03 completo → 04 (pruebas y riesgos).
- **Tribunal de gestión/proyecto:** 01 (§4-6 huecos y posicionamiento) → 02 (personas, MoSCoW) → 04 (planificación, riesgos, ética).
- **Perfil legal/cumplimiento:** 01 (§4 marcos y §5 amenazas) → 04 (§ética y cumplimiento) → 03 (§seguridad y limitaciones).
- **Lector con prisa:** este README completo + las tablas resumen de cada capítulo + las conclusiones de cada uno.

### 3.2 Convenciones de lectura

- **[Trabajo futuro]** marca con claridad lo que **aún no está implementado** o queda fuera de la versión 0.1. No debe interpretarse como una promesa cerrada.
- **[Verificar acceso]** acompaña a referencias externas cuya URL o vigencia no pudo comprobarse automáticamente durante la redacción (el proveedor de búsqueda web no estaba disponible y la API de GitHub estaba limitada por cuota el día del cierre). Los tres proyectos emergentes sí se verificaron cargando sus páginas HTML de GitHub.
- Los bloques de código con rutas (`src/policy/...`) describen la **estructura declarada en `src/lib.rs`** y el diseño comprometido; algunos archivos se encuentran en creación activa por el equipo de desarrollo en paralelo a esta documentación.
- Los diagramas usan **Mermaid** (renderizable en GitHub, VS Code con extensión y la mayoría de visores Markdown).
- Las cifras de rendimiento que aparecen como objetivos (`< X ms`) son **criterios de aceptación de diseño**, no mediciones: las mediciones reales se ejecutarán con la metodología del capítulo 04 y se incorporarán como anexo de resultados.

### 3.3 Regla de verdad

Ante cualquier contradicción, el orden de autoridad es:

1. **Código y migraciones** del repositorio en la fecha de consulta;
2. **`docs/api-contract.md`** y **`config/aiproxy.example.yaml`**;
3. esta memoria académica, que describe y razona lo anterior.

La memoria se redactó el **31 de diciembre de 2026** sobre un repositorio en fase de
cimiento/MVP y con desarrollo paralelo activo. Al cierre de la redacción existían
ya: `Cargo.toml` con dependencias cerradas, `src/lib.rs` con el mapa de módulos,
`src/error.rs`, `src/config.rs`, `src/crypto.rs`, `src/state.rs`,
`src/observability.rs`, el núcleo de `db` (`mod.rs` con migración, PRAGMAs, hash
y generación de claves) y los repositorios `keys`, `providers`, `records` y
`governance`, además del motor `policy` completo (`secrets`, `pii`, `injection`,
`custom`, `mcp`, `ratelimit` y orquestador), la migración SQL, la configuración
de ejemplo, el contrato de API y la marca. En el dashboard había andamiaje
Vite/React/Tailwind, tipos espejo del contrato, cliente HTTP, cliente de
demostración (`mock.ts`), contexto de sesión, hooks, gráficos y componentes UI
base. Los módulos `proxy` y `httpapi` y el CLI real seguían **en construcción**
(declarados en `lib.rs`); por eso el capítulo 03 separa con etiquetas lo
**implementado**, lo **especificado** y lo **planificado**, y el capítulo 04
trata la suite completa como criterio de salida de Fase 1.

---

## 4. Metodología de elaboración de la memoria

La documentación se ha elaborado con técnica de **ingeniería inversa del
repositorio** y contraste con fuentes primarias:

1. lectura íntegra de contrato, configuración, migración, manifiesto y marca;
2. inspección del código fuente y del frontend existentes;
3. análisis del estado del arte por categorías (gateways, guardrails, proxies de seguridad);
4. verificación directa de las páginas de los repositorios
   `ModelWarden/modelwarden-ce`, `AInvirion/aiproxyguard` y `awyl/aiproxy`;
5. modelado de requisitos, datos, componentes y casos de uso;
6. definición de un plan de pruebas trazable a requisitos y de una gestión de riesgos.

Se siguen, de forma adaptada a un proyecto software real y vivo, las directrices de
**ISO/IEC/IEEE 29148** para requisitos, el modelo de calidad **ISO/IEC 25010**
para los requisitos no funcionales, la notación **C4** para arquitectura y
**MoSCoW** para priorización.

---

## 5. Estado de la documentación y mantenimiento

| Documento | Estado el 31-dic-2026 | Próxima revisión |
|---|---|---|
| README (este archivo) | Estable | Al cerrar Fase 1 |
| 01 Estado del arte | Estable con referencias por verificar | Al incorporar resultados de Fase 2 |
| 02 Requisitos | Baseline v0.1 | Tras validación con usuarios |
| 03 Arquitectura | Diseño detallado; refleja módulos en construcción | Cuando `proxy` y `policy` estén cerrados |
| 04 Planificación y pruebas | Plan baseline; casos listos para automatizar | Después de la primera campaña de rendimiento |

Toda actualización relevante del contrato, el esquema o la configuración debe
propagar el cambio a los capítulos 02 y 03 y a la matriz de trazabilidad del
capítulo 04.

---

## 6. Cómo citar esta memoria

> Equipo AIProxy. *AIProxy: proxy local-first de seguridad, gobierno y auditoría para aplicaciones y agentes de IA — Memoria académica (v0.1)*. Documentación interna del proyecto, `docs/academico/`, 31 de diciembre de 2026. Repositorio: `https://github.com/jmarc9901/aiproxy` *(la organización y el dominio estaban libres el 31-dic-2026 según `docs/brand.md`; confirmar en el momento de la defensa)*.

---

## 7. Aviso de honestidad académica

Esta memoria distingue explícitamente **lo que el código ya demuestra**, **lo que
el contrato y la configuración comprometen** y **lo que es trabajo futuro**. No se
han inventado endpoints, tablas, dependencias, benchmarks ni autores. Las
afirmaciones sobre productos de terceros se basan en la documentación y los
repositorios públicos consultados; las licencias y fechas exactas deben
reverificarse antes de la entrega definitiva, especialmente en un panorama tan
cambiante como el de la seguridad para IA generativa.
