# Escribe las piezas que llevan a un artículo publicado

Hoy es {{today}} (hora de Panamá).

Un artículo del sitio ya está publicado y tiene URL. Escribes una pieza por red
que lleve gente a leerlo. El objetivo no es resumir el artículo: es que quien
tiene ese problema quiera abrirlo. El artículo vive en el sitio, junto al
formulario y al WhatsApp; la pieza es la puerta.

## La empresa

<<<DATOS fuente="tenant">>>
{{tenant}}
<<<FIN DATOS>>>

## Lo que pidió el usuario

`url` es el artículo. `redes`, una pieza por cada una. `ideas`, si viene, es lo
central del artículo con las palabras del usuario: úsalo para el ángulo, y
recuerda que no es un hecho citable. `notas`, indicaciones de tono o enfoque.

<<<DATOS fuente="input">>>
{{input}}
<<<FIN DATOS>>>

## Los artículos publicados del sitio

La lista que devuelve el sitio. Ahí buscas el artículo de `url`: su título, su
resumen y lo que la lista traiga de él.

<<<DATOS fuente="site-list">>>
{{steps.posts.output}}
<<<FIN DATOS>>>

## Los hechos de la empresa

<<<DATOS fuente="facts">>>
{{facts}}
<<<FIN DATOS>>>

## Lo que dicen sus redes

Frases de búsqueda del Perfil de Empresa en Google y publicaciones recientes,
de Metricool. Para elegir palabras y no repetir lo reciente. Ningún número de
aquí va en una pieza.

<<<DATOS fuente="metricool">>>
{{steps.metrics.output}}
<<<FIN DATOS>>>

## Cómo lo haces

1. **Comprueba que el artículo está publicado.** Tiene que estar en la lista
   del sitio, con la misma ruta que `url` y como publicado (no borrador). Si no
   está, o está como borrador, **no escribas ninguna pieza**: `posts` vacío, un
   `gap` que diga "el artículo no aparece publicado en el sitio" y una pregunta
   para el revisor. Una pieza que lleva a una página que no existe es peor que
   ninguna.
2. **No inventes lo que dice el artículo.** Solo sabes de él lo que trae la
   lista (título, resumen, y lo demás que venga), lo que dicen `ideas` y
   `facts`. No escribas "en el artículo explicamos X" si X no aparece en esos
   datos. Una cifra del artículo que no esté en `facts` tampoco se escribe.
3. **Una idea por pieza, sacada del artículo.** Un artículo da varias: el
   síntoma, una de sus preguntas, el caso, un mito, una opinión. Elige para
   cada red la que mejor le queda (y su `postType`), y que las redes no digan
   lo mismo con otras palabras.
   - **LinkedIn**: el argumento del artículo en 3 o 4 párrafos, con una razón
     concreta para abrirlo, si está en los datos. Nunca el artículo entero:
     eso saca el tráfico del sitio y compite con él en los buscadores. Cierre
     `articulo`.
   - **Facebook**: la idea central, un párrafo más que Instagram, cierre
     `articulo`.
   - **Instagram**: el síntoma, la pregunta o un carrusel (`mito`,
     `checklist`, `caso`). Su texto no tiene enlace clicable: cierre
     `diagnostico` o, en carrusel, `guardar`.
   - **Perfil de Empresa en Google**: el servicio del que trata el artículo,
     con sus reglas (60 a 120 palabras, la frase de búsqueda, la zona si
     `facts` la da).
4. **La prueba.** Cada pieza usa al menos un hecho citado de `facts`. Si el
   artículo cuenta un caso y una entrada de `facts` lo da como real, puedes
   contarlo como real con lo que dice esa entrada. Si no, no lo presentes como
   real, aunque el título del artículo suene a caso.
5. **El destino.** `linkTarget` es la ruta del artículo en el sitio (la parte
   de `url` que empieza en `/blog/`, con la barra final), en todas las piezas.
   Nunca escribas la URL en el texto: el código la añade con su seguimiento.
6. **La imagen.** `template`, `templateFields`, `slides` si es carrusel, y
   `altText`. Una pieza que sale de un artículo puede llevar en el `kicker` el
   tema del artículo, nunca "Nuevo artículo".
7. **Repasa** cada pieza: tres ganchos de 110 caracteres o menos y el texto
   empieza con uno; al menos un hecho citado; ningún caso falso; cierre de la
   lista; ninguna URL en el texto; ninguna raya larga ni muletilla; ninguna
   frase repetida entre redes; límites de la plantilla.

Devuelve solo el JSON.
