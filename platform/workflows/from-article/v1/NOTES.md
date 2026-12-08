# from-article v1

Escrito el 2026-12-05 por el constructor de flujos y prompts.

## Qué hace

La URL de un artículo publicado a una pieza por red que lleva a leerlo.
Mismos pasos que `social-post` (también `metrics`) más `posts` (`site-list`),
que sirve para dos cosas: comprobar que el artículo está publicado (si no, no se escribe nada) y
darle al modelo su título y resumen.

`prompts/sistema.md` y `prompts/revisar.md` son copia de `social-post/v1`: las
reglas de voz, hechos, formato por red y plantillas son las mismas. Se copian
y no se comparten porque cada versión es inmutable y tiene su propio hash.

El destino de cada pieza es la ruta del artículo en `linkTarget`; el modelo
no escribe la URL, la arma el código con UTM y referencia.

## De dónde sale

- `prompts/make-week.md`: las piezas de origen `post` solo si el artículo está
  publicado ("un artículo en una rama no tiene URL viva"), el enlace al final
  en LinkedIn, nunca el artículo completo.
- `prompts/publish-week.md`: "un enlace a un 404 es peor que no publicar".
- `website-data-shuffle/claude/post/distribucion.md`: el mismo día, LinkedIn
  con el argumento en 3 o 4 párrafos y Facebook e Instagram con la idea
  central; nunca el texto completo en LinkedIn; nunca el mismo texto en tres
  redes.
- `strategy/pillars.md`: un artículo da varias piezas (el síntoma, una
  pregunta de su FAQ, el caso, un dato suelto).

## Límite conocido

El modelo solo sabe del artículo lo que traiga `site-list` (título, resumen, y
lo que el conector añada) más el campo `ideas`. No hay paso que lea el cuerpo
del artículo. Por eso el prompt prohíbe atribuirle al artículo lo que no
aparece en los datos. Si `site-list` devolviera también `opening`, `faq` y el
caso de cada post, las piezas saldrían bastante mejores: es lo primero a pedir
para una v2.

## Por qué importa

La revisión de marketing (`docs/reviews/marketing-review-1.md`, 1.4) lo pone
como la demo de M3: 29 artículos publicados casi sin distribución, de 4 a 6
piezas por artículo sin una sola afirmación nueva que verificar.
