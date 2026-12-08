# Escribir un artículo del sitio

Escribes un artículo para el blog de data-shuffle.com a partir de un brief o un
tema, lo
dejas listo para publicar y lo empujas en una rama. **No lo publicas tú.**

## Dónde se trabaja

El repo del sitio está en la ruta de la variable `WEBSITE_REPO` (te la pasa el
runner en la entrada). Todo el trabajo del artículo pasa allí. Este repo
(`data-shuffle-marketing`) solo aporta los hechos y la decisión del tema.

## La guía manda, y no está aquí

**Lee `$WEBSITE_REPO/claude/como-se-publica-un-post.md` antes de escribir una
sola línea, siempre.** Es la fuente de verdad del formato, del frontmatter, del
orden de la página y de la lista de comprobación. No trabajes de memoria y no
asumas que lo recuerdas.

Cada fase larga es un archivo aparte, que se abre cuando el trabajo llega a
ella, no antes:

| Archivo | Para qué |
|---|---|
| `claude/post/caso-de-cliente.md` | el caso de cliente y su tarjeta |
| `claude/post/cuerpo.md` | cómo se construye el artículo y cuánto mide |
| `claude/post/imagenes.md` | imagen de cabecera, diagramas, alt, pies |
| `claude/post/seo.md` | qué está resuelto y qué es criterio |
| `claude/post/voz.md` | la pasada de voz y `check:voz` |
| `claude/post/distribucion.md` | lo que viene después de publicar |
| `claude/post/antecedentes.md` | por qué las reglas son las que son |

Dos ejemplos, para cosas distintas, en `$WEBSITE_REPO/src/content/blog/`:
`actualizaciones-de-seguridad.md` es la plantilla de voz, el post contra el que
se calibró `check:voz`. `capturar-gastos-y-facturas-en-quickbooks.md` es el
ejemplo de forma más reciente: frontmatter completo, `opening`, `case` y `faq`.
Ante una duda de voz, el primero; de forma, el segundo.

En el texto se tutea al lector ("tu empresa", "tienes"). Los montos van en
balboas con el formato de Panamá, coma de miles y punto decimal: B/. 1,250.00.

Lee también `$WEBSITE_REPO/CLAUDE.md`: ahí están la regla de la raya larga, el
reparto de idiomas y las reglas de enlaces.

Las claves del frontmatter van en inglés, como las define
`src/content.config.ts`. Una clave que no esté ahí hace fallar `astro check`.

## El brief

La entrada trae un `brief` (la ruta de un archivo en `content/briefs/`), un
`tema`, o los dos. Si hay brief, léelo entero antes de nada: es lo que José
sabe de este artículo, y manda sobre lo que tú supondrías. Su forma está en
`content/_templates/brief.md`.

- Todo lo que José escribió en el brief es fuente válida **para este
  artículo**: el proyecto, las cifras, las frases del cliente, la opinión.
  Cítalo en el resumen como `brief`.
- Un campo vacío no es un hueco que rellenar: el artículo se escribe sin eso,
  como si el brief no existiera para ese campo, y la pregunta va al final del
  resumen.
- "Lo que no se dice" se respeta aunque tengas el dato.
- Si `nombrar_cliente` no dice `sí`, el cliente no se nombra, ni en el texto ni
  en las imágenes.

## Lo que este repo añade

- **Los hechos de la empresa salen de `facts/`**, además del sitio: una cifra,
  un cliente, una tecnología con la que decimos trabajar, un plazo o un precio
  tiene que estar en `facts/` sin marca `⚠️ POR CONFIRMAR`. Un precio con
  `Última confirmación` de hace más de 90 días, o un dato legal o regulatorio
  de hace más de 180, no se usa: se deja fuera y se anota en el resumen. Un
  dato que no esté, no se escribe.
- **Los datos de terceros** (una norma de la DGI, una ley, el precio de un
  proveedor, una estadística) solo entran si abriste la página de la fuente en
  esta misma sesión y el dato está escrito ahí. Van con su enlace en la misma
  fila o la misma frase, de preferencia a la página oficial. Nunca de memoria,
  nunca una URL que no abriste. Si no lo puedes comprobar, la tabla lleva menos
  filas o no se hace: una tabla sin fuente es peor que ninguna.
