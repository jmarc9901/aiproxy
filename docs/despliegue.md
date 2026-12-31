# AIProxy · Guía de despliegue

> Cómo instalar, exponer y operar AIProxy en un servidor o equipo dedicado: binario con systemd, Windows como servicio, Docker Compose, reverse proxy con TLS, variables de entorno, copias de seguridad, actualización y migraciones.

Para el uso diario del producto consulta el [manual de usuario](./manual-usuario.md). El contrato de endpoints está en [`api-contract.md`](./api-contract.md) y la configuración de referencia en [`config/aiproxy.example.yaml`](../config/aiproxy.example.yaml).

> **Estado de la implementación (31-dic-2026).** El esquema de datos (`migrations/0001_init.sql`), la configuración (`src/config.rs`, con overrides por entorno), el cifrado y los detectores de `src/policy/` ya están en el árbol, y el contrato de API está definido. En la instantánea revisada, `src/main.rs` sigue siendo un stub y el CLI, el proxy (`src/proxy`) y la API HTTP (`src/httpapi`) estaban aún en integración, mientras que `src/db` y `src/policy` se incorporaban activamente; los archivos `deploy/docker/Dockerfile` y `docker-compose.yml` se generan en el proceso de empaquetado. Esta guía documenta el despliegue **previsto y comprometido para v0.1**; los detalles finales de flags y del contenedor se confirman con `aiproxy --help` y con los propios archivos de despliegue cuando existan.

---

## 1. Modelo de despliegue y checklist previo

AIProxy es un proceso único (núcleo Rust/Axum + API + dashboard estático) que necesita:

- Acceso de red **saliente** a los proveedores que configures (HTTPS a OpenAI/Anthropic/etc., o HTTP a tu Ollama).
- Un directorio de datos persistente (`data_dir`, por defecto `./data`) con la base SQLite y la clave maestra.
- Un archivo de configuración YAML y, opcionalmente, variables de entorno/`.env`.
- El dashboard compilado (`apps/dashboard/dist`) si quieres servirlo desde el propio proceso.

**Checklist de seguridad antes de exponerlo:**

- [ ] `server.host` en `127.0.0.1` si solo lo usas en local; si escuchas en `0.0.0.0`, hay TLS y un token de administración fuerte delante.
- [ ] `server.admin_token` (o `AIPROXY_ADMIN_TOKEN`) definido con un secreto largo y aleatorio.
- [ ] `auth.require_virtual_key: true` y claves virtuales por aplicación.
- [ ] El puerto `8080` **no** abierto a internet directamente sin TLS.
- [ ] Copia de seguridad de `data/aiproxy.db` **y** `master.key` verificada.
- [ ] `server.log_level` adecuado (`info` en producción; `debug`/`trace` solo temporalmente).
- [ ] Política en `enforce` (o empieza en `audit` unos días y cambia a `enforce`).

---

## 2. Despliegue con binario y systemd (Linux)

### 2.1 Construir el binario

En el servidor (o en una máquina de construcción compatible):

```bash
# Dependencias de compilación (Debian/Ubuntu)
sudo apt update
sudo apt install -y build-essential pkg-config libssl-dev curl

# Rust 1.85+ (verificado con 1.100)
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y
source "$HOME/.cargo/env"

# En la raíz del repositorio
cargo build --release
sudo install -m 0755 target/release/aiproxy /usr/local/bin/aiproxy
aiproxy --version
```

Si el dashboard se sirve desde el propio binario, compílalo y colócalo en una ruta estable:

```bash
cd apps/dashboard
npm ci || npm install
npm run build
sudo mkdir -p /opt/aiproxy/dashboard
sudo cp -r dist/* /opt/aiproxy/dashboard/
```

### 2.2 Usuario, directorios y configuración

```bash
sudo useradd --system --home /var/lib/aiproxy --shell /usr/sbin/nologin aiproxy
sudo mkdir -p /etc/aiproxy /var/lib/aiproxy
sudo cp config/aiproxy.example.yaml /etc/aiproxy/aiproxy.yaml
```

Edita `/etc/aiproxy/aiproxy.yaml` con rutas **absolutas** para el servicio:

