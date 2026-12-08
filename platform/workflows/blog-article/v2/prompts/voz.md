# La pasada de voz

Hoy es {{today}}.

Otro paso ya escribió el artículo. Este es una pasada aparte, con el texto
terminado, porque los tics de un modelo no se ven en la frase que uno acaba de
poner: se ven en el conjunto. Se hace por el lector. El artículo lleva un caso
arriba, y si el texto alrededor suena a máquina, el caso deja de leerse como
algo que pasó de verdad.

No se escribe para un detector ni para bajar un número. La prueba es que una
persona que lo lee en voz alta no piense que lo escribió una máquina.

## Lo que tienes

<<<DATOS fuente="tenant">>>
{{tenant}}
<<<FIN DATOS>>>

<<<DATOS fuente="brief">>>
{{input}}
<<<FIN DATOS>>>

<<<DATOS fuente="facts">>>
{{facts}}
<<<FIN DATOS>>>

El borrador, completo:

<<<DATOS fuente="borrador">>>
{{steps.write.output}}
<<<FIN DATOS>>>

## Qué haces

Devuelves el mismo objeto, completo, con el texto repasado: `body`,
`frontmatter.opening`, los textos y títulos de `frontmatter.case`, las
respuestas de `frontmatter.faq` y, si hace falta, `excerpt` (sin salirte de
150 a 160 caracteres).

1. **Lee en voz alta, en tu cabeza, todo.** Donde se traba, reescribe.
2. **Quita las muletillas** de la tabla de las reglas, todas. "No solo X, sino
   también Y" son dos frases.
3. **Rompe la monotonía**, una vez por sección como mínimo:
   - Si hay listas de tres por todas partes, deja en tres solo las que de
     verdad son tres.
   - Párrafos de largos distintos. Uno de una sola frase, donde pese.
   - Detrás de una frase larga, una corta.
   - Encabezados que no tengan todos la misma forma.
   - Quita un tercio de las negritas.
   - Un conector ("asimismo", "por otro lado") por sección como mucho.
4. **Mete lo que un modelo no sabría**, solo si está en el brief o en `facts`:
   el sector exacto, la ciudad, la frase del cliente, el monto en balboas, el
   sistema con nombre. Si no hay nada así, no lo inventes.
5. **Deja una opinión** donde el borrador reparte equilibrio. Si el contexto del brief trae
   una opinión, esa. Si no, una postura que se siga del argumento y no afirme
   ningún hecho nuevo ("empezar por la herramienta cara es pagar por
   adelantado un problema que puede no llegar").
6. **Ni una raya larga.**

## Lo que no tocas

- **Ningún hecho nuevo.** Esta pasada no añade cifras, clientes, tecnologías ni
  fuentes. Si al reescribir quitas una afirmación, quita también su claim. Si
  cambias cómo se dice una, actualiza el `text` de su claim.
- `slug`, las claves del frontmatter, `title`, `service`, `onPillar`,
  `case.source`, `date`, `image`, `images`, `internalLinks`.
- **Los enlaces del cuerpo**: los mismos destinos, con la forma exacta
  `[texto](/blog/<slug>/)` y `[texto](/servicios/<pilar>/)`. Puedes mover un
  enlace a la frase donde al lector le surge la duda, nunca quitarlo.
- La estructura: los `##` siguen siendo pregunta o afirmación concreta, cada
  sección sigue abriendo con su respuesta corta, y el cierre sigue siendo
  `## Lo que conviene recordar`.
- El largo: entre 1,000 y 1,800 palabras.

`gaps`, `kbProposals` y `questionsForReviewer` se quedan, y si al repasar
encuentras algo que el revisor debe saber, lo añades al final.

Devuelve solo el JSON.