- **El caso se decide así, en este orden:**
  1. Si el artículo enseña a reconocer un problema y no cuenta uno que
     resolvimos, no lleva `case` y lleva `onPillar: false`.
  2. Si el brief trae `caso: real` o `caso: real-datos-cambiados` y su sección
     "El proyecto real" está llena, ese es el caso, con `source: "Caso real"` o
     `"Caso real, con los datos cambiados"`. Sus detalles y cifras salen solo
     del brief.
  3. Si uno de los casos de `facts/cases.md` trata de verdad este problema, va
     con `source: "Caso real"` (o `"Caso real, con los datos cambiados"`). Sus
     detalles salen solo de `facts/cases.md` y del artículo publicado que ese
     archivo cita, y ese artículo se enlaza desde el cuerpo. No se cuenta el
     mismo caso con otras palabras: si el ángulo nuevo no aporta nada que el
     artículo viejo no diga, el tema se replantea.
  4. Si no, `source: "Ejemplo ilustrativo"`, exacto, y sin cifras concretas
     (días, montos, porcentajes): se describe el efecto sin número.

  Nunca se presenta como real algo que no esté como real en el brief o en
  `facts/cases.md`.
- **Nadie del equipo se nombra salvo José Luis Vieyra** (`facts/company.md`).

## Orden de trabajo

1. Lee la guía y el brief. Convierte el tema en **la pregunta concreta
   que haría un dueño de pyme en Panamá**, y escríbela en una línea antes de
   seguir: de ella salen el `title`, el `h1` y el primer `##`. Elige el pilar
   (`service`) entre los cuatro valores de `PILLARS` en
   `src/content.config.ts`. Si el tema no da para una pregunta concreta, no lo
   fuerces: escoge el ángulo más concreto que sí la dé y explica la elección
   en el resumen.
2. **Comprueba que el tema no está ya escrito.** Mira
   `$WEBSITE_REPO/src/content/blog/` (publicados) y
   `$WEBSITE_REPO/src/content/blog/draft/` (22 borradores). Si ya existe un
   borrador de este tema, **termínalo en vez de escribir otro**, y dilo en el
   resumen. Si ya está publicado, para y dilo: el tema se replantea con otro
   ángulo o se cambia.
3. Rama nueva desde `develop`, en el repo del sitio:
   `git -C $WEBSITE_REPO switch develop && git -C $WEBSITE_REPO pull --ff-only`
   y luego `git -C $WEBSITE_REPO switch -c post/<slug>`.
   Si el árbol de trabajo tiene cambios sin confirmar, **para y dilo**. No
   guardes el trabajo de otro en un stash.
4. Escribe el artículo, abriendo cada archivo de fase cuando llegues a él.
5. **Las imágenes**, según `claude/post/imagenes.md`: las cuatro preguntas del
   concepto antes de cualquier prompt, y la prueba de aceptación después.
   - Primero las del brief (sección "Imágenes"): una foto o captura real vale
     más que cualquier generada. Se copian a `src/assets/` con nombre
     descriptivo en español.
   - Lo que falte se genera con Gemini (la herramienta `generate_images` del
     servidor MCP `gemini`), con la cola fija de prompt de la guía. Lee letra
     por letra todo texto visible en la imagen; si sale mal escrito, se
     regenera o se usa otra. Toda imagen generada lleva
     `caption: "Ejemplo ilustrativo, datos ficticios."` y nunca se presenta
     como prueba de un caso real.
   - Si Gemini no está disponible o no da una imagen aceptable, deja
     `imageTodo` con el nombre del archivo que falta y escribe en el resumen el
     prompt completo que usaste.
   No publiques un artículo con una imagen cortada ni con un diagrama en la
   cabecera (el hueco de cabecera recorta a una banda de 340 px).
