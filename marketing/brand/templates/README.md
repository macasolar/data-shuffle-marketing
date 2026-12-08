# Plantillas de imagen

Se renderizan con Chrome sin ventana, no con Canva y no con un modelo de
imagen. El motivo está en `marketing/brand/visual.md` y, más largo, en el README de marca
del sitio: así la pieza sale con el logo exacto y las tipografías reales.

    ds render <plantilla> <datos.json> <salida.png>

Ejemplo:

    ds render instagram marketing/content/2026-11/data/2026-11-03-ig.json output/2026-11-03-ig.png

`ds/render.py` sustituye cada `{{campo}}` del HTML por su valor del JSON,
sirve la carpeta por HTTP (las tipografías no cargan por `file://`) y captura
el tamaño exacto de la plantilla.

## Campos y límites

Los límites no son decorativos: la plantilla tiene alto fijo, así que un texto
más largo se sale del lienzo y la captura queda cortada. `ds check`
verifica cada pieza contra esta tabla y falla si algo se pasa.

| Plantilla | Medida | Campos | Límite |
|---|---|---|---|
| `linkedin` | 1200x627 | `kicker`, `titulo`, `cuerpo`, `cta` | 5 / 12 / 22 / 7 palabras |
| `instagram` | 1080x1350 | `kicker`, `titulo`, `cuerpo`, `cta` | 5 / 10 / 28 / 7 palabras |
| `instagram-carousel` | 1080x1350 | `slide`, `total`, `titulo`, `cuerpo`, `cta` | - / - / 9 / 30 / 7 palabras |
| `google` | 1200x900 | `kicker`, `titulo`, `cuerpo`, `cta` | 5 / 10 / 26 / 7 palabras |

## Dos detalles de escritura

**Una palabra en naranja.** En `titulo` se puede envolver una palabra o frase
corta en `<b>`, y sale en el color de acento sin ponerse más negrita. Una por
pieza: si todo está en naranja, nada resalta.

**El `kicker` es la categoría, no el título.** "Datos y analítica", "Caso real",
"Facturación electrónica". Va en mayúsculas y en monoespaciada, como las
etiquetas del sitio.

## Un carrusel

Se renderiza una vez por slide, cambiando `slide` y los textos, con el mismo
`total`. Cinco slides es lo habitual: gancho, tres pasos y cierre con CTA.

## Plantillas v2

Las plantillas de arriba siguen como están: hay versiones de workflow
publicadas que renderizan con ellas. Las v2 son archivos nuevos, con su propia
base, `_base-v2.css`, y resuelven lo que señaló la revisión
(`docs/reviews/marketing-review-1.md`, sección 3).

### Qué cambia

- **Legibles en el celular.** Una imagen de 1080 px se ve a unos 390 px de
  ancho en el feed (escala 0.36). Para que el texto se vea de al menos 14 px,
  **ningún texto mide menos de 40 px** en la plantilla. El cuerpo va a 44 px y
  en color `--text`, no en gris, porque lleva el mensaje.
- **Títulos de 8 palabras como techo**, como dice `marketing/brand/visual.md` (6 en
  Google). Los límites de 9 a 12 palabras de la tabla de arriba **no aplican a
  las v2**: un título así no entra a este tamaño de letra.
- **Un pie fijo en todas** en lugar del CTA: el logo, `WhatsApp {{whatsapp}}`
  y `ref {{ref}}`. La imagen no es clicable, así que el número es la llamada a
  la acción. La palabra "WhatsApp" va en gris, no en naranja: el acento queda
  para una sola cosa por pieza.
- **LinkedIn en 4:5** (1080x1350): ocupa más alto en el feed que el
  1200x627, que es forma de vista previa de enlace.
- **Sin la textura de puntos** de fondo: a tamaño de feed hace moiré.
- **Composiciones distintas** por tipo de pieza, para que la cuadrícula del
  perfil no parezca la misma publicación nueve veces.

### Lo que pone el código, no el modelo

| Campo | Qué es | De dónde sale |
|---|---|---|
| `whatsapp` | el número como se muestra, hoy `+507 6105-0982` | `marketing/facts/company.md`, lo inyecta el renderer |
| `ref` | código corto de la pieza, 4 a 5 caracteres | la plataforma (`dsm_artifacts.ref`). **El modelo nunca lo escribe.** |
| `slide`, `total` | posición en el carrusel | el código que recorre los slides |
| logo | `_logo.svg`, junto a las plantillas | ruta fija en el HTML; el renderer ya sirve esta carpeta |

Todos los campos son obligatorios: `ds render` falla si falta uno, también
`whatsapp` y `ref`.

### Tabla de plantillas

Límites en palabras, contadas como en `ds check` (sin el `<b>`). Están
probados renderizando cada plantilla al límite con palabras más largas que el
promedio ("facturación", "integraciones"): al límite el texto entra; pasado
el límite se sale del lienzo o pisa el pie.

| Plantilla | Medida | Campos y límite | Sirve a `postType` |
|---|---|---|---|
| `linkedin-v2` | 1080x1350 | `kicker` 4, `titulo` 8, `cuerpo` 20 | `sintoma`, `opinion`, `checklist` (LinkedIn) |
| `instagram-v2` | 1080x1350 | `kicker` 4, `titulo` 8, `cuerpo` 16 | `sintoma` |
| `google-v2` | 1200x900 | `kicker` 4, `titulo` 6, `cuerpo` 10 | todos los de Perfil de Empresa |
| `carousel-cover` | 1080x1350 | `kicker` 3, `titulo` 7, `promesa` 10, `total` | `caso`, `mito`, `checklist` (Instagram) |
| `carousel-slide` | 1080x1350 | `slide`, `total`, `titulo` 8, `cuerpo` 24 | los mismos que la portada |
| `carousel-close` | 1080x1350 | `titulo` 6, `cta` 12 | cierre de cualquier carrusel |
| `case-card` | 1080x1350 | `sector` 3, `problema` 12, `solucion` 12, `resultado` 8 | `caso` |
| `testimonial` | 1080x1350 | `cita` 30, `nombre` 4, `empresa` 5 | `testimonio` |
| `big-number` | 1080x1350 | `numero` 7 caracteres, `que_es` 8, `contexto` 16, `fuente` 6 | `cifra` |
| `before-after` | 1080x1350 | `titulo` 6, `antes_1` a `antes_3` 4 cada uno, `despues_1` a `despues_3` 4 cada uno | `antes-despues` |
| `question` | 1080x1350 | `pregunta` 10, `respuesta` 20 | `pregunta-real`, `mito` (fuera de Instagram) |

