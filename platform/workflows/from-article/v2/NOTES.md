# from-article v2

Escrito el 2026-12-06 en la segunda pasada de la revisión de marketing
(`docs/reviews/marketing-review-2.md`).

## Qué cambia respecto a v1

1. **El modelo recibe lo que dice el artículo.** En v1 solo tenía el título
   (`site-list` devuelve `{type, id, url, title}`, nada más) y un campo libre
   opcional, `ideas`. Con eso, las cuatro piezas salían del título, que es
   justo lo que produce texto genérico. v2 pide en el formulario lo que hace
   falta, copiado del artículo: `sintoma` (obligatorio), `caso`, `preguntas`,
   `opinion`. Son dos minutos de copiar y pegar por artículo y cambian la
   materia prima de cada pieza.
2. **Una idea distinta por red, con tabla.** LinkedIn el argumento, Facebook
   el caso o una pregunta, Instagram un carrusel, Google el servicio. En v1
   la regla era "que las redes no digan lo mismo con otras palabras", sin
   reparto.
3. **Lo que trae el artículo y no está en `facts` se propone.** Un artículo
   publicado es copia aprobada: sus cifras son buenas candidatas a entrada de
   la base de conocimiento. v2 las manda a `kbProposals` en vez de perderlas.
4. **Los enlaces como en `social-post` v2**: `linkTarget: whatsapp` para
   `diagnostico`, `[ENLACE]` en el primer comentario de LinkedIn, Instagram
   sin enlace pegado. `sistema.md` y `revisar.md` son copia de
   `social-post/v2`.
5. **Un borrador se detecta por la ruta** (`/draft/`), que es lo único que la
   lista del sitio permite saber. v1 pedía comprobar "como publicado (no
   borrador)" con un dato que la lista no trae.
6. `kb-retrieve` busca también la oferta y el WhatsApp, hasta 30 entradas. El
   bloque de Metricool ya no va al modelo (solo traía números por `postId`).

## Criterios de la rúbrica a los que apunta

- 2, gancho (15): de 2 a 3, porque los ganchos salen del síntoma del artículo
  y no del título.
- 3, especificidad (15): de 1.5 a 2.5.
- 1, camino a la conversión (20): de 1.5 a 2.5.
- 7, carga del revisor (10): de 2 a 2.5, porque el revisor ve en `input` lo
  que dice el artículo y puede comprobar que la pieza no le atribuye otra
  cosa.

## Qué números dirían que es mejor

- **Clics al artículo por pieza** (Metricool) y **visitas a la ruta del
  artículo con `utm_campaign=from-article`**.
- **Contactos cuyo `ref` sale de una pieza de este flujo** (`dsm_leads`), por
  cada 1,000 impresiones.
- Tasa de aprobación sin cambios y tasa de rechazo
  (`GET /api/workflows/from-article/stats`): con material real, el revisor
  debería editar menos.
- Propuestas a la base de conocimiento confirmadas por artículo: mide si el
  paso 3 sirve.

## Lo que sigue sin resolver (necesita código)

- `site-list` (o un `site-get`) debería traer el `excerpt`, `opening`, `faq`,
  `case` y `service` del artículo. Con eso los campos nuevos del formulario
  sobran y el flujo vuelve a pedir solo la URL.
