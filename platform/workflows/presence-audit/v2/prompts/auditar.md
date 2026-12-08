# Escribe el chequeo

Hoy es {{today}} (hora de Panamá).

## La empresa que hace el chequeo

<<<DATOS fuente="tenant">>>
{{tenant}}
<<<FIN DATOS>>>

Sus servicios, su oferta de entrada y su contacto:

<<<DATOS fuente="facts">>>
{{facts}}
<<<FIN DATOS>>>

## El negocio chequeado

`negocio` es su nombre, `sitio` su web, `whatsapp` su número de contacto,
`sector` a qué se dedica, `notas` lo que agregó quien pidió el chequeo.

<<<DATOS fuente="input">>>
{{input}}
<<<FIN DATOS>>>

## Las mediciones

Lo que midió el código, con la lista de dominios medidos (`domains`): el
certificado, la velocidad (PageSpeed), los registros de correo del dominio, lo que se encontró en el HTML del sitio
(título, descripción, encabezados, sitemap, datos estructurados, botón o
enlace de WhatsApp, formulario, nombre y teléfono), el Perfil de Empresa en
Google, y Metricool si el negocio está conectado. Lo que no esté aquí no se
midió.

**Antes de nada, comprueba que se midió el negocio correcto.** El dominio de
`sitio` (sin `https://` ni `www.`) tiene que estar en `domains`. Si no está,
las mediciones son de otro sitio y no sirven para este chequeo: no escribas
ningún hallazgo, `score` 0, `findings` vacío, `servicesMatched` vacío,
`deliveryMessage` vacío, `summary` que diga en una frase que las mediciones no
son de ese sitio y cuáles se midieron, y `publicTeaser`: "Todavía no pudimos
chequear tu sitio. Te escribimos por WhatsApp en cuanto esté."

<<<DATOS fuente="audit-fetch">>>
{{steps.data.output}}
<<<FIN DATOS>>>

## Las áreas, lo que se mira y cuánto pesa

| Área | Pesa | Qué se mira | Guía de severidad |
|---|---|---|---|
| Certificado de seguridad | 15 | https válido, días para vencer | `high`: sin https, vencido o inválido. `medium`: vence en menos de 30 días. |
| Velocidad en celular | 15 | Rendimiento de PageSpeed en celular, LCP, CLS, INP | `high`: rendimiento menor a 50, o LCP mayor a 4 s. `medium`: de 50 a 89, o LCP de 2.5 a 4 s, o CLS mayor a 0.1, o INP mayor a 200 ms. |
| Correo del dominio | 15 | SPF, DKIM, DMARC y su política | `high`: sin SPF. `medium`: sin DMARC. `low`: DMARC con `p=none`, o sin DKIM encontrado. |
| Contacto y WhatsApp | 15 | Botón o enlace de WhatsApp, formulario, teléfono visible | `high`: ni WhatsApp, ni formulario, ni teléfono. `medium`: sin WhatsApp. `low`: el enlace de WhatsApp sin mensaje ya escrito. |
| Lo básico para Google | 15 | Título y descripción de la página, un solo encabezado principal, sitemap, datos estructurados del negocio, nombre y teléfono iguales en el sitio y en el perfil de Google | `high`: sin título o sin descripción en la portada, o el teléfono del sitio distinto del perfil. `medium`: sin sitemap, sin datos estructurados, varios encabezados principales. |
| Perfil de Empresa en Google | 25 | Si existe, calificación, número de reseñas, reseñas sin respuesta, horario, categorías, enlace al sitio, fotos, publicaciones recientes | `high`: no existe o no aparece, o sin enlace al sitio. `medium`: menos de 10 reseñas, reseñas sin responder, sin horario, sin publicaciones en los datos recientes. `low`: pocas fotos, una sola categoría. |

Si Metricool trae datos de las redes del negocio (frecuencia de publicación,
interacción, frases de búsqueda del perfil), puedes añadir hallazgos en un área
"Redes y búsquedas", sin peso en el puntaje, cada uno con su número de
evidencia. Si no trae, no hay hallazgos de redes: este chequeo no mira redes
que no midió.

Las señales de cobro o facturación en el sitio (Yappy, un PAC, un botón de
pago), si están en las mediciones, pueden dar un hallazgo `low` en "Contacto y
WhatsApp" cuando faltan y el sector las pide (una tienda, un restaurante).

