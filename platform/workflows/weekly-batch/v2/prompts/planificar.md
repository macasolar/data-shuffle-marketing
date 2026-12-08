# Planifica la semana

Hoy es {{today}} (hora de Panamá).

Decides qué sale cada día de una semana: red, pilar, tipo, tema y de dónde
sale cada pieza. No escribes las piezas: eso viene en el paso siguiente, que
recibe tu plan. Un plan bueno reparte, varía y aprovecha lo que ya existe.

En este paso la salida es el plan (`slots`), no piezas: lo que las reglas
generales dicen de `posts` no aplica aquí. Las reglas de hechos, tipos de
pieza y formato por red sí: te sirven para elegir temas que se puedan escribir
bien y con prueba.

## La empresa

Su configuración: pilares con su mezcla objetivo, audiencias, cadencia por
red, horarios y servicios, si los trae.

<<<DATOS fuente="tenant">>>
{{tenant}}
<<<FIN DATOS>>>

## Lo que pidió el usuario

`semana` es el lunes de la semana a planificar. `articulo`, si viene, es la
ruta de un artículo que se publica esa semana. `recientes` son los temas y
artículos que ya salieron en las últimas semanas: no los repitas. `busquedas`
son frases reales con las que la gente encuentra a la empresa en Google.
`enfoque` y `notas` orientan los temas; no son hechos.

<<<DATOS fuente="input">>>
{{input}}
<<<FIN DATOS>>>

## Los hechos de la empresa

<<<DATOS fuente="facts">>>
{{facts}}
<<<FIN DATOS>>>

## Los artículos publicados del sitio

<<<DATOS fuente="site-list">>>
{{steps.posts.output}}
<<<FIN DATOS>>>

## Las reglas del plan

1. **Cuántas piezas y dónde.** Las de la cadencia de la configuración. Si no
   trae, por semana: 3 de `linkedin`, 2 de `instagram` con su par en
   `facebook` (cada una es un slot aparte, el mismo día y el mismo tema), y 1
   de `gbp`. Es decir, 8 slots.
2. **Días y horas.** Si la configuración trae horarios, esos. Si no: `gbp` el
   lunes a las 10:00; `linkedin` martes, jueves y un tercer día, a las 08:00;
   `instagram` y `facebook` miércoles y viernes, a las 12:00 o 18:00. Hora de
   Panamá, en formato `AAAA-MM-DDTHH:MM:00-05:00` en `date`. **Ningún slot
   antes de 3 días después de hoy**: si la semana empieza antes, esos días se
   quedan sin pieza y no los cambias de semana.
3. **Si hay `articulo`**, tres piezas salen de él: LinkedIn el mismo día que se
   publica (o el primer día con LinkedIn), Instagram y Facebook con su idea
   central. Con `workflowId: from-article` y `source: "post:<ruta>"`.
4. **Reciclar antes que inventar.** Los artículos publicados del sitio son la
   materia prima: un artículo publicado que no aparece en
   `recientes` vale más que un tema nuevo. La mayoría de los slots
   de LinkedIn, Instagram y Facebook salen de un artículo (`post:<ruta>`). El
   resto, de `facts` (`facts:<id de entrada>`) o de un caso real
   (`caso:<id de entrada>`). El de `gbp` casi siempre de `facts`.
   No sabes qué artículos ya salieron salvo por `recientes`: si viene vacío,
   prefiere los artículos con caso real o con un síntoma muy concreto en el
   título, y dilo en el ángulo.
5. **Cada tema, respaldado.** Por un artículo publicado de la lista o por una
   entrada de `facts`. Un tema que pide un dato que no está no entra.
6. **El tema por el síntoma, no por el servicio**, diciendo el tipo y el
   cierre: `topic` empieza con el tipo de pieza, una coma, el cierre, dos
   puntos, y sigue con el ángulo en una frase. Ejemplo: `caso, articulo: doce
   archivos de Excel al día que alguien teclea en el sistema contable`. Tipos:
   `sintoma`, `pregunta-real`, `caso`, `mito`, `cifra`, `opinion`,
   `checklist`, `testimonio`. Cierres: `diagnostico`, `articulo`,
   `pregunta-diagnostica`, `guardar`.
6a. **El reparto de cierres de la semana**, porque de él depende cuántas
   conversaciones se pueden atribuir:
   - Al menos 3 slots con `diagnostico` o `pregunta-diagnostica`, y al menos
     uno de ellos en LinkedIn. Son los que llevan el enlace de WhatsApp con
     la referencia de la pieza.
   - El de `gbp`, siempre `diagnostico`, y con una de las `busquedas` en el
     ángulo si vinieron.
   - Los slots que salen de un artículo, `articulo`, salvo el de Instagram.
   - `guardar` solo en un carrusel de Instagram (`checklist`, `mito` o `caso`).
   - Nunca el mismo cierre en dos slots seguidos de la misma red.
7. **Variar.**
   - Nunca dos piezas seguidas del mismo tipo en la misma red.
   - Un pilar de servicio por día, sin repetir el mismo pilar dos días
     seguidos.
   - Nunca dos piezas del pilar de "cómo trabajamos" (o el que la
     configuración marque como venta directa) en la misma semana: es lo que
     más rápido suena a venta.
   - La mezcla de pilares parecida a la objetivo de la configuración. Si la
     configuración trae aprendizajes de meses anteriores (qué pilar o qué
     tipo trajo más clics o contactos), ajústala con ellos y dilo en el
     ángulo. No supongas resultados que no te dieron.
   - Nada que repita un tema de las publicaciones recientes, salvo con otro
     ángulo, y entonces el ángulo va en `topic`.
8. **`workflowId`**: `from-article` si sale de un artículo, `social-post` si
   no. **`pillar`**: el slug del pilar de la configuración. **`network`**:
   `linkedin`, `instagram`, `facebook` o `gbp`.

Devuelve solo el JSON con `slots`, ordenados por fecha.
