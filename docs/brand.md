# AIProxy · Identidad de marca

> Documento vivo de marca. Úsalo como fuente de verdad para el dashboard, la web, la documentación y los materiales de difusión.

## 1. Esencia

- **Nombre comercial:** AIProxy
- **Estilización del logotipo:** `AIProxy` (las letras **AI** en degradado cian→azul→violeta; `Proxy` en color de primer plano).
- **Dominio principal:** `aiproxy.dev` *(disponibilidad verificada por DNS el 2026-12-31; confirmar en el registrador)*.
- **Dominios complementarios:** `getaiproxy.com`, `jmarc9901.com` (aparentemente libres).
- **Organización GitHub:** `github.com/jmarc9901` (handle libre; alternativas: `getaiproxy`, `aiproxydev`).
- **Crate / paquete:** `aiproxy` (libre en crates.io y npm).
- **Eslogan principal (ES):** *Seguridad y control para toda tu IA: local o en la red.*
- **Tagline (EN):** *The local-first firewall and control plane for every AI.*
- **Esloganes secundarios:**
  - *Tu IA, bajo control.*
  - *Cada prompt, cada respuesta, cada herramienta: inspeccionados.*
  - *Un proxy. Todas las IAs. Cero fuga de datos.*

### Personalidad

Protectora, técnica, clara, sin alarmismo. Como un ingeniero de seguridad excelente: sereno, preciso y útil. No se vende con miedo; se vende con **control y visibilidad**.

### Propuesta de valor en una frase

AIProxy se coloca entre tus aplicaciones/agentes y cualquier modelo (nube u Ollama/local) para inspeccionar, gobernar, presupuestar y auditar cada interacción, con tus datos saliendo solo a los proveedores que tú eliges.

## 2. Metáfora visual

Un **escudo-puerta** con dos flechas de tráfico bidireccional en su interior: las peticiones entran, las respuestas salen, y ambas son inspeccionadas por la puerta de seguridad. El punto central representa el nodo de política.

- El escudo = protección y cumplimiento.
- Las flechas opuestas = proxy bidireccional (request/response, streaming).
- El degradado cian→azul→violeta = tecnología IA + confianza.

## 3. Color

### Paleta de marca (tema oscuro, producto)

| Token | Valor | Uso |
|---|---|---|
| `--aipx-cyan` | `#22D3EE` | Acento inicial del degradado, datos en vivo |
| `--aipx-blue` | `#3B82F6` | Primario, acciones |
| `--aipx-violet` | `#8B5CF6` | Acento IA/agentes |
| `--aipx-bg` | `#0A0E1A` | Fondo de aplicación |
| `--aipx-surface` | `#121829` | Superficies/tarjetas |
| `--aipx-surface-2` | `#171F36` | Superficie elevada / hover |
| `--aipx-border` | `#232C45` | Bordes |
| `--aipx-text` | `#EAF0FF` | Texto principal |
| `--aipx-muted` | `#93A0C4` | Texto secundario |

### Semánticos

| Significado | Color |
|---|---|
| Éxito / allow | `#10B981` |
| Advertencia / review | `#F59E0B` |
| Peligro / block | `#F43F5E` |
| Información | `#38BDF8` |

### Tema claro

- Fondo `#F6F8FE`, superficie `#FFFFFF`, borde `#E2E8F5`, texto `#0B1020`, atenuado `#5A678C`.
- El degradado de marca se oscurece ligeramente para accesibilidad: `#0891B2 → #2563EB → #7C3AED`.

**Accesibilidad:** el texto sobre fondos oscuros debe cumplir contraste WCAG AA (≥ 4.5:1 para texto normal). No usar el color como único canal: los estados llevan icono y texto.

## 4. Tipografía

- **Inter** (UI y documentación), con `system-ui` como respaldo.
- **JetBrains Mono** (código, claves, logs, IDs), con `ui-monospace` como respaldo.
- Escala: 12 / 13 / 14 (base) / 16 / 18 / 22 / 28 / 34.
- Títulos con `font-weight: 700–800` y `letter-spacing` negativo en tamaños grandes.

## 5. Logotipo y archivos

| Archivo | Descripción |
|---|---|
| `assets/mark.svg` | Isotipo (escudo + flechas), válido para favicon y avatar. |
| `assets/logo.svg` | Logotipo horizontal para fondos oscuros. |
| `assets/logo-light.svg` | Logotipo horizontal para fondos claros. |
| `assets/og-cover.svg` | Imagen de portada social 1200×630. |

### Reglas de uso

- Zona de seguridad mínima: la altura del isotipo (`x`) a cada lado.
- No estirar, rotar, recolorear fuera de paleta ni añadir efectos no definidos.
- Sobre fondos fotográficos o muy cargados, usar la versión sobre superficie sólida o con halo.
- El isotipo puede usarse solo como favicon, icono de app o avatar; el wordmark siempre completo en la cabecera del producto.

## 6. Voz y tono

- **Tutea al usuario** en español (cercanía); en inglés usa un tono profesional directo.
- Frases cortas, verbos en imperativo para acciones: *Bloquear*, *Redactar*, *Aprobar*, *Exportar*.
- Los mensajes de error explican **qué pasó, por qué y qué hacer después**.
- Ejemplo:
  - Mal: `Error 403`.
  - Bien: `Bloqueado por la política «Secretos»: la clave OpenAI del mensaje se redactó antes de salir de tu equipo.`
- Nunca mostrar secretos completos en pantalla, logs ni capturas: solo prefijo + `••••` + últimos 2–4 caracteres.

## 7. Nombres de elementos del producto

- **Virtual key** → *clave virtual* (`aipx_live_…` / `aipx_test_…`).
- **Provider** → *proveedor*.
- **Policy** → *política*; **rule** → *regla*.
- **Finding** → *hallazgo*.
- **Approval** → *aprobación*.
- **Request log** → *registro de tráfico*.
- **Kill switch** → *interruptor de emergencia* (corta todo el tráfico proxy).
- **Modo auditoría** → `audit` (registra sin bloquear); **modo aplicación** → `enforce`.

## 8. Marca legal

- Licencia del código: **AGPL-3.0-only** con **doble licencia comercial** (ver `LICENSE` y `LICENSING.md`).
- «AIProxy» y el isotipo son marcas del proyecto; la política de marcas se detallará en `TRADEMARK.md` (no se permite usar el nombre en productos derivados que induzcan a confusión; los forks pueden usar su propio nombre e isotipo).
- Contribuidores: al enviar PR se acepta el CLA/DCO descrito en `CONTRIBUTING.md`.