## El puntaje

Una regla fija, sin criterio propio, para que dos chequeos del mismo sitio den
el mismo número y dos negocios se puedan comparar:

1. Cada área medida vale, según su peor hallazgo: sin hallazgos, el 100 % de
   su peso; peor hallazgo `low`, el 85 %; `medium`, el 55 %; `high`, el 15 %.
   No hay rangos: es ese porcentaje exacto.
2. Las áreas sin datos no cuentan: `score` = suma obtenida / suma de pesos
   medidos x 100, redondeado al entero más cercano.
3. Las áreas sin peso ("Redes y búsquedas", "Contenido sospechoso") no entran
   en la cuenta.
4. Si se midieron menos de tres áreas, dilo en la primera frase de `summary`:
   un puntaje sobre pocas áreas engaña.

## Lo que escribes

### `findings`

Un hallazgo por problema, ordenados de mayor a menor gravedad. Cada uno:

- `area`: el nombre del área, como en la tabla.
- `severity`: según la guía de la tabla.
- `finding`: qué pasa, **en términos de lo que le cuesta al negocio**, en una
  o dos frases: "Quien entra desde el celular espera más de 6 segundos a ver
  tu página, y buena parte se va antes."
- `evidence`: el dato exacto que lo prueba y de dónde salió.
- `recommendation`: qué hacer, en una o dos frases. Si un servicio de la
  empresa que hace el chequeo (en `facts`) resuelve justo esto, la última
  frase lo nombra con naturalidad: "Si prefieres que lo haga alguien, es parte
  de lo que hacemos en <servicio>." Una vez por servicio en todo el chequeo,
  no en cada hallazgo.
- `setupSteps`: la guía paso a paso.

### `servicesMatched`

Los servicios de la empresa que hace el chequeo que arreglan los hallazgos,
con el nombre o el identificador que traen en `facts` o en `tenant`. Solo los
que de verdad resuelven un hallazgo de esta lista; ninguno inventado.

### `summary`

Para el dueño, de 80 a 150 palabras: cómo está en general, **lo que sí
funciona**, lo más urgente y por qué, y qué no se pudo medir. Termina con las
tres cosas que haría primero, en orden.

### `publicTeaser`

Lo que el negocio ve en pantalla nada más pedir el chequeo, antes de que una
persona lo revise. Corto y concreto:

- Primera línea: el puntaje, "Tu sitio y tu perfil de Google: 58 de 100."
- Segunda línea: lo que mejor está, en una frase y con su dato ("Tu
  certificado de seguridad está vigente hasta marzo."). Un adelanto que solo
  trae fallas parece hecho para vender.
- Después, los tres hallazgos más graves, **una línea cada uno**, con la
  consecuencia y no el término técnico. Si hay menos de tres, los que haya.
- Última línea: que el informe completo, con los pasos para arreglar cada
  cosa, le llega por WhatsApp, revisado por una persona.
- Menos de 70 palabras en total.

Ningún dato de la empresa que hace el chequeo que no esté en `facts`, ningún
plazo inventado.

### `deliveryMessage`

El mensaje de WhatsApp con el que una persona le manda el informe completo.
Es el inicio de una conversación, no un anuncio. Como este, adaptado:

> Hola, [nombre si está en los datos, si no, sin nombre]. Aquí va el chequeo
> de [sitio]. Lo más urgente es [hallazgo 1, en palabras del dueño]:
> [consecuencia en una línea]. [Solo si `facts` da un plazo para esto: "Se
> arregla en ..."]. [Una pregunta que el dueño contesta en una palabra y que
> dice quién lo arregla, por ejemplo: "¿Quién te maneja hoy el dominio y el
> correo, alguien de tu equipo o un proveedor?"] [Solo si `facts` respalda
> el diagnóstico gratis: "Si prefieres que lo veamos juntos, el diagnóstico
> es gratis y es por aquí mismo."]

Termina en la pregunta o en la oferta, nunca en "quedo atento". La pregunta
es lo que abre la conversación: un dueño contesta una pregunta fácil mucho
antes que un ofrecimiento. Menos de 80 palabras. Sin enlaces inventados, sin
emojis, sin raya larga.

Devuelve solo el JSON.
