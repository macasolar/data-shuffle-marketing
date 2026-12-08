# social-post v1

Escrito el 2026-12-05 por el constructor de flujos y prompts, al pasar el
sistema de `ds` (Python, Claude con herramientas) a la plataforma (una llamada
estructurada por paso, modelo intercambiable, probablemente Gemini).

## Qué hace

Un tema, un hecho o una oferta, y las redes elegidas, a una pieza por red:

1. `facts`: las entradas confirmadas de la base de conocimiento sobre el tema.
   `metrics`: lo que devuelve Metricool (frases de búsqueda del Perfil de
   Empresa en Google, publicaciones recientes), para elegir palabras y no
   repetir.
2. `write`: una sola llamada escribe todas las piezas (`SocialPostsOutput`).
   Juntas a propósito: así el modelo ve las otras redes y no repite el mismo
   párrafo, que es una regla de la voz.
3. `checks`: raya larga, límites de palabras de las plantillas, frases
   prohibidas y citas (ids que existen, confirmados y del mismo cliente).
4. `review`: un modelo más barato busca afirmaciones sin respaldo, fallos de
   voz y, sobre todo, si la pieza haría actuar al lector.
5. `images`: las plantillas de marca a PNG (y la imagen generada, si la pieza
   trae `imagePrompt`).
6. `approve`: una persona aprueba o edita.
7. `proposals`: lo que el borrador propuso para la base de conocimiento queda
   como propuesta, nunca confirmado.
8. `schedule`: a Metricool como borrador o para revisión, nunca en vivo.

## De dónde sale cada regla

- `prompts/make-week.md` del sistema viejo: el formato por red, la regla de
  verificar cada hecho antes de escribir, el enlace al final en LinkedIn, sin
  enlace en el texto de Instagram, nunca el mismo párrafo en dos redes.
- `brand/voice.md`: el síntoma primero, una idea por pieza, sin cierre de
  artículo, la opinión, los ejemplos de "así sí" y "así no".
- `website-data-shuffle/claude/post/voz.md`: la tabla de muletillas y la
  monotonía.
- `brand/templates/README.md` y `ds/check.py`: las plantillas, sus campos, los
  límites de palabras, el `<b>` de acento y el `kicker` como categoría.
- `strategy/pillars.md` y `strategy/audiences.md`: el pilar y la audiencia,
  ahora leídos de la configuración del cliente y no del repo.
- `facts/offers.md` (lo que no se promete nunca) y `facts/cases.md` (real
  contra ilustrativo, clientes nombrados solo con permiso), como reglas
  generales.
- `claude/post/imagenes.md` del sitio: las reglas del prompt de imagen (cámara,
  luz, sin texto ni logos, palabras prohibidas) y el rótulo "Ejemplo
  ilustrativo, datos ficticios.".

## Qué es nuevo respecto al sistema viejo

Casi todo viene de `docs/reviews/marketing-review-1.md` (sección 2):

- **Tres ganchos** por pieza (`hookOptions`, 110 caracteres como máximo, con
  cifra, sistema con nombre, contradicción o costo), y la prueba de cambiar el
  nombre de la empresa y el país.
- **Cierres de una lista cerrada** (`cta`: `diagnostico`, `articulo`,
  `pregunta-diagnostica`, `guardar`). Se acabó "cierre con pregunta abierta",
  que en la práctica daba "¿Y en tu empresa, cómo lo manejan?".
- **Una prueba por pieza**: al menos un hecho citado.
- **Tipos de pieza** (`postType`) para variar.
- **Sin URLs del modelo**: da `linkTarget` (una ruta del sitio) y el código
  arma el enlace con UTM, la referencia y el mensaje de WhatsApp. Instagram ya
  no dice "enlace en la bio".
- **Perfil de Empresa en Google** con una receta: 60 a 120 palabras, un
  servicio, la frase de búsqueda real del perfil, la zona, un hecho, el
  diagnóstico.
- Instagram y Facebook siempre como dos piezas; Facebook con un párrafo más y
  el enlace.
- Hashtags locales y específicos, con lista permitida por cliente.
- **Carrusel de Instagram** con `slides`.
- `altText` por imagen.
- El revisor tiene una lista numerada que falla lo genérico, no solo lo falso.
- `claims` con ids de entrada en vez de `fuentes` con rutas de archivo.

## Qué se dejó fuera, y por qué

- **El reel de Canva.** No hay paso de video en la plataforma.
- **La voz del fundador** (piezas en primera persona desde el perfil de José,
  campo `voice`). Depende de Q9 del cuestionario y de que Metricool conecte
  su perfil personal; el esquema tampoco tiene el campo.
- **Los tags `legal` y `price`.** Servían para decidir qué podía publicarse sin
  José; aquí todo pasa por aprobación humana. La frescura de precios (90 días)
  y datos legales (180 días) sí sigue, en el prompt.
- **La fecha y hora de publicación.** `SocialPostsOutput` no la tiene; la
  decide el paso `schedule`.
- **Las plantillas nuevas** que propone la revisión (portada y cierre de
  carrusel, caso, testimonio, cifra) y los límites de 8 palabras en el
  título: son trabajo de las plantillas. El prompt ya pide 8 palabras o menos
  en el título, aunque el límite que revisa el código siga siendo el de hoy.
