# Licencias y doble licencia de AIProxy

Este documento explica, en términos prácticos y no legales, cómo se licencia AIProxy y qué implica para usuarios, empresas y contribuidores. El texto legal vinculante es el de las licencias correspondientes.

---

## 1. Resumen

- El código fuente de **AIProxy** se distribuye bajo la licencia **GNU Affero General Public License, versión 3.0 únicamente** (`AGPL-3.0-only`).
- El archivo **[`LICENSE`](./LICENSE)** del repositorio contiene el texto completo de la **AGPL-3.0**.
- AIProxy ofrece además una **licencia comercial dual** para quienes no puedan o no quieran cumplir las obligaciones de la AGPL-3.0.
- Las contribuciones se reciben bajo **DCO/CLA** que permiten este esquema de doble licencia (ver [§5](#5-contribuciones-dco-y-cla)).
- Las marcas y logotipos de AIProxy **no** se conceden bajo la licencia de código (ver [§6](#6-marcas)).

La declaración del paquete Rust (`Cargo.toml`) es `license = "AGPL-3.0-only"`.

---

## 2. Qué permite la AGPL-3.0

La AGPL-3.0 es una licencia de software libre *copyleft* fuerte. Con ella puedes:

- **Usar** AIProxy para cualquier propósito, incluido el uso comercial interno en tu empresa.
- **Estudiar** el código y adaptarlo a tus necesidades.
- **Copiar y distribuir** el software, siempre bajo la misma licencia y conservando avisos de copyright y licencia.
- **Modificar** el código y distribuir tus modificaciones bajo AGPL-3.0.

A cambio, si distribuyes el software (o pones a disposición de otros usuarios una versión modificada a través de una red), debes:

- Mantener la licencia AGPL-3.0 y los avisos de autoría.
- Poner a disposición el **código fuente completo correspondiente** a la versión que ejecutan esos usuarios, incluidas tus modificaciones.
- No añadir restricciones adicionales que contradigan la licencia.

### El efecto red / SaaS (apartado 13 de la AGPL)

La diferencia clave respecto a la GPL tradicional es el **apartado 13**: si modificas AIProxy y los usuarios interactúan con él **por red** (por ejemplo, un servicio gestionado, una instancia multiempresa o un panel expuesto en internet), esos usuarios tienen derecho a recibir el código fuente de tu versión modificada.

En la práctica:

- **Uso interno** en tu propia organización, sin ofrecerlo como servicio a terceros: por lo general no activa la obligación de distribuir fuente fuera de la organización, aunque debes cumplir la licencia si distribuyes copias.
- **Producto o servicio comercial para terceros** basado en AIProxy modificado (hosting, SaaS, appliance, integración distribuida): la AGPL puede obligarte a liberar tus modificaciones y el código relacionado bajo AGPL-3.0.
- **Distribución en binario** (instaladores, imágenes Docker, appliances): debes ofrecer el fuente correspondiente.

> Este resumen no es asesoramiento legal. Si tu modelo de negocio depende de mantener modificaciones propietarias o de integrar AIProxy en un producto con licencia incompatible, habla con tu departamento legal y/o contáctanos para una licencia comercial.

---

## 3. Licencia comercial

Ofrecemos una **licencia comercial** de AIProxy que elimina las obligaciones de *copyleft*/red de la AGPL y permite, entre otros escenarios:

- Integrar AIProxy en un producto o servicio propietario sin publicar las modificaciones.
- Distribuir binarios o aparatos sin la obligación de entregar el fuente completo bajo AGPL.
- Ofrecer AIProxy como parte de una solución SaaS o *managed service* con términos distintos.
- Obtener soporte, prioridad en correcciones, asistencia de integración y garantías comerciales (según el plan).

La licencia comercial se concede por escrito y se adapta al caso (número de instancias, equipos, producto embebido, etc.).

**Contacto:** [comercial@aiproxy.dev](mailto:comercial@aiproxy.dev)

Algunos casos habituales:

| Escenario | Vía recomendada |
|---|---|
| Uso personal o interno sin modificaciones que se distribuyan | AGPL-3.0 |
| Startup que usa AIProxy internamente como proxy de IA | AGPL-3.0 (revisa el apartado 13 si ofreces acceso a terceros) |
| Consultora que despliega AIProxy sin modificar para un cliente | AGPL-3.0, entregando fuente y avisos al cliente |
| Producto comercial que embebe o modifica AIProxy sin abrir su código | **Licencia comercial** |
| SaaS multitenant basado en un fork cerrado | **Licencia comercial** |
| Empresa con requisitos de soporte, SLA o indemnización | **Licencia comercial** |

---

## 4. Por qué doble licencia

La doble licencia permite mantener el proyecto abierto y sostenible:

- La comunidad puede usar, auditar, modificar y mejorar AIProxy bajo los términos fuertes de la AGPL.
- Las empresas con modelos que no encajan en el *copyleft* pueden financiar el desarrollo mediante una licencia comercial.
- Los ingresos comerciales se destinan al mantenimiento, la seguridad, el empaquetado y las funciones del roadmap.

La licencia comercial no «relicencia» retroactivamente las contribuciones de la comunidad más allá de lo que estas hayan aceptado mediante DCO/CLA; por eso el proceso de contribución incluye esos acuerdos.

---

## 5. Contribuciones: DCO y CLA

Al contribuir a AIProxy:

1. **Certificas el Developer Certificate of Origin (DCO)** firmando tus commits:

   ```bash
   git commit -s -m "feat(policy): add new detector"
   ```

   La línea `Signed-off-by` indica que tienes derecho a enviar la contribución bajo los términos del proyecto.
2. Para contribuciones sustanciales o cuando el proceso lo requiera, se solicitará firmar un **Contributor License Agreement (CLA)** que permite al proyecto distribuir tu contribución tanto bajo AGPL-3.0 como bajo licencias comerciales.
3. Si no puedes aceptar estos términos (por ejemplo, por políticas de tu empleador), **no envíes código**; puedes contribuir con documentación de uso, reportes de issues o difusión, que también son muy valiosas.

El detalle operativo está en [`CONTRIBUTING.md`](./CONTRIBUTING.md#8-derechos-de-autor-dco-y-doble-licencia).

---

## 6. Marcas

La licencia de código **no** incluye una licencia sobre el nombre **AIProxy**, el isotipo, los logotipos ni la imagen de marca (descritos en [`docs/brand.md`](./docs/brand.md)).

- Puedes referirte al proyecto de forma razonable («basado en AIProxy», «compatible con AIProxy»).
- No puedes usar el nombre ni los logotipos en un producto o servicio derivado de forma que induzca a confusión sobre autoría, afiliación o aprobación.
- Los forks y productos derivados deben usar su **propio nombre e isotipo**.
- La política completa de marcas se publicará en `TRADEMARK.md`; mientras tanto, para usos de marca distintos a la referencia descriptiva, consulta en **comercial@aiproxy.dev**.

---

## 7. Licencias de dependencias

AIProxy se apoya en software de terceros con licencias permisivas, en su mayoría **MIT**, **Apache-2.0**, **BSD** y similares. Entre las dependencias principales del backend (ver `Cargo.toml`/`Cargo.lock`) se encuentran Axum, Tokio, reqwest, serde, rusqlite, clap, tracing, regex, aes-gcm, etc.; el dashboard usa React, Vite, Tailwind y el ecosistema npm.

- Cada dependencia conserva su propia licencia y avisos; puedes consultarlos con herramientas como `cargo license` y `npm license-checker`.
- La compatibilidad de esas licencias permisivas con la AGPL-3.0 y con la doble licencia del proyecto está revisada de forma general; si introduces una dependencia nueva, su licencia debe ser compatible y declararse en el PR.
- Las dependencias de terceros no son marcas de AIProxy; los nombres de OpenAI, Anthropic, Ollama, Cursor, Continue, Claude y otros pertenecen a sus titulares.

---

## 8. Preguntas frecuentes sobre licencia

**¿Puedo usar AIProxy en mi empresa sin pagar?**
Sí, bajo AGPL-3.0, siempre que cumplas sus términos. El uso interno habitual no requiere licencia comercial. Si modificas el código y ofreces acceso por red a terceros, o integras AIProxy en un producto cerrado, evalúa la licencia comercial.

**¿Tengo que publicar la configuración de mis políticas o mis datos?**
No. La AGPL se aplica al **código** de AIProxy y a sus modificaciones, no a tus datos, claves, reglas de política ni configuración operativa.

**¿Y si solo uso la API HTTP sin modificar el programa?**
Interactuar con AIProxy a través de su API no convierte automáticamente tu aplicación en obra derivada. Las obligaciones de fuente de la AGPL se centran en el software licenciado y sus modificaciones; cuando distribuyes o pones el software modificado a disposición de usuarios por red. Si tienes dudas sobre tu arquitectura concreta, consulta a un abogado o escríbenos.

**¿Puedo hacer un fork y cambiarle el nombre?**
Sí, respetando la AGPL-3.0 para el código y usando tu propia marca (no los logotipos ni el nombre AIProxy de forma confusa).

**¿Qué hago si quiero una licencia comercial?**
Escribe a [comercial@aiproxy.dev](mailto:comercial@aiproxy.dev) describiendo tu caso de uso, despliegue y necesidades de soporte.

---

*La presente explicación tiene fines informativos y no constituye asesoramiento legal. El texto de la licencia AGPL-3.0 es el contenido del archivo [`LICENSE`](./LICENSE); en caso de contradicción, prevalece el texto legal.*
