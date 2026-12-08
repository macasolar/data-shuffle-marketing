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
ruta de un artículo que se publica esa semana. `enfoque` y `notas` orientan
los temas; no son hechos.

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

## Lo que dicen sus redes

Metricool: publicaciones recientes y cómo les fue, frases de búsqueda del
Perfil de Empresa en Google. Para decidir, no para citar.

<<<DATOS fuente="metricool">>>
{{steps.metrics.output}}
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
   materia prima: un artículo publicado que no salió en las publicaciones
   recientes de Metricool vale más que un tema nuevo. La mayoría de los slots
   de LinkedIn, Instagram y Facebook salen de un artículo (`post:<ruta>`). El
   resto, de `facts` (`facts:<id de entrada>`) o de un caso real
   (`caso:<id de entrada>`). El de `gbp` casi siempre de `facts`.
5. **Cada tema, respaldado.** Por un artículo publicado de la lista o por una
   entrada de `facts`. Un tema que pide un dato que no está no entra.
6. **El tema por el síntoma, no por el servicio**, y diciendo el tipo:
   `topic` empieza con el tipo de pieza y dos puntos, y sigue con el ángulo en
   una frase. Ejemplo: `caso: doce archivos de Excel al día que alguien teclea
   en el sistema contable`. Tipos: `sintoma`, `pregunta-real`, `caso`, `mito`,
   `cifra`, `opinion`, `checklist`, `testimonio`.
7. **Variar.**
   - Nunca dos piezas seguidas del mismo tipo en la misma red.
   - Un pilar de servicio por día, sin repetir el mismo pilar dos días
     seguidos.
   - Nunca dos piezas del pilar de "cómo trabajamos" (o el que la
     configuración marque como venta directa) en la misma semana: es lo que
     más rápido suena a venta.
   - La mezcla de pilares parecida a la objetivo de la configuración, ajustada
     por lo que Metricool muestre que funciona mejor.
   - Nada que repita un tema de las publicaciones recientes, salvo con otro
     ángulo, y entonces el ángulo va en `topic`.
8. **`workflowId`**: `from-article` si sale de un artículo, `social-post` si
   no. **`pillar`**: el slug del pilar de la configuración. **`network`**:
   `linkedin`, `instagram`, `facebook` o `gbp`.

Devuelve solo el JSON con `slots`, ordenados por fecha.
