# social-post v2

Escrito el 2026-12-06 en la segunda pasada de la revisión de marketing
(`docs/reviews/marketing-review-2.md`). Parte de v1 y cambia solo lo que
impedía que una pieza trajera un cliente que se pudiera contar.

## Qué cambia respecto a v1

1. **El enlace de WhatsApp llega de verdad.** v1 decía: "Si el cierre es
   `diagnostico` y no hay página que aporte, déjalo vacío: el código pone el
   enlace de WhatsApp". El código (`back/src/engine/links.ts`) no hace eso:
   con `linkTarget` vacío la pieza sale **sin ningún enlace**, y el de
   WhatsApp solo se arma con `linkTarget: "whatsapp"`. v2 lo pide así para
   `diagnostico` y `pregunta-diagnostica` en LinkedIn, Facebook y Google, con
   una tabla red por red en `escribir.md`.
2. **El marcador `[ENLACE]`.** El código pone el enlace donde está `[ENLACE]`,
   y en el primer comentario solo si el comentario lo trae. v1 pedía un
   `firstComment` "sin URL" que anuncia el enlace: salía publicado sin él. v2
   explica el marcador y el revisor lo falla (puntos 16a a 16d, `high`).
3. **Instagram sin enlace pegado.** Un enlace en el texto de Instagram no se
   puede tocar. v2 deja `linkTarget` vacío ahí y pone el número de WhatsApp de
   `facts` en el texto y en la imagen.
4. **El `cta` de la imagen lleva el número**, no "Escríbenos por WhatsApp", que
   en una imagen no se puede tocar.
5. **La frase de búsqueda de Google, honesta.** v1 la buscaba en el bloque de
   Metricool, pero `metrics-fetch` solo devuelve números por publicación
   (`postId`, red, clics, impresiones, interacciones), sin frases ni texto. v2
   la toma de un campo nuevo del formulario (`busqueda`) o de la
   configuración de la empresa, y si no hay, lo pregunta.
6. **El bloque de Metricool ya no va al modelo**: no le servía de nada y
   gastaba tokens. El paso `metrics` se queda por su efecto (guarda los clics
   para `/results`).
7. **`kb-retrieve` busca también la oferta y el contacto** (`diagnóstico
   gratis WhatsApp contacto`, hasta 30 entradas). En v1 la consulta era solo
   el tema, y el cierre `diagnostico` exige citar una entrada que muchas veces
   no llegaba.

## Criterios de la rúbrica a los que apunta

- 1, camino a la conversión (20): de 1 a 2.5.
- 3, especificidad y búsqueda en Panamá (15): de 2 a 2.5.
- 5, formato por red (10): de 2 a 2.5.
- 7, carga del revisor (10): de 2 a 2.5 (menos piezas que salen rotas sin que
  nadie lo note).

## Qué números dirían que es mejor

Con al menos 12 piezas por versión, en 4 semanas:

- **Contactos con `ref` por cada 1,000 impresiones** (`dsm_leads` contra las
  impresiones de Metricool de esas piezas). En v1 debería ser casi cero por
  construcción, porque casi ninguna pieza llevaba un enlace atribuible.
- **Clics por pieza** en LinkedIn, Facebook y Google (Metricool), y clics a
  sitio, llamadas y mensajes del Perfil de Empresa en Google.
- **Porcentaje de piezas con enlace** en el texto final (`finalText` del
  artefacto): tendría que ser 100 % fuera de Instagram.
- Tasa de aprobación sin cambios en `GET /api/workflows/social-post/stats`.

## Lo que sigue sin resolver (necesita código)

- Instagram no tiene forma de atribuir: hace falta un marcador `[REF]` que el
  código cambie por el código de la pieza ("menciona K7Q2 al escribirnos").
- Las frases de búsqueda del perfil de Google tienen que venir de Metricool en
  `metrics-fetch` (o en la configuración), no del usuario.
