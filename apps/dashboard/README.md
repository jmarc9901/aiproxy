# AIProxy · Dashboard

Consola web oficial de **AIProxy**, el firewall/centro de control local para IAs: proxy Rust + dashboard React.

- React 18 + TypeScript + Vite 5
- Tailwind CSS 3 (con PostCSS; no usar Tailwind 4)
- react-router-dom 6, lucide-react, clsx + tailwind-merge
- Componentes UI y gráficas SVG propios, sin librerías de componentes ni de charts

## Desarrollo

```powershell
# En Windows con la política de ejecución restringida, usa npm.cmd
npm.cmd install
npm.cmd run dev      # http://localhost:5173
```

El servidor de Vite escucha en el puerto **5173** y proxía `/api` y `/v1` a
`http://127.0.0.1:8080` (el proxy Rust) con `changeOrigin: true`.

## Build de producción

```powershell
npm.cmd run build    # tsc --noEmit && vite build
npm.cmd run preview  # sirve dist/
```

El artefacto queda en `dist/` y el backend Rust puede servirlo desde
`apps/dashboard/dist` (ver `dashboard_dir` en `config/aiproxy.example.yaml`).

## Conexión con el backend

- La API de gestión vive en `/api/v1` y usa JSON `snake_case` (contrato en
  [`../../docs/api-contract.md`](../../docs/api-contract.md)).
- El token admin se guarda en `localStorage["aiproxy.token"]` y se envía como
  `Authorization: Bearer <token>`.
- Si cualquier llamada de gestión devuelve 401, la sesión se limpia y se vuelve a
  la pantalla de acceso.
- La base URL de la API se puede cambiar con `VITE_API_BASE` (por defecto, el
  propio origen / proxy de Vite):

```powershell
$env:VITE_API_BASE="http://127.0.0.1:8080"; npm.cmd run dev
```

## Modo demo (sin backend)

El dashboard funciona completamente sin servidor usando datos ficticios en memoria
(24+ peticiones con hallazgos, claves, proveedores, alertas, auditoría, MCP y
aprobaciones). Para activarlo:

- Pulsa **«Entrar en modo demo»** en la pantalla de login, o
- define `VITE_USE_MOCK=true` en el entorno antes de arrancar, o
- establece `sessionStorage["aiproxy.demo"] = "1"` en la consola del navegador.

El mock simula ~250 ms de latencia, filtra, pagina y permite crear/editar/eliminar
en memoria (los cambios se reinician al recargar).

## Estructura

```
src/
  lib/            tipos del contrato, cliente HTTP, mock, contexto de API y hooks
  components/
    ui/           primitivas estilo shadcn escritas a mano
    charts/       AreaChart/LineChart, BarChart y DonutChart en SVG
    layout/       AppLayout (sidebar + drawer móvil + topbar)
    domain/       badges, timeline de hallazgos, detalle de petición, KPIs
  pages/          Login, Resumen, Tráfico, Políticas, Claves, Proveedores,
                  Agentes/MCP, Alertas, Auditoría y Ajustes
```

## Decisiones y desviaciones respecto al contrato

- **Acciones MCP:** el contrato define `ToolRule.action` como `PolicyAction`
  (`allow | redact | block | review | warn`), mientras que
  `config/aiproxy.example.yaml` usa `deny` en `mcp.tool_rules` y
  `default_action: review`. El dashboard sigue el contrato TypeScript y ofrece
  `allow | review | block` para MCP; el valor `deny` del YAML se trata como
  `block`/denegación en la presentación. No se cambió ningún nombre de campo.
- El cliente HTTP y el mock implementan exactamente la misma interfaz `ApiClient`
  con todos los endpoints del contrato.
- El endpoint de aprobaciones filtra por `status=pending|approved|denied`; para la
  pestaña de historial el cliente solicita `status=all` y filtra en el navegador
  como respaldo por si el backend no acepta un agregado `decided`.
- Los iconos y el logotipo se sirven desde `public/` (`favicon.svg`, `logo.svg`,
  `logo-light.svg`), copiados desde `assets/`.

## Marca

Tema oscuro por defecto con los tokens de `docs/brand.md` y tema claro mediante
`data-theme="light"` (preferencia persistida en `localStorage["aiproxy.theme"]`).
Tipografías Inter y JetBrains Mono desde Google Fonts con respaldo a fuentes del
sistema. Toda la interfaz está en español.
