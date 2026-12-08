# from-article v3

Escrito el 2026-12-06 en la tercera pasada de la revisión de marketing
(`docs/reviews/marketing-review-3.md`). Parte de v2. `sistema.md` y
`revisar.md` son copia de `social-post/v3`.

## Qué cambia respecto a v2

1. **Una plantilla por red, ligada a la idea**: LinkedIn con `case-card` si el
   artículo tiene un caso real en `facts` (si no, `linkedin-v2`), Facebook con
   `question` o `before-after`, Instagram con `carousel` (portada, páginas y
   cierre con el WhatsApp grande), Google con `google-v2`. Una cifra citada
   del artículo puede ir en `big-number`. Así las cuatro piezas de un mismo
   artículo no se ven iguales en el feed.
2. **`[ENLACE]` y `[REF]`** como en `social-post` v3: Instagram cierra con el
   número (por `[ENLACE]`) y "menciona el código [REF]".
3. **Metricool vuelve al modelo**: si una pieza anterior ya llevó a este
   artículo (`linkTarget` igual a su ruta), la nueva cambia de ángulo y de
   tipo; la pieza de Google usa `gbpSearchKeywords` y solo si viene vacío el
   campo `busqueda`.
4. El check `link-consistency` en el paso `checks`; `metrics-fetch` a 90 días.

## Lo que no cambia

El formulario sigue pidiendo lo que dice el artículo (`sintoma`, `caso`,
`preguntas`, `opinion`), porque `site-list` todavía devuelve solo ruta y
título. Cuando el conector traiga `opening`, `faq` y `case`, una v4 puede
pedir solo la URL.

## Criterios de la rúbrica a los que apunta

- 1, camino a la conversión (20): de 2.5 a 3.
- 5, formato por red (10): de 2.5 a 3.
- 4, prueba (15): de 2.5 a 3 cuando el caso es real (la prueba va en la
  imagen).

## Qué números dirían que es mejor

- **Visitas al artículo con `utm_campaign=from-article-v3`** contra `-v2`, y
  clics por pieza (Metricool).
- **Contactos con `ref` de este flujo por cada 1,000 impresiones**
  (`GET /results`), con Instagram aparte: en v2 no era atribuible.
- **Guardados e interacciones de los carruseles** frente a las imágenes
  sueltas, si Metricool los expone.
- Tasa de aprobación sin cambios (`GET /api/workflows/from-article/stats`).