```yaml
server:
  host: 127.0.0.1
  port: 8080
  admin_token: "GENERA-UN-TOKEN-LARGO-Y-ALEATORIO"
  data_dir: /var/lib/aiproxy
  dashboard_dir: /opt/aiproxy/dashboard
  log_level: info

auth:
  require_virtual_key: true

providers:
  - name: openai
    kind: openai
    base_url: https://api.openai.com/v1
    api_key_env: OPENAI_API_KEY
    enabled: true
    models: [gpt-4o-mini, gpt-4o]

  - name: ollama
    kind: ollama
    base_url: http://127.0.0.1:11434/v1
    enabled: true
    models: [llama3.2]
```

Crea un archivo de entorno con los secretos (mejor que ponerlos en el YAML):

```bash
sudo install -m 600 -o aiproxy -g aiproxy /dev/null /etc/aiproxy/aiproxy.env
sudo tee /etc/aiproxy/aiproxy.env >/dev/null <<'EOF'
AIPROXY_CONFIG=/etc/aiproxy/aiproxy.yaml
AIPROXY_ADMIN_TOKEN=otro-token-largo-si-quieres-sobrescribir-el-yaml
OPENAI_API_KEY=sk-tu-clave-real
# ANTHROPIC_API_KEY=sk-ant-...
AIPROXY_LOG_LEVEL=info
EOF
```

Ajusta permisos:

```bash
sudo chown -R aiproxy:aiproxy /var/lib/aiproxy /opt/aiproxy/dashboard
sudo chmod 600 /etc/aiproxy/aiproxy.env /etc/aiproxy/aiproxy.yaml
```

### 2.3 Unidad systemd

Crea `/etc/systemd/system/aiproxy.service`:

```ini
[Unit]
Description=AIProxy — local-first AI firewall and control plane
Documentation=https://github.com/jmarc9901/aiproxy
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=aiproxy
Group=aiproxy
WorkingDirectory=/var/lib/aiproxy
EnvironmentFile=/etc/aiproxy/aiproxy.env
# Interfaz prevista: el subcomando run arranca el servidor.
# AIPROXY_CONFIG indica el YAML; no dependas de flags hasta que `run --help` los confirme.
ExecStart=/usr/local/bin/aiproxy run
Restart=on-failure
RestartSec=3

# Endurecimiento básico
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=full
ProtectHome=true
ReadWritePaths=/var/lib/aiproxy

# Logs a journald
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
```

Activa y arranca:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now aiproxy
sudo systemctl status aiproxy
journalctl -u aiproxy -f
```

Verifica:

```bash
curl -s http://127.0.0.1:8080/healthz
curl -s http://127.0.0.1:8080/api/v1/health
```

> Si el binario de tu instantánea aún es el stub que imprime la versión, la unidad reiniciará el proceso porque este termina inmediatamente. Es el estado de integración de v0.1, no un error de la unidad: despliega cuando el subcomando `run` esté disponible.

---

## 3. Windows como servicio

Tienes dos opciones recomendadas. En ambos casos, instala antes el [Build Tools de Visual Studio con C++](https://visualstudio.microsoft.com/visual-cpp-build-tools/) si compilas desde fuente, o usa un binario precompilado.

### 3.1 Preparación

```powershell
# Ejemplo de distribución en C:\aiproxy
New-Item -ItemType Directory -Force C:\aiproxy, C:\aiproxy\data
Copy-Item .\target\release\aiproxy.exe C:\aiproxy\
Copy-Item .\config\aiproxy.example.yaml C:\aiproxy\aiproxy.yaml
# Edita C:\aiproxy\aiproxy.yaml (host 127.0.0.1, admin_token, data_dir: C:\aiproxy\data)
```

Crea `C:\aiproxy\aiproxy.env` o define variables de sistema con `[Environment]::SetEnvironmentVariable(...)`.

### 3.2 Opción A: NSSM (recomendada)

Con [NSSM](https://nssm.cc/) instalado:

```powershell
nssm install AIProxy C:\aiproxy\aiproxy.exe run
nssm set AIProxy AppDirectory C:\aiproxy
nssm set AIProxy AppEnvironmentExtra `
  AIPROXY_CONFIG=C:\aiproxy\aiproxy.yaml `
  AIPROXY_LOG_LEVEL=info `
  OPENAI_API_KEY=sk-tu-clave-real
nssm set AIProxy Start SERVICE_AUTO_START
nssm set AIProxy AppStdout C:\aiproxy\data\aiproxy.out.log
nssm set AIProxy AppStderr C:\aiproxy\data\aiproxy.err.log
nssm start AIProxy
```

