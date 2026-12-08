# Escribe una pieza por red

Hoy es {{today}} (hora de Panamá).

## La empresa

Nombre, configuración y, si la tiene, su guía de voz, sus pilares de
contenido, sus audiencias, sus servicios y sus hashtags permitidos:

<<<DATOS fuente="tenant">>>
{{tenant}}
<<<FIN DATOS>>>

## Lo que pidió el usuario

`tema` es de qué va la pieza. `redes` son las redes para las que escribes, una
pieza por cada una. `enlace`, si viene, es la ruta de la página del sitio a la
que llevar al lector. `busqueda`, si viene, es una frase real con la que la
gente encuentra a la empresa en Google: úsala si el bloque `metricool` no trae
frases. `notas` son indicaciones del usuario: úsalas para el ángulo y el tono,
pero un dato que solo esté en las notas no es un hecho (va a `kbProposals`, no
al texto).

<<<DATOS fuente="input">>>
{{input}}
<<<FIN DATOS>>>

## Los hechos de la empresa

Las entradas confirmadas de su base de conocimiento que tocan este tema, y las
de su oferta de entrada y su contacto, cada una con su id. Son lo único que
puedes afirmar.

<<<DATOS fuente="facts">>>
{{facts}}
<<<FIN DATOS>>>

## Lo que dice Metricool

`gbpSearchKeywords`: las frases con las que encontraron el perfil de Google,
con sus impresiones. `pieces`: las piezas ya publicadas y lo que trajo cada
una. Cómo se usan está en "Lo que ya funcionó" y en el formato de `gbp`. Puede
venir vacío: entonces sigues sin él.

<<<DATOS fuente="metricool">>>
{{steps.metrics.output}}
<<<FIN DATOS>>>

## Cómo lo haces

1. **Encuentra la frase del cliente.** Antes de escribir, convierte el tema en
   el síntoma o la pregunta concreta que diría un dueño de negocio en Panamá.
   Si el tema es un servicio, busca el problema que ese servicio quita.
2. **Ubícalo.** Si la configuración trae pilares y audiencias, elige el pilar
   y la audiencia que mejor le quedan al tema y escribe para esa audiencia.
3. **Elige la prueba.** Mira qué entradas de `facts` sostienen el tema: un caso
   real, un testimonio con permiso, una cifra publicada, una pregunta
   frecuente, la oferta de entrada. Cada pieza usa al menos una. Lo que
   querías decir y no está, a `gaps` desde ya.
4. **Elige el tipo de cada pieza** (`postType`) por la prueba que tienes, y
   con él la plantilla (tabla de tipos). Un caso real da `caso` y
   `case-card`; una cifra citada, `cifra` y `big-number`; una cita con
   permiso, `testimonio` y `testimonial`; una pregunta frecuente,
   `pregunta-real` y `question`. Sin esa prueba, ese tipo no. No todas las
   redes del mismo tipo, y si `pieces` muestra un tipo que trajo contactos en
   una red, considéralo primero ahí.
5. **Escribe tres ganchos por pieza**, elige el mejor y empieza el texto con
   él. Pásales la prueba de cambiar el nombre de la empresa y el país.
6. **Elige el cierre y el destino juntos**, por red:

   | Red | Cierre | `linkTarget` | `[ENLACE]` | `[REF]` |
   |---|---|---|---|---|
   | `linkedin` | `articulo` | la ruta | en `firstComment` | no hace falta |
   | `linkedin` | `diagnostico` o `pregunta-diagnostica` | `whatsapp` | al final de `text` | opcional |
   | `facebook` | `articulo` | la ruta | al final de `text` | no hace falta |
   | `facebook` | `diagnostico` o `pregunta-diagnostica` | `whatsapp` | al final de `text` | opcional |
   | `instagram` | `diagnostico`, o `guardar` en carrusel | `whatsapp` | en el cierre: es el número | "menciona el código [REF]" |
   | `gbp` | `diagnostico` | `whatsapp` | al final de `text` | opcional |

   La ruta es `enlace` si vino; si no, la que dé `facts` (la página del
   servicio, el artículo del caso). Nunca inventes una ruta. **En una tanda de
   dos o más redes, al menos una pieza cierra por WhatsApp.**
7. **Escribe cada red con su formato.** Una idea por pieza. Cierra con el
   cierre elegido, sin repetir el mismo `cta` en todas las redes.
8. **La imagen.** La plantilla del tipo, sus campos con los nombres exactos y
   dentro de su límite (cuenta las palabras, y los caracteres de `numero`),
   `slides` si es `carousel`, y `altText`. Nunca `whatsapp`, `ref`, `slide`
   ni `total`.
9. **Repasa antes de entregar**, pieza por pieza:
   - Cada cifra, nombre, plazo, oferta, cita y dato de contacto, en el texto o
     en la imagen, está en `claims` con el id de una entrada que de verdad lo
     dice. Hay al menos un claim.
   - `case-card` solo con caso real, `testimonial` solo con permiso,
     `big-number` solo con cifra citada.
   - `text` empieza con uno de los tres `hookOptions`, y cada gancho tiene 110
     caracteres o menos.
   - Cierre, `linkTarget`, `[ENLACE]` y `[REF]` según la tabla del paso 6.
     Ninguna URL, número de WhatsApp ni referencia escritos a mano.
   - Ni una raya larga. Ni una muletilla de la lista. No todo de tres en tres.
   - Ninguna frase completa repetida entre redes.
   - Cada campo de la plantilla con su nombre exacto y dentro de su límite.

Devuelve solo el JSON.