`<b>` para la palabra en naranja vale en `titulo`, `que_es` y `pregunta`. Una
por pieza.

### Para qué es cada una y cuándo usarla

**`linkedin-v2`.** La imagen por defecto de LinkedIn. Categoría, título
arriba con una línea naranja a la izquierda, un párrafo. Para una idea o un
dato que se explica en dos frases. El argumento largo va en el texto del post.

**`instagram-v2`.** Post de Instagram y Facebook. Categoría arriba, título
grande abajo, donde el pulgar se detiene. Mismo uso que `linkedin-v2`, con
menos cuerpo: en Instagram la imagen se mira, no se lee.

**`google-v2`.** Post del Perfil de Empresa en Google. Se ve chico y al lado
de la competencia: el servicio y el lugar, no un argumento. Todo lo legible
queda dentro de un cuadrado centrado de 900x900 (150 px a cada lado), porque
Google recorta distinto en Búsqueda, Maps y el perfil.
Medida: Google, en su ayuda oficial de fotos del perfil
(https://support.google.com/business/answer/6103862, consultada el
2026-12-06), pide JPG o PNG, entre 10 KB y 5 MB, **720x720 px recomendado** y
250x250 mínimo, y **no indica una proporción para los posts**. Las páginas de
posts (https://support.google.com/business/answer/7662907) tampoco dan
medida. Se mantiene 1200x900 (4:3), que supera el mínimo recomendado, con la
zona segura cuadrada. TODO(verify): probar con un post real cómo recorta
Google en Maps y en Búsqueda.

**`carousel-cover`.** Primer slide de un carrusel. Decide si la gente
desliza: título grande, una promesa y "Desliza" con flecha. Sin cuerpo.
Muestra `1 / {{total}}`.

**`carousel-slide`.** Slides del medio. El número del paso grande en naranja,
un título y un párrafo. Una idea por slide.

**`carousel-close`.** Último slide. Título corto, una frase de cierre (de la
lista de CTA del prompt) y el número de WhatsApp grande en un bloque naranja
con texto oscuro.

**`case-card`.** Un caso real: sector, el problema (cómo estaba antes), lo
que hicimos y el resultado, que es lo que más resalta. Lleva la marca fija
"Caso real", como en el sitio. Solo con un caso de `marketing/facts/cases.md`, y el
resultado solo con una cifra o un hecho que esté ahí.

**`testimonial`.** Una cita textual de un cliente, con nombre y empresa.
**Solo con permiso escrito de esa persona** y solo con testimonios que estén
en `marketing/facts/` o publicados en el sitio. No se edita la cita más allá de
acortarla sin cambiar el sentido.

**`big-number`.** Una cifra con su contexto: el número en JetBrains Mono
naranja, qué es, una frase de contexto y la fuente. `numero` cabe en 7
caracteres ("12M", "500M+", "24/7"); lo que no entre va en `que_es`. La cifra
sale de `marketing/facts/` y `fuente` dice de dónde, en palabras del lector ("Proyecto
de facturación electrónica"), no una ruta de archivo.

**`before-after`.** Un proceso antes y después: tres renglones de antes en
gris y tres de después en blanco sobre tarjeta, con marcadores naranjas.
Para mostrar un cambio de proceso sin cifras, o para responder una objeción
("eso es muy complicado") mostrando cómo queda.

**`question`.** Una pregunta que hace un cliente, en grande, y la respuesta
corta debajo. Etiqueta fija "Nos preguntan". Para preguntas de
`marketing/facts/faq.md` o de conversaciones reales, y para objeciones dichas como
pregunta.

### Contraste (WCAG 2.x)

Calculado con la fórmula de luminancia relativa de WCAG. AA pide 4.5:1 para
texto normal y 3:1 para texto grande.

| Texto | Fondo | Relación | Uso en v2 | AA |
|---|---|---|---|---|
| `#f3f5f9` texto | `#0b0e14` fondo | 17.70:1 | títulos, cuerpo, número del pie | pasa |
| `#99a0b2` secundario | `#0b0e14` fondo | 7.38:1 | etiquetas, ref, "Antes", empresa | pasa |
| `#e8503a` acento | `#0b0e14` fondo | 5.19:1 | kicker, `<b>`, cifra, marcadores | pasa |
| `#f3f5f9` texto | `#131826` superficie | 16.22:1 | tarjetas de resultado y "Después" | pasa |
| `#99a0b2` secundario | `#131826` superficie | 6.77:1 | (disponible) | pasa |
| `#e8503a` acento | `#131826` superficie | 4.75:1 | etiqueta "Resultado", "Después" | pasa |
| `#0b0e14` fondo | `#e8503a` acento | 5.19:1 | "Caso real", bloque de WhatsApp | pasa |
| `#f3f5f9` texto | `#e8503a` acento | 3.41:1 | **no se usa** | falla para texto normal |

Por eso todo lo que va sobre naranja va en el color de fondo, no en blanco.