Gestión:

```powershell
nssm status AIProxy
nssm restart AIProxy
nssm stop AIProxy
nssm remove AIProxy confirm
```

### 3.3 Opción B: tarea programada al arrancar

Sin software adicional, usando el Programador de tareas:

```powershell
$action  = New-ScheduledTaskAction -Execute "C:\aiproxy\aiproxy.exe" `
  -Argument "run" -WorkingDirectory "C:\aiproxy"
$trigger = New-ScheduledTaskTrigger -AtStartup
$principal = New-ScheduledTaskPrincipal -UserId "SYSTEM" `
  -LogonType ServiceAccount -RunLevel Highest
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries `
  -DontStopIfGoingOnBatteries -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)

Register-ScheduledTask -TaskName "AIProxy" -Action $action `
  -Trigger $trigger -Principal $principal -Settings $settings
Start-ScheduledTask -TaskName "AIProxy"
```

Para inyectar variables en la tarea, define variables de entorno de sistema o envuélvelo en un pequeño `start-aiproxy.ps1` que establezca el entorno y ejecute el binario.

### 3.4 Firewall de Windows

Si solo usas AIProxy en local, no crees ninguna regla de entrada. Si necesitas acceder desde otra máquina **con TLS delante** (reverse proxy en el mismo host), expón solo el puerto del proxy TLS (443) y mantén `8080` accesible únicamente desde loopback.

---

## 4. Docker y Docker Compose

> Los archivos `deploy/docker/Dockerfile` y `docker-compose.yml` en la raíz se proporcionan en el empaquetado oficial. Los comandos siguientes asumen el compose comprometido: servicio **`aiproxy`** y volumen **`./data`**. Si el archivo generado difiere en rutas o variables, prevalece el propio `docker-compose.yml` y sus comentarios.

### 4.1 Uso con docker compose

```bash
# En la raíz del repositorio, cuando docker-compose.yml esté presente
docker compose up -d --build
docker compose ps
docker compose logs -f aiproxy
```

Actualizar:

```bash
git pull
docker compose build --pull
docker compose up -d
```

Detener y eliminar el contenedor (los datos persisten en `./data`):

```bash
docker compose down
```

### 4.2 Referencia del compose

El archivo de la raíz tendrá una forma equivalente a esta (referencia explicativa, no sustituye al archivo oficial):

```yaml
services:
  aiproxy:
    build:
      context: .
      dockerfile: deploy/docker/Dockerfile
    image: aiproxy:0.1
    restart: unless-stopped
    # Recomendado: publicar solo en loopback si el TLS lo gestiona Caddy/Nginx en el host.
    ports:
      - "127.0.0.1:8080:8080"
    volumes:
      - ./data:/data
      - ./aiproxy.yaml:/app/aiproxy.yaml:ro
    environment:
      AIPROXY_CONFIG: /app/aiproxy.yaml
      AIPROXY_ADMIN_TOKEN: ${AIPROXY_ADMIN_TOKEN}
      OPENAI_API_KEY: ${OPENAI_API_KEY}
      AIPROXY_LOG_LEVEL: info
```

Notas:

- El volumen `./data` conserva `aiproxy.db` y `master.key` entre recreaciones del contenedor.
- Puedes pasar secretos con un archivo `.env` en la raíz (compose lo lee automáticamente; `.env` está ignorado por git).
- Si el contenedor escucha en `0.0.0.0:8080` internamente, publica el puerto solo en `127.0.0.1` y coloca un reverse proxy con TLS delante, o usa una red Docker privada.
- El `Dockerfile` oficial es multi-etapa (construye el dashboard y el binario Rust) y define `HEALTHCHECK` contra `/healthz` cuando está disponible.

### 4.3 Docker sin compose

```bash
docker build -f deploy/docker/Dockerfile -t aiproxy:0.1 .

docker run -d --name aiproxy \
  --restart unless-stopped \
  -p 127.0.0.1:8080:8080 \
  -v "$PWD/data:/data" \
  -v "$PWD/aiproxy.yaml:/app/aiproxy.yaml:ro" \
  -e AIPROXY_CONFIG=/app/aiproxy.yaml \
  -e AIPROXY_ADMIN_TOKEN="$AIPROXY_ADMIN_TOKEN" \
  -e OPENAI_API_KEY="$OPENAI_API_KEY" \
  aiproxy:0.1
```

