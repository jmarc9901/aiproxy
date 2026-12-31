# Política de seguridad de AIProxy

AIProxy es un proxy/firewall local-first que inspecciona datos sensibles y gestiona claves de proveedores. Nos tomamos muy en serio la seguridad del proyecto y agradecemos la divulgación responsable.

> **Aviso de fase 0.x:** AIProxy se encuentra en desarrollo activo antes de la versión 1.0. La API, el esquema de base de datos y el formato de configuración pueden cambiar. No lo consideres un producto endurecido para entornos de alta seguridad sin una evaluación propia.

---

## 1. Versiones soportadas

Durante la fase `0.x`, el soporte de seguridad se concentra en la **última versión menor y la rama `main`**:

| Versión | Soporte de seguridad |
|---|---|
| `0.1.x` (última) | ✅ Correcciones de seguridad. |
| `main` | ✅ Correcciones en desarrollo. |
| `0.1.0` iniciales / commits antiguos | ⚠️ Actualiza a la última `0.1.x`. |
| `>=1.0` | Política de ventanas de soporte que se publicará con la versión estable. |

Mientras el proyecto no publique binarios firmados ni un registro formal de versiones, se recomienda trabajar con un commit/release concreto y revisar los cambios antes de actualizar.

---

## 2. Cómo reportar una vulnerabilidad

**No abras un issue público ni un pull request con el detalle de la vulnerabilidad.** Los canales válidos son:

1. **Correo electrónico:** [security@aiproxy.dev](mailto:security@aiproxy.dev).
2. **GitHub Security Advisories** (divulgación privada):
   `https://github.com/jmarc9901/aiproxy/security/advisories/new`

Incluye, en la medida de lo posible:

- Descripción del problema y del impacto (confidencialidad, integridad, disponibilidad, bypass de políticas, etc.).
- Versión/commit afectado, sistema operativo y método de despliegue.
- Pasos de reproducción o proof-of-concept (sin datos reales de terceros).
- Configuración relevante, **con secretos sustituidos por valores ficticios**.
- Si la vulnerabilidad afecta a un detector (falso negativo de secretos/PII/inyección), incluye el patrón de ejemplo.
- Tu nombre/handle si quieres aparecer en los agradecimientos (o indica que prefieres anonimato).

### Plazos esperados

- **Acuse de recibo:** en un plazo aproximado de **72 horas** desde el reporte.
- **Evaluación inicial y severidad:** objetivo de **7 días**.
- **Corrección y divulgación coordinada:** trabajamos para tener un parche o mitigación antes de **90 días** desde el reporte inicial. Si la complejidad exige más tiempo, lo comunicaremos y acordaremos una extensión.
- Publicaremos un *Security Advisory* con la descripción, las versiones afectadas y la mitigación cuando exista una corrección disponible.

### Divulgación coordinada

Pedimos a los investigadores que:

- Nos den un plazo razonable para investigar y corregir antes de divulgar públicamente.
- No accedan, modifiquen ni eliminen datos de otros usuarios, ni interrumpan el servicio.
- No exploten la vulnerabilidad más allá de lo necesario para demostrarla.

A cambio, nos comprometemos a:

- Responder con seriedad y sin acciones legales contra investigaciones de buena fe.
- Reconocer públicamente al investigador (salvo que pida anonimato).
- No emprender acciones legales por pruebas realizadas bajo estos lineamientos (**safe harbor**), dentro de los límites legales y siempre que no se cause daño.

---

## 3. Qué entra dentro del alcance

Ejemplos de problemas que queremos conocer:

- Bypass de los detectores de secretos, PII o inyección que permita exfiltrar datos sensibles a un proveedor.
- Ejecución remota de código, inyección de comandos o de expresiones regulares con impacto en el servidor.
- Acceso no autorizado a la API de gestión, escalada de privilegios entre claves virtuales o derivación de la clave maestra.
- Lectura o descifrado indebido de `master.key` o de las claves de proveedor cifradas.
- Vulnerabilidades en el servidor HTTP/Axum, el manejo de streaming, el parser de configuración YAML o la capa de autenticación.
- Cross-site scripting (XSS) u otros problemas del dashboard que permitan robar el token admin del `localStorage`.
- Fugas de secretos en logs, mensajes de error, exportaciones o respuestas de la API.
- Problemas en el contenedor oficial o en la configuración de despliegue por defecto que expongan el servicio.
- Vulnerabilidades de dependencias con impacto demostrable en AIProxy.

Fuera de alcance (salvo que muestren un impacto concreto):

- Escaneos de puertos o ataques contra una instancia expuesta sin TLS ni token por una mala configuración del operador.
- Problemas que requieren acceso de administrador legítimo a la máquina o al propio AIProxy.
- Spam, ingeniería social o ataques físicos.
- Ausencia de cabeceras de seguridad en un despliegue personalizado sin el reverse proxy recomendado.
- Vulnerabilidades de terceros (Ollama, proveedores cloud, navegadores) que no se originen en AIProxy.

---

## 4. Modelo de amenazas resumido

