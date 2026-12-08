# blog-article v1

Escrito el 2026-12-05 por el constructor de flujos y prompts, al pasar
`prompts/write-blog-post.md` (un agente con herramientas que trabajaba dentro
del repo del sitio) a pasos de una sola llamada estructurada.

## Qué hace

1. `facts` y `posts` (`site-list`): los hechos y los artículos del sitio
   (publicados y borradores), para enlazar y no repetir.
2. `write` (`ArticleOutput`): el artículo completo desde el brief.
3. `voice` (`ArticleOutput`): la pasada de voz, **como paso aparte**, que es
   lo que pide la guía del sitio: los tics se ven en el texto terminado, no en
   la frase que uno acaba de escribir. No añade hechos.
4. `checks`: raya larga, frases prohibidas y citas. (`word-limits` no aplica:
   es de plantillas.)
5. `review`: hechos, lo que el sitio rechaza (claves del frontmatter, enlaces,
   largos) y si un cliente lo leería y escribiría.
6. `images` (`image-generate`): la cabecera, con el epígrafe "Ejemplo
   ilustrativo, datos ficticios.".
7. `approve`, `proposals` (lo del brief que debería quedar en la base de
   conocimiento) y `propose`: una rama `post/<slug>` con el archivo nuevo y su
   imagen. Nunca se mezcla ni se publica desde aquí: eso es de una persona.

Los campos de entrada son los de `content/_templates/brief.md`, con los
mismos nombres; solo `tema` es obligatorio.

## De dónde sale

- `prompts/write-blog-post.md`: la pregunta concreta del cliente antes de
  escribir, el pilar entre los cuatro de `PILLARS`, no repetir lo publicado,
  el brief como fuente válida solo para este artículo, el campo vacío que no
  se rellena, "lo que no se dice", `nombrar_cliente`, las cuatro reglas del
  caso en orden, los datos de terceros con su enlace, nadie del equipo
  nombrado, los enlaces de ida en el cuerpo con barra final, `draft: false`,
  la pasada de voz, y las 3 a 5 preguntas al final con el campo del brief.
- `website-data-shuffle/claude/como-se-publica-un-post.md`: escribir para
  Panamá sin forzarlo, el orden de la página, la tabla de claves en inglés,
  `title`, `excerpt`, `opening`, `faq`.
- `claude/post/caso-de-cliente.md`: la excepción del artículo explicativo,
  `label` y títulos del caso que dicen algo, `source` con vocabulario fijo.
- `claude/post/cuerpo.md`: largo, títulos que dicen algo, tabla con fuente
  por fila, "Lo que conviene recordar".
- `claude/post/seo.md`: la consulta en cinco sitios, 50 a 60 caracteres de
  título, 150 a 160 de `excerpt`, cada sección abre respondiendo, el título
  que responde una decisión.
- `claude/post/imagenes.md`: las cuatro preguntas, lo que se rechaza por
  genérico, el negocio que funciona hoy, la cola fija del prompt, las palabras
  prohibidas, el nombre del archivo, el alt, el epígrafe.
- `claude/post/voz.md`: la tabla de muletillas, los tics de forma, la
  opinión, lo que un modelo no sabría.
- `src/content.config.ts` del sitio: las claves exactas del frontmatter y del
  caso, que el esquema estricto rechaza si no coinciden.
- `docs/reviews/marketing-review-1.md` (1.6): el campo `intencion`
  (informativa o comercial) para escribir también para quien ya decidió
  comprar.

## Decisiones

- **Lo que sale del brief se cita con `kbEntryIds: ["brief"]`.** El brief no
  está en la base de conocimiento, pero es fuente válida para este artículo.
  El check `citations` tiene que aceptar ese id reservado en este flujo.
- **Esta versión escribe para el esquema del sitio de Data-Shuffle** (Astro,
  claves y pilares de `src/content.config.ts`). Otro tipo de sitio necesita
  otra versión o que el conector describa su esquema.

## Qué se dejó fuera, y por qué

- **Terminar un borrador existente.** El modelo no puede leer su contenido;
  si hay uno del mismo tema, avisa al revisor.
- **Las imágenes reales del brief y las imágenes de las partes del caso.** El
  formulario no sube archivos todavía, y una imagen generada no puede ser la
  prueba de un caso.
- **Abrir la página de una fuente.** Sin herramientas no se puede comprobar
  una URL: un dato de terceros solo entra si está en `facts` o en el brief con
  su URL.
- **`npm run validate`, `check:voz` y mirar la página construida.** Los corre
  el CI del sitio sobre la rama; el revisor del flujo cubre lo que se puede
  ver en el JSON.
- **El resumen para José** del flujo viejo (comandos, rama): el portal muestra
  el trabajo, los pasos y la rama.