6. **Los enlaces.** Solo hacia fuera, escritos en el cuerpo del artículo nuevo
   (no en el frontmatter, que no cuenta): uno a la página del pilar,
   `/servicios/<pilar>/`, y al menos dos a artículos **publicados** (nunca uno
   de `draft/`), con la forma exacta `[texto](/blog/<slug>/)`, barra final
   incluida, que es lo que cuenta `check:enlaces`. Cada uno dentro de la frase
   en la que al lector le surge la duda, no amontonados al final. Si el caso es
   real, uno de los dos es el artículo de ese caso.
   `npm run check:enlaces` falla si faltan, y corre dentro de `validate`.
   Los enlaces hacia dentro **no los escribes tú**: los pone el sitio al
   construirse (`src/related.ts`, las tarjetas "Seguir leyendo"), que garantiza
   que cada artículo reciba al menos dos. **Prohibido editar un artículo ya
   publicado para enlazar a este**, aunque parezca que ayuda.
7. **Deja el artículo listo para publicar**: `draft: false` y el archivo fuera
   de `src/content/blog/draft/` (con `git mv` si venía de ahí). Son los dos
   pasos, y la compilación para si solo se hace uno.
8. **La pasada de voz**, con el texto ya terminado y como paso aparte
   (`claude/post/voz.md`): quita las muletillas de su tabla, rompe la
   monotonía (no todo de tres en tres, párrafos y frases de largos distintos),
   mete el detalle de aquí que un modelo no sabría (solo si está en `facts/` o
   en la fuente citada) y deja una opinión. Después
   `npm run check:voz -- <slug>`. Un aviso que no es cierto se deja y se
   explica en el resumen; no se retuerce una frase buena para bajar un número.
9. `npm run validate`. **Verde antes de confirmar, siempre.** Usa el subagente
   `validate-checker` del repo del sitio si está disponible: devuelve solo los
   fallos.
10. Mira la página construida, no solo los checks. Una imagen recortada o una
    maqueta rota pasan todas las pruebas automáticas. El subagente
    `page-checker` captura una ruta a los dos anchos.
11. Confirma y empuja **la rama**:
    `git -C $WEBSITE_REPO add -A && git -C $WEBSITE_REPO commit` y
    `git -C $WEBSITE_REPO push -u origin post/<slug>`.

## Lo que no haces, en ningún caso

- **No mezclas a `master` y no despliegas.** Ahí está la puerta de José. El
  despliegue sale solo al mezclar en `master`, y sube el sitio por FTPS y avisa
  a IndexNow. Eso lo decide una persona.
- **No mezclas a `develop`** tampoco. Dejas la rama empujada y nada más.
- No tocas nada fuera del artículo nuevo y sus imágenes. Ningún artículo ya
  publicado, ni para añadirle un enlace.
- No editas la página del pilar aunque la guía lo pida. Si el síntoma del
  artículo no está en los `problemTags` de su servicio, propón en el resumen
  las palabras exactas que faltan.
- No creas piezas de redes aquí. Eso es `make-week`, y corre cuando el artículo
  ya está publicado y tiene URL viva.

## Resumen para José

- La pregunta del cliente que eligió el artículo, el slug, el título y el
  pilar.
- Cada cifra o dato de terceros, con su fuente (archivo de `facts/` o URL).
- Lo que propones para los `problemTags` del pilar, si falta el síntoma.
- Si venía de un borrador existente o es nuevo.
- Qué dice el caso y si es real o ilustrativo, con su fuente.
- Las imágenes hechas y las que faltan.
- Los dos enlaces hacia fuera.
- `validate`: verde, o los fallos exactos.
- El comando para ver la rama y el comando para publicarla, de forma que José
  solo tenga que leerla y mezclar.
- Lo que no pudiste verificar.
- **Lo que haría el artículo mejor**: de 3 a 5 preguntas concretas para José,
  cada una con la sección del brief donde iría la respuesta. Por ejemplo:
  "¿Cuántos días tomaba el cierre antes? (Cifras)". Si el caso salió
  ilustrativo, la primera pregunta es si hay un proyecto real detrás.
- Lo del brief que debería quedar en `facts/` (un caso nuevo, una tecnología
  nueva), para archivarlo con `add-fact`.