### 4.1 Activos que protege AIProxy

- **Prompts y respuestas** que pueden contener secretos, datos personales o información interna.
- **Claves de proveedor** (OpenAI, Anthropic, etc.), almacenadas cifradas con AES-256-GCM.
- **Claves virtuales** de las aplicaciones (solo se guarda su hash SHA-256).
- **Registros de tráfico, hallazgos, auditoría, alertas y aprobaciones**.
- **Disponibilidad y cuotas**: presupuestos y rate limits por clave.
- **Integridad de las políticas**: solo un administrador debe poder cambiarlas.

### 4.2 Frontera de confianza

```text
Aplicaciones/agentes (no siempre confiables)
        │  clave virtual
        ▼
┌─────────────────────────────┐
│         AIProxy             │  ← proceso y datos locales en el host
│  API gestión · Proxy · BD   │
└──────────────┬──────────────┘
               │ claves reales (cifradas en reposo)
               ▼
     Proveedores cloud / Ollama
```

- El **host** y la cuenta de servicio donde corre AIProxy se consideran dentro de la frontera de confianza. Quien obtiene lectura de `master.key` y de la base de datos puede descifrar las claves de proveedor.
- Las **aplicaciones cliente** están fuera de la frontera: solo deben conocer su clave virtual y no las claves upstream.
- Los **proveedores de modelos** son externos: AIProxy reduce los datos que se les envían, pero no puede impedir que un proveedor legítimo procese el contenido que sí se le envía.
- El **navegador del administrador** se considera un entorno razonablemente protegido; el token vive en `localStorage`, por lo que el XSS es una amenaza relevante.

### 4.3 Qué NO es AIProxy

- No es un sistema DLP empresarial completo ni un sustituto de controles en el endpoint, la red o el proveedor.
- No protege contra un atacante que ya es administrador del sistema, que modifica el binario o que accede a `master.key`.
- No garantiza detectar el 100 % de los secretos o de la inyección de prompts: los detectores son heurísticos y pueden tener falsos negativos. El modo `audit` ayuda a medirlos antes de aplicar `enforce`.
- No protege la confidencialidad frente al propio proveedor del modelo para el contenido que se le reenvía después de aplicar las políticas.
- No audita ni gobierna el tráfico que no pasa por el proxy (por ejemplo, una app que se conecta directamente a OpenAI).

### 4.4 Amenazas mitigadas por diseño

- Fuga accidental de claves y datos personales en prompts (redacción/bloqueo).
- Uso de claves compartidas de proveedor en múltiples apps sin trazabilidad.
- Consumo descontrolado (presupuestos y rate limits).
- Prompt injection conocido mediante reglas y umbrales ES/EN.
- Acceso no autenticado a la API de gestión cuando el token está configurado.
- Exposición de secretos en la interfaz (enmascaramiento de prefijo/últimos caracteres).

---

## 5. Recomendaciones de despliegue seguro

- Escucha en `127.0.0.1` salvo que despliegues detrás de un reverse proxy con **TLS** (Caddy/Nginx) y autenticación.
- Define un `AIPROXY_ADMIN_TOKEN` largo y aleatorio; rota el token si crees que se filtró.
- Mantén `auth.require_virtual_key: true` y entrega una clave virtual distinta por aplicación/equipo.
- No expongas el puerto 8080 a internet sin TLS: el token y las claves viajarían en texto plano.
- Protege `data/`, `aiproxy.yaml`, `.env` y `master.key` con permisos restrictivos (en Linux, usuario de servicio y `chmod 600`).
- Haz copias de seguridad cifradas de la base y de `master.key`; prueba la restauración.
- Mantén el sistema y las dependencias actualizadas; revisa los advisories de `cargo` (`cargo audit`) y npm (`npm audit`).
- Empieza con las políticas en modo `audit`, revisa los hallazgos y cambia a `enforce` cuando los falsos positivos sean aceptables.
- Revisa periódicamente la auditoría, las claves no usadas y las aprobaciones pendientes.
- En entornos corporativos, combina AIProxy con las políticas de red/endpoint: si las apps pueden salir directamente a internet, pueden eludir el proxy.

La guía completa está en [`docs/despliegue.md`](./docs/despliegue.md).

---

## 6. Gestión de dependencias

- El backend usa dependencias Rust de fuentes habituales (Axum, Tokio, reqwest, rusqlite, AES-GCM, regex, etc.); el dashboard usa el ecosistema npm de React/Vite.
- Antes de cada release se revisarán avisos de seguridad con `cargo audit`/`cargo deny` y `npm audit` (la automatización en CI está prevista).
- Las dependencias se actualizan con parches de seguridad prioritarios; las actualizaciones mayores se documentan en el changelog/notas de release.

---

## 7. Historial de avisos

Los advisories publicados se enlazarán desde esta sección y desde la pestaña *Security* del repositorio:

- *(Aún no hay advisories publicados; el proyecto está en fase 0.1.)*

---

*Gracias por ayudar a mantener AIProxy y a sus usuarios seguros.*