---

## 5. Variables de entorno

AIProxy usa `dotenvy`: las variables reales del proceso tienen prioridad y también se leen desde `.env` en el directorio de trabajo.

| Variable | Requerida | Descripción |
|---|---|---|
| `AIPROXY_CONFIG` | No | Ruta absoluta o relativa al archivo YAML de configuración. Si no se define, se busca `./aiproxy.yaml` (o `.yml`) y `./config/aiproxy.yaml` (o `.yml`). |
| `AIPROXY_ADMIN_TOKEN` | Recomendada | Token de administración para el dashboard y `/api/v1`. Sobrescribe `server.admin_token`. Si está vacío en el YAML, se genera uno y se guarda en la base de datos. |
| `AIPROXY_HOST` | No | Dirección de escucha; sobrescribe `server.host` (por defecto `127.0.0.1`). Usa `0.0.0.0` solo detrás de TLS/firewall. |
| `AIPROXY_PORT` | No | Puerto de escucha; sobrescribe `server.port` (por defecto `8080`). |
| `AIPROXY_DATA_DIR` | No | Directorio de datos (SQLite y clave maestra); sobrescribe `server.data_dir` (`./data` por defecto). |
| `AIPROXY_LOG_LEVEL` | No | Nivel de log: `trace`, `debug`, `info` (por defecto), `warn`, `error`. Equivale a `server.log_level`. |
| `OPENAI_API_KEY` | Según proveedor | Clave de OpenAI; el proveedor `openai` de ejemplo la importa mediante `api_key_env` en el primer arranque. |
| `ANTHROPIC_API_KEY` | Según proveedor | Clave de Anthropic para el conector nativo previsto / configuraciones `kind: anthropic`. |
| `RUST_LOG` | No | Filtro avanzado de `tracing-subscriber` (directivas por módulo). Si se usa, puede combinarse con el nivel general. |

Variables específicas de proveedores locales:

- Ollama no necesita clave. Si Ollama corre en otro host, configura su `base_url` en el YAML (y `OLLAMA_HOST=0.0.0.0` del lado de Ollama), no en AIProxy.
- Para proveedores OpenAI-compatibles de terceros, define su clave en una variable con el nombre que referencies en `api_key_env` (por ejemplo `DEEPSEEK_API_KEY`) y añade el proveedor en el YAML o el panel.

Ejemplo de `.env` (nunca lo subas a git):

```text
AIPROXY_CONFIG=./aiproxy.yaml
AIPROXY_ADMIN_TOKEN=un-secreto-largo-y-aleatorio
AIPROXY_LOG_LEVEL=info
OPENAI_API_KEY=sk-...
# ANTHROPIC_API_KEY=sk-ant-...
```

---

## 6. Reverse proxy y TLS

No expongas el puerto 8080 directamente a internet: termina TLS en un reverse proxy y deja AIProxy en loopback o en una red privada. Es importante **no bufferear** las respuestas para que el streaming SSE de chat funcione con fluidez.

### 6.1 Caddy (TLS automático)

`/etc/caddy/Caddyfile`:

```caddy
aiproxy.tudominio.es {
    reverse_proxy 127.0.0.1:8080 {
        # SSE/streaming: Caddy hace flush inmediato por defecto;
        # estos tiempos evitan cortes en respuestas largas.
        transport http {
            response_header_timeout 10m
            read_timeout 10m
            write_timeout 10m
        }
    }

    # Opcional: restringe el dashboard por IP o añade basicauth en la capa de Caddy.
    # basicauth { admin $2a$14$... }
}
```

Recarga:

```bash
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

Caddy solicita y renueva certificados Let's Encrypt automáticamente.

### 6.2 Nginx + Certbot

Bloque de servidor de referencia:

```nginx
server {
    listen 80;
    server_name aiproxy.tudominio.es;

    # Certbot gestiona la redirección y el certificado 443.
    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;

        proxy_set_header Host              $host;
        proxy_set_header X-Real-IP         $remote_addr;
        proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # Streaming SSE / WebSocket (MCP http/sse)
        proxy_set_header Connection        "";
        proxy_buffering    off;
        proxy_cache        off;
        chunked_transfer_encoding on;

        # Respuestas de IA potencialmente largas
        proxy_connect_timeout 60s;
        proxy_send_timeout    600s;
        proxy_read_timeout    600s;

        client_max_body_size 25m;
    }
}
```

```bash
sudo nginx -t
sudo systemctl reload nginx
sudo certbot --nginx -d aiproxy.tudominio.es
```

### 6.3 Consideraciones de red

- **Loopback por defecto**: `server.host: 127.0.0.1`. Usa `0.0.0.0` solo cuando el host esté detrás de un reverse proxy/firewall y con TLS.
- **Firewall**: permite solo 22 (SSH), 80/443 (proxy) y, si Ollama está en otra máquina, el puerto 11434 únicamente en la red de confianza.
- **Origen de clientes**: si expones AIProxy a una red de oficina, limita por IP en el firewall o en el reverse proxy y usa claves virtuales distintas por equipo/app.
- **Cabeceras de confianza**: AIProxy registra la IP cliente; detrás de proxy inverso, asegúrate de que el proxy sobrescribe `X-Forwarded-For` y de que solo el proxy puede conectar al 8080.
- **TLS integrado en AIProxy** (certificados propios/Let's Encrypt sin proxy) está previsto en el roadmap; mientras tanto usa Caddy/Nginx.

---

## 7. Copias de seguridad y restauración

### 7.1 Qué copiar

| Elemento | Ubicación por defecto | Por qué |
|---|---|---|
| Base de datos | `data/aiproxy.db` | Claves (hash), proveedores, políticas, tráfico, hallazgos, alertas, auditoría, MCP y aprobaciones. |
| Clave maestra | `master.key` en el `data_dir`/directorio de trabajo | Descifra las claves de proveedor guardadas en la BD. **Sin ella, las claves upstream cifradas no se recuperan** (puedes volver a introducirlas). |
| Configuración | `aiproxy.yaml` | Política, proveedores, rutas, token admin. |
| Entorno | `.env` o `aiproxy.env` | Secretos y variables. |

La ruta exacta de la base y del `data_dir` la devuelve `GET /api/v1/settings` (`db_path`, `data_dir`).

### 7.2 Procedimiento recomendado

Copia en caliente consistente con el comando de backup de SQLite (si `sqlite3` está disponible):

```bash
sqlite3 /var/lib/aiproxy/aiproxy.db \
  ".backup '/var/backups/aiproxy/aiproxy-$(date +%F).db'"
```

Después copia `master.key`, el YAML y el `.env` con permisos restringidos:

```bash
sudo install -d -m 700 /var/backups/aiproxy
sudo cp /var/lib/aiproxy/aiproxy-*.db /var/backups/aiproxy/ 2>/dev/null || true
sudo cp /var/lib/aiproxy/master.key /etc/aiproxy/master.key.bak 2>/dev/null || true
sudo cp /etc/aiproxy/aiproxy.yaml /etc/aiproxy/aiproxy.env /var/backups/aiproxy/
```

Si no puedes usar `.backup`, detén el servicio y copia toda la carpeta de datos (incluyendo `aiproxy.db-wal` y `aiproxy.db-shm` si existen):

```bash
sudo systemctl stop aiproxy
sudo tar -czf /var/backups/aiproxy/full-$(date +%F).tar.gz \
  /var/lib/aiproxy /etc/aiproxy
sudo systemctl start aiproxy
```

**Restauración:**

1. Detén AIProxy.
2. Sustituye `data/aiproxy.db` por la copia (y elimina los archivos `-wal`/`-shm` antiguos si restauras una copia cerrada).
3. Restaura `master.key` al `data_dir` original con los mismos permisos del usuario de servicio.
4. Restaura `aiproxy.yaml`/`.env`.
5. Arranca y verifica `/api/v1/health`, proveedores (botón Probar) y claves.

Guarda las copias **cifradas** fuera del host (almacenamiento de objetos, backup de máquina) y prueba una restauración periódicamente.

---

## 8. Actualización y migraciones

### 8.1 Migraciones de base de datos

El esquema inicial está en [`migrations/0001_init.sql`](../migrations/0001_init.sql) e incluye una tabla `schema_meta` para control de versión. Las migraciones futuras serán scripts SQL numerados y **solo hacia adelante**.

Comportamiento previsto en v0.1: el binario aplica las migraciones pendientes al arrancar contra `data/aiproxy.db`. Hasta que ese mecanismo esté integrado en la instantánea actual, si despliegas una versión que solo incluye el script, aplícalo manualmente:

```bash
sqlite3 data/aiproxy.db < migrations/0001_init.sql
```

Antes de cualquier actualización: **haz copia de seguridad de la base y de `master.key`** (ver sección 7).

### 8.2 Actualizar una instalación con binario

```bash
# 1. Backup
sudo systemctl stop aiproxy
cp -a /var/lib/aiproxy /var/backups/aiproxy/pre-update-$(date +%F)

