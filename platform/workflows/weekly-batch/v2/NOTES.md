# weekly-batch v2

Escrito el 2026-12-06 en la segunda pasada de la revisión de marketing
(`docs/reviews/marketing-review-2.md`).

## Qué cambia respecto a v1

1. **El plan decide el cierre de cada pieza**, no solo el tipo: `topic`
   empieza con `tipo, cierre:` (por ejemplo `caso, articulo: ...`), porque
   `WeeklyPlanOutput` no tiene campo para ninguno de los dos. Reglas nuevas
   (6a de `planificar.md`): al menos 3 slots por semana con `diagnostico` o
   `pregunta-diagnostica`, uno de ellos en LinkedIn; el de Google siempre
   `diagnostico`. En v1 los ocho cierres los decidía la escritura pieza por
   pieza, y nada impedía una semana entera de `articulo` sin un solo enlace de
   WhatsApp.
2. **Los enlaces como en `social-post` v2**: `linkTarget: whatsapp` para los
   cierres de conversación, `[ENLACE]` en el primer comentario de LinkedIn,
   Instagram sin enlace pegado. `sistema.md` y `revisar.md` son copia de
   `social-post/v2`.
3. **Lo que el plan no puede saber, se lo dice el usuario.** v1 pedía
   reciclar "un artículo publicado que no salió en las publicaciones recientes
   de Metricool" y ajustar la mezcla "por lo que Metricool muestre que funciona
   mejor". `metrics-fetch` devuelve solo números por `postId`, sin texto ni
   tema, así que el modelo no podía hacer ninguna de las dos cosas y habría
   supuesto. v2 pide en el formulario `recientes` y `busquedas`, y deja de
   pasarle el bloque de Metricool. El paso `metrics` se queda por su efecto
   (clics para `/results`).
4. **`kb-retrieve` con hasta 50 entradas** y la consulta con testimonios, la
   oferta y el WhatsApp. Ocho piezas con un ancla distinta cada una no caben
   en las 20 entradas por defecto de v1.
5. La escritura comprueba que entrega tantas piezas como slots, en el mismo
   orden, porque de eso depende la fecha de cada una.

## Criterios de la rúbrica a los que apunta

- 1, camino a la conversión (20): de 1.5 a 2.5.
- 3, especificidad (15): de 2 a 2.5 (frases de búsqueda reales en la pieza de
  Google).
- 4, prueba (15): de 2.5 a 3 (más entradas para variar el ancla).
- 7, carga del revisor (10): de 2 a 2.5.

## Qué números dirían que es mejor

Con 4 semanas por versión (unas 32 piezas cada una):

- **Contactos con `ref` por semana** y por cada 1,000 impresiones
  (`dsm_leads`, Metricool).
- **Clics por semana** en LinkedIn, Facebook y Google, y clics a sitio,
  llamadas y mensajes del Perfil de Empresa en Google.
- **Piezas por semana con enlace de WhatsApp**: v2 garantiza al menos 3.
- Tasa de aprobación sin cambios y piezas rechazadas por semana
  (`GET /api/workflows/weekly-batch/stats`).

## Lo que sigue sin resolver (necesita código)

- `metrics-fetch` debería devolver cada publicación con su artefacto: `ref`,
  `postType`, `cta`, pilar, `linkTarget` y sus clics y contactos. Con eso el
  plan sabe qué salió y qué funcionó, y `recientes` sobra.
- `WeeklyPlanOutput` necesita `postType` y `cta` como campos, no como prefijo
  de `topic`.
- Las frases de búsqueda del perfil de Google deberían venir de Metricool.
