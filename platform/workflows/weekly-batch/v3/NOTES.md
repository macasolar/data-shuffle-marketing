# weekly-batch v3

Escrito el 2026-12-06 en la tercera pasada de la revisión de marketing
(`docs/reviews/marketing-review-3.md`). Parte de v2. `sistema.md` y
`revisar.md` son copia de `social-post/v3`.

## Qué cambia respecto a v2

1. **El plan aprende de lo publicado.** `metrics-fetch` (90 días) trae cada
   pieza con su tipo, cierre, destino, clics y contactos. El plan: no repite
   en una red un artículo que salió ahí en las últimas 8 semanas; le da al
   menos un slot a la combinación de red, tipo y cierre que trajo contactos;
   no repite esa semana una que tuvo impresiones y cero clics dos veces. Con
   menos de 5 piezas o clics vacíos, no concluye nada. `recientes` y
   `busquedas` quedan solo para cuando Metricool viene vacío.
2. **`postType` y `cta` en su campo** del slot, no como prefijo de `topic`.
3. **El tipo se elige con su prueba**, porque decide la plantilla: `caso` solo
   con un caso real, `testimonio` solo con permiso, `cifra` solo con una
   cifra publicada. Al menos una pieza de prueba visible y un carrusel de
   Instagram por semana, si `facts` lo permite. Si al escribir falta la
   prueba, la pieza baja a `linkedin-v2` o `instagram-v2` y se avisa.
4. **Las plantillas v2** y los marcadores `[ENLACE]` y `[REF]`, como en
   `social-post` v3.
5. La pieza de Google usa la frase de `gbpSearchKeywords` de más impresiones
   que ninguna pieza haya usado.
6. Checks con `link-consistency`.

## Criterios de la rúbrica a los que apunta

- 1, camino a la conversión (20): de 2.5 a 3.
- 3, especificidad (15): de 2.5 a 3 con las frases de Metricool.
- 5, formato por red (10): de 2.5 a 3 (la cuadrícula de la semana deja de
  ser ocho veces la misma tarjeta).
- 7, carga del revisor (10): se queda en 2.5 (ocho piezas de una vez).

## Qué números dirían que es mejor

Con 4 semanas por versión (`utm_campaign` `weekly-batch-v2` contra `-v3`):

- **Contactos por semana** y por cada 1,000 impresiones (`GET /results`).
- **Clics por semana** en LinkedIn, Facebook y Google, y clics a sitio,
  llamadas y mensajes del perfil de Google.
- **Contactos por plantilla y por tipo** en la semana: si las piezas de
  prueba visible (`case-card`, `big-number`, `testimonial`) traen más que las
  genéricas, la regla 6 se refuerza en una v4.
- **Repeticiones**: artículos repetidos en la misma red dentro de 8 semanas,
  que tendrían que ser cero.
- Tasa de aprobación sin cambios (`GET /api/workflows/weekly-batch/stats`).
