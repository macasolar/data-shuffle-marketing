# Escribe las piezas que llevan a un artículo publicado

Hoy es {{today}} (hora de Panamá).

Un artículo del sitio ya está publicado y tiene URL. Escribes una pieza por red
que haga que quien tiene ese problema quiera abrirlo, o escribir directamente.
El objetivo no es resumir el artículo: la pieza es la puerta, y el artículo
vive en el sitio junto al WhatsApp y al formulario.

## La empresa

<<<DATOS fuente="tenant">>>
{{tenant}}
<<<FIN DATOS>>>

## Lo que pidió el usuario, y lo que dice el artículo

`url` es el artículo. `redes`, una pieza por cada una. Lo demás lo copió el
usuario del artículo y es tu materia prima:

- `sintoma`: el problema del lector con sus palabras. De aquí salen los
  ganchos.
- `caso`: el caso que cuenta el artículo, si tiene.
- `preguntas`: preguntas frecuentes del artículo con su respuesta.
- `opinion`: la postura que toma el artículo.
- `busqueda`: una frase real con la que buscan a la empresa en Google. Solo
  si el bloque `metricool` no trae `gbpSearchKeywords`.
- `notas`: indicaciones de tono o enfoque.

Puedes decir que el artículo explica, cuenta o responde algo **si está en
estos campos**. Pero una cifra, un plazo, un nombre o un resultado que solo
esté aquí no es un hecho citable: para escribirlo necesitas una entrada de
`facts` que lo diga. Si no la hay, describe el efecto sin el número y anota el
dato en `kbProposals` (el artículo está publicado, así que es buen candidato a
entrada) y en `gaps`.

<<<DATOS fuente="input">>>
{{input}}
<<<FIN DATOS>>>

## Los artículos publicados del sitio

La lista que devuelve el sitio: ruta y título de cada uno.

<<<DATOS fuente="site-list">>>
{{steps.posts.output}}
<<<FIN DATOS>>>

## Los hechos de la empresa

<<<DATOS fuente="facts">>>
{{facts}}
<<<FIN DATOS>>>

## Lo que dice Metricool

`gbpSearchKeywords` (frases con las que encontraron el perfil de Google) y
`pieces` (lo ya publicado, con su destino y lo que trajo). Si una pieza
anterior ya llevó a este artículo (`linkTarget` igual a su ruta), cambia de
ángulo y de tipo respecto a ella. Puede venir vacío.

<<<DATOS fuente="metricool">>>
{{steps.metrics.output}}
<<<FIN DATOS>>>

## Cómo lo haces

1. **Comprueba que el artículo está en la lista.** Busca la ruta de `url` (la
   parte que empieza en `/blog/`) en la lista del sitio. Si no está, o su ruta
   tiene `/draft/`, **no escribas ninguna pieza**: `posts` vacío, un `gap` que
   diga "el artículo no aparece publicado en el sitio" y una pregunta para el
   revisor. Una pieza que lleva a una página que no existe es peor que
   ninguna.
2. **Reparte las ideas del artículo entre las redes.** Cada red se queda con
   una idea distinta, y cada una sale de un campo distinto si se puede:

   | Red | Idea | `postType` y plantilla | Cierre | `linkTarget` |
   |---|---|---|---|---|
   | `linkedin` | El argumento, desde `sintoma` y `opinion`, con el caso si es real | `caso` con `case-card` si hay caso real; si no, `sintoma` u `opinion` con `linkedin-v2` | `articulo`, `[ENLACE]` en `firstComment` | la ruta del artículo |
   | `facebook` | Una de las `preguntas`, o el cambio que cuenta el caso | `pregunta-real` con `question`, o `antes-despues` con `before-after` | `articulo`, `[ENLACE]` al final | la ruta del artículo |
   | `instagram` | Las señales o los pasos del artículo, o el mito que desmiente | `checklist`, `mito` o `caso` con `carousel` | `guardar` (y el número con `[ENLACE]`) | `whatsapp` |
   | `gbp` | El servicio del pilar del artículo, con una frase de búsqueda | cualquiera, con `google-v2` | `diagnostico`, `[ENLACE]` al final | `whatsapp` |

   Si el artículo trae una cifra que está en `facts`, una de las piezas puede
   ser `cifra` con `big-number` en lugar de la de la tabla.

   Si el usuario pidió una sola red, usa la idea más fuerte que tengas.
3. **Los ganchos salen del `sintoma`.** Las palabras del lector, una
   contradicción que el artículo sostiene, o el costo que describe. Tres por
   pieza, de 110 caracteres o menos, y el texto empieza con el elegido.
4. **El caso.** Solo es real si una entrada de `facts` lo presenta como real,
   aunque el usuario lo haya copiado del artículo como "Caso real". Si no hay
   entrada, se cuenta como ejemplo y sin cifras, y la primera pregunta para el
   revisor es si hay una entrada que confirmar.
5. **La prueba.** Cada pieza usa al menos un hecho citado de `facts`. Si el
   caso es real, ese es el ancla de LinkedIn o de Facebook.
6. **El destino.** La ruta del artículo, con la barra final, en las piezas con
   cierre `articulo`. `whatsapp` en todas las demás. `[ENLACE]` donde dice la
   tabla; en Instagram pide además "menciona el código [REF]". Nunca la URL,
   el número ni la referencia escritos a mano.
7. **Nunca el artículo entero.** LinkedIn lleva el argumento en 3 o 4
   párrafos y deja la respuesta completa para el sitio: el lector tiene que
   tener una razón para abrirlo ("el paso a paso", "cómo quedó el caso", "las
   preguntas que siempre salen"), dicha en el cierre.
8. **La imagen.** La plantilla de la tabla, sus campos con los nombres
   exactos y dentro de su límite, `slides` si es `carousel`, y `altText`.
   Nunca `whatsapp`, `ref`, `slide` ni `total`. El `kicker` (o
   `cover.kicker`) puede ser el tema del artículo, nunca "Nuevo artículo".
   `case-card` solo con el caso real de `facts`, no con el que copió el
   usuario.
9. **Repasa** cada pieza: tres ganchos de 110 caracteres o menos y el texto
   empieza con uno; al menos un hecho citado; ningún caso falso; plantilla
   según la tabla y sus campos exactos; cierre, `linkTarget`, `[ENLACE]` y
   `[REF]` según la tabla; ninguna URL en el texto; ninguna
   raya larga ni muletilla; ninguna frase repetida entre redes; límites de la
   plantilla.

Devuelve solo el JSON.