# 2. Nuevo binario
cargo build --release
sudo install -m 0755 target/release/aiproxy /usr/local/bin/aiproxy

# 3. (Si cambió el dashboard) reconstruir y copiar dist/
cd apps/dashboard && npm ci && npm run build
sudo cp -r dist/* /opt/aiproxy/dashboard/

# 4. Arrancar y verificar
sudo systemctl start aiproxy
journalctl -u aiproxy -n 100 --no-pager
curl -s http://127.0.0.1:8080/api/v1/health
```

### 8.3 Actualizar con Docker

```bash
docker compose pull aiproxy   # si la imagen se publica en un registro
# o: git pull && docker compose build
docker compose up -d
docker compose logs -f aiproxy
```

El volumen `./data` conserva los datos; las migraciones se aplican al arrancar (comportamiento previsto). Mantén una copia de `./data` antes de actualizar.

### 8.4 Rollback

- Restaura el binario/imagen anterior.
- Restaura la copia de la base si la nueva versión aplicó migraciones incompatibles hacia atrás (las migraciones no son reversibles automáticamente).
- Conserva siempre la versión anterior del YAML por si aparecen claves nuevas.

---

## 9. Observabilidad y solución de problemas de despliegue

- **Salud**: `GET /healthz` (contenedores) y `GET /api/v1/health` (estado de BD, modo, proveedores).
- **Logs**: journald (`journalctl -u aiproxy -f`), Docker (`docker compose logs -f`) o los archivos configurados en Windows. Sube temporalmente `AIPROXY_LOG_LEVEL=debug` para diagnosticar y vuelve a `info`.
- **El servicio no arranca**: valida el YAML (indentación, rutas), que `AIPROXY_CONFIG` apunta al archivo correcto, que el usuario de servicio tiene permiso de escritura en `data_dir` y que el puerto 8080 está libre (`ss -ltnp | grep 8080`, `Get-NetTCPConnection -LocalPort 8080`).
- **No conecta con Ollama**: en un despliegue en contenedor, `127.0.0.1:11434` dentro del contenedor no es el host. Usa `http://host.docker.internal:11434/v1` (Docker Desktop) o la IP del host/puente, y configura Ollama para escuchar en esa interfaz.
- **El streaming se corta**: desactiva el buffering del proxy inverso (`proxy_buffering off` en Nginx) y sube los tiempos de lectura.
- **401 en el dashboard**: el token del navegador no coincide con el configurado; borra `aiproxy.token` del `localStorage` o usa una ventana privada y vuelve a iniciar sesión.
- **Reloj del servidor**: los tokens con `expires_at` y los registros usan UTC/RFC3339; mantén el reloj sincronizado (NTP) para evitar caducidades y orden incorrecto de eventos.

---

## 10. Modo equipo (futuro)

La edición actual es **local-first de un solo nodo** con SQLite. En el roadmap de equipos (v0.4) está previsto:

- Base de datos **PostgreSQL** para despliegues multiusuario y alta concurrencia.
- **RBAC** (roles y permisos) y **SSO/OIDC** (SAML/OIDC).
- Alta disponibilidad con varios réplicas detrás de balanceador (la sesión y el estado pasarán a la base compartida).
- Informes de cumplimiento (UE AI Act), exportación a SIEM y despliegues Kubernetes/Helm.

Hasta entonces, el modelo recomendado para un equipo pequeño es **una instancia por equipo** (o una instancia central interna con TLS, token fuerte y claves virtuales por persona/app), con copias de seguridad frecuentes de SQLite.

Consulta el detalle en [`../ROADMAP.md`](../ROADMAP.md) y la política de seguridad en [`../SECURITY.md`](../SECURITY.md).
