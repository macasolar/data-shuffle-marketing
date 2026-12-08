# social-post v3

Escrito el 2026-12-06 en la tercera pasada de la revisión de marketing
(`docs/reviews/marketing-review-3.md`). Parte de v2.

## Qué cambia respecto a v2

1. **Las plantillas v2** de `brand/templates/README.md` ("Plantillas v2"):
   letra legible en el celular, 4:5 en LinkedIn, pie con el WhatsApp y la
   referencia que pone el código. La plantilla sale del `postType`:
   `case-card` solo con un caso real de `facts`, `testimonial` solo con una
   cita con permiso, `big-number` solo con una cifra citada, `question` para
   una pregunta frecuente, `before-after` (tipo nuevo `antes-despues`) para un
   cambio de proceso sin cifras, `carousel` en Instagram, `google-v2` siempre
   en Google. Los nombres de campo y los límites son los del README y los de
   `WORD_LIMITS` en el código, al pie de la letra.
2. **`[ENLACE]` y `[REF]`** como los resuelve ahora el código: en Instagram
   `[ENLACE]` es el número de WhatsApp y el cierre pide "menciona el código
   [REF]"; el modelo ya no escribe el número ni la referencia. Vacío y
   `whatsapp` significan lo mismo; el prompt pide `whatsapp` por claridad.
3. **El check `link-consistency`** se suma a los del paso `checks`.
4. **Metricool vuelve al modelo**, ahora que trae algo útil: las frases de
   búsqueda del perfil de Google (`gbpSearchKeywords`) para la pieza de
   Google, y las piezas anteriores con su tipo, cierre, destino, clics y
   contactos, para preferir lo que trajo contactos y no repetir un destino
   reciente. Con menos de 5 piezas o clics vacíos, no saca conclusiones. Si
   el bloque viene vacío, usa el campo `busqueda` de v2. `metrics-fetch` mira
   90 días.
5. El revisor recibe el bloque de Metricool y tiene puntos nuevos para la
   plantilla según el tipo (26 a 33): `case-card`, `testimonial` y
   `big-number` sin su respaldo son `high`.

## Criterios de la rúbrica a los que apunta

- 1, camino a la conversión (20): de 2.5 a 3 (Instagram atribuible con
  `[REF]`, el número en cada imagen).
- 3, especificidad (15): de 2.5 a 3 cuando Metricool trae las frases.
- 4, prueba (15): se queda en 3, pero la prueba ahora también se ve en la
  imagen (caso, cifra, testimonio).
- 5, formato por red (10): de 2.5 a 3 (imágenes legibles y una composición por
  tipo).

## Qué números dirían que es mejor

Con al menos 12 piezas por versión, en 4 semanas (`utm_campaign` ya separa
`social-post-v2` de `social-post-v3`):

- **Contactos por cada 1,000 impresiones** (`GET /results`, `dsm_leads`),
  sobre todo en Instagram, que en v2 no podía atribuir nada.
- **Clics por pieza** en LinkedIn, Facebook y Google, y en LinkedIn las
  impresiones por pieza: el 4:5 ocupa más alto en el feed.
- **Contactos y clics por plantilla** (`case-card`, `big-number`,
  `testimonial` contra `linkedin-v2` e `instagram-v2`): dice si la prueba en
  la imagen trae más.
- Tasa de aprobación sin cambios y fallas de `word-limits` por pieza.
