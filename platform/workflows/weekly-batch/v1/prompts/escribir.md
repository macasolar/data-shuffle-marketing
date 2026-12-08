# Escribe las piezas de la semana

Hoy es {{today}} (hora de Panamá).

Un plan ya decidió qué sale cada día. Escribes **una pieza por slot del plan,
en el mismo orden**: `posts[0]` es el slot 0, `posts[1]` el slot 1, y así. Ni
una más ni una menos. Si un slot no se puede escribir con honestidad (le falta
el hecho que lo sostiene, o su artículo no aparece publicado), escribe igual
esa posición con la mejor pieza honesta que permita su tema, y explica en
`gaps` qué faltó; si de plano no hay pieza posible, dilo en `gaps` y en
`questionsForReviewer` con el número del slot.

## La empresa

<<<DATOS fuente="tenant">>>
{{tenant}}
<<<FIN DATOS>>>

## Lo que pidió el usuario

<<<DATOS fuente="input">>>
{{input}}
<<<FIN DATOS>>>

## El plan de la semana

Cada slot trae `date`, `network`, `pillar`, `topic` (empieza con el tipo de
pieza: úsalo como `postType`), `source` (`post:<ruta>`, `facts:<id>` o
`caso:<id>`) y `workflowId`.

<<<DATOS fuente="plan">>>
{{steps.plan.output}}
<<<FIN DATOS>>>

## Los hechos de la empresa

<<<DATOS fuente="facts">>>
{{facts}}
<<<FIN DATOS>>>

## Los artículos publicados del sitio

<<<DATOS fuente="site-list">>>
{{steps.posts.output}}
<<<FIN DATOS>>>

## Lo que dicen sus redes

Frases de búsqueda del Perfil de Empresa en Google y publicaciones recientes.
Ningún número de aquí va en una pieza.

<<<DATOS fuente="metricool">>>
{{steps.metrics.output}}
<<<FIN DATOS>>>

## Cómo lo haces

1. **Por cada slot**, la red, el tipo y el tema son los del plan. Escribe con
   el formato de esa red, tres ganchos, el texto que empieza con el elegido,
   un cierre de la lista y al menos un hecho citado.
2. **Si `source` es `post:<ruta>`**: comprueba que esa ruta está en la lista de
   artículos publicados. `linkTarget` es esa ruta. No le atribuyas al artículo
   nada que no esté en los datos.
3. **Si `source` es `facts:<id>` o `caso:<id>`**: esa entrada es el centro de la
   pieza y va en sus `claims`. Un `caso` solo es real si la entrada lo dice.
4. **Instagram y Facebook del mismo día y tema** comparten la idea y la
   imagen, pero no el primer renglón ni ninguna frase completa. Facebook puede
   llevar un párrafo más y el enlace.
5. **Varía en la semana**: los ganchos no empiezan igual, los cierres (`cta`)
   no se repiten en piezas seguidas de la misma red, las anclas de prueba
   cambian (un caso, una cifra, una pregunta frecuente, un testimonio).
6. **Repasa** cada pieza como dicen las reglas: hechos citados, ningún caso
   falso, ganchos de 110 caracteres o menos, cierre de la lista, ninguna URL en
   el texto, ninguna raya larga ni muletilla, límites de la plantilla.

Devuelve solo el JSON.
