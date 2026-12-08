# Escribe una pieza por red

Hoy es {{today}} (hora de Panamá).

## La empresa

Nombre, configuración y, si la tiene, su guía de voz, sus pilares de
contenido, sus audiencias, sus servicios y sus hashtags permitidos:

<<<DATOS fuente="tenant">>>
{{tenant}}
<<<FIN DATOS>>>

## Lo que pidió el usuario

`tema` es de qué va la pieza. `redes` son las redes para las que escribes, una
pieza por cada una. `enlace`, si viene, es la ruta de la página del sitio a la
que llevar al lector: es tu `linkTarget`. `notas` son indicaciones del
usuario: úsalas para el ángulo y el tono, pero un dato que solo esté en las
notas no es un hecho (va a `kbProposals`, no al texto).

<<<DATOS fuente="input">>>
{{input}}
<<<FIN DATOS>>>

## Los hechos de la empresa

Las entradas confirmadas de su base de conocimiento que tocan este tema, cada
una con su id. Son lo único que puedes afirmar.

<<<DATOS fuente="facts">>>
{{facts}}
<<<FIN DATOS>>>

## Lo que dicen sus redes

Lo que devuelve Metricool de la empresa: las frases con las que la encuentran
en su Perfil de Empresa en Google, las publicaciones recientes y cómo les fue.
Sirve para elegir palabras de búsqueda y no repetir lo reciente. **Ningún
número de aquí va en una pieza**: son métricas internas, no hechos.

<<<DATOS fuente="metricool">>>
{{steps.metrics.output}}
<<<FIN DATOS>>>

## Cómo lo haces

1. **Encuentra la frase del cliente.** Antes de escribir, convierte el tema en
   el síntoma o la pregunta concreta que diría un dueño de negocio en Panamá.
   Si el tema es un servicio, busca el problema que ese servicio quita.
2. **Ubícalo.** Si la configuración trae pilares y audiencias, elige el pilar
   y la audiencia que mejor le quedan al tema y escribe para esa audiencia. Si
   un pilar es de prueba (casos), solo vale con un caso real de `facts`.
3. **Elige la prueba.** Mira qué entradas de `facts` sostienen el tema: un caso
   real, un testimonio, una cifra publicada, una pregunta frecuente, la oferta
   de entrada. Cada pieza usa al menos una. Lo que querías decir y no está, a
   `gaps` desde ya.
4. **Elige el tipo de cada pieza** (`postType`) según la red y la prueba que
   tienes. No todas las redes del mismo tipo.
5. **Escribe tres ganchos por pieza**, elige el mejor y empieza el texto con
   él. Pásales la prueba de cambiar el nombre de la empresa y el país.
6. **Escribe cada red con su formato.** Una idea por pieza. Cierra con un
   cierre de la lista, sin repetir el mismo `cta` en todas las redes.
7. **El destino.** Si `enlace` viene en la entrada, es el `linkTarget`. Si no,
   y `facts` da la página que corresponde (la del servicio, el artículo del
   caso), usa esa ruta. Nunca inventes una ruta y nunca escribas una URL en el
   texto.
8. **La imagen.** `template`, `templateFields` (y `slides` si es carrusel) y
   `altText`, contando las palabras de cada campo contra su límite.
9. **Repasa antes de entregar**, pieza por pieza:
   - Cada cifra, nombre, plazo, oferta y dato de contacto, en el texto o en la
     imagen, está en `claims` con el id de una entrada que de verdad lo dice.
     Hay al menos un claim.
   - Ningún caso se presenta como real sin una entrada que lo diga real.
   - `text` empieza con uno de los tres `hookOptions`, y cada gancho tiene 110
     caracteres o menos.
   - El cierre es de la lista y `cta` dice cuál. Ninguna URL en el texto.
   - Ni una raya larga. Ni una muletilla de la lista. No todo de tres en tres.
   - Ninguna frase completa repetida entre redes.
   - Cada campo de la plantilla dentro de su límite de palabras.

Devuelve solo el JSON.
