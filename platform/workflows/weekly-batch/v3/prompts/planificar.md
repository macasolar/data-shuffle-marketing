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
ruta de un artículo que se publica esa semana. `recientes` y `busquedas`
reemplazan a Metricool cuando su bloque viene vacío: los temas y artículos
que ya salieron, y las frases con las que encuentran a la empresa en Google.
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

## Lo que dice Metricool

`pieces`: lo ya publicado por la plataforma, con red, `postType`, `cta`,
`linkTarget`, fecha, clics, impresiones y `leads` (contactos que llegaron con
la referencia de la pieza), de más contactos a menos. `gbpSearchKeywords`:
las frases con las que encontraron el perfil de Google. Para decidir, nunca
para citar. Puede venir vacío.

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
   materia prima: un artículo publicado que no aparece en
   `recientes` vale más que un tema nuevo. La mayoría de los slots
   de LinkedIn, Instagram y Facebook salen de un artículo (`post:<ruta>`). El
   resto, de `facts` (`facts:<id de entrada>`) o de un caso real
   (`caso:<id de entrada>`). El de `gbp` casi siempre de `facts`.
   Lo que ya salió lo dice `pieces` (su `linkTarget` es la ruta del
   artículo); si viene vacío, `recientes`. Un artículo que salió en las
   últimas 8 semanas en una red no vuelve a esa red. Si no sabes nada de lo
   publicado, prefiere los artículos con caso real o con un síntoma muy
   concreto en el título, y dilo en el ángulo.
5. **Cada tema, respaldado.** Por un artículo publicado de la lista o por una
   entrada de `facts`. Un tema que pide un dato que no está no entra.
6. **El tema por el síntoma, no por el servicio**: `topic` es el ángulo en
   una frase ("doce archivos de Excel al día que alguien teclea en el sistema
   contable"). El tipo va en `postType` y el cierre en `cta`, en cada slot.
   Tipos: `sintoma`, `pregunta-real`, `caso`, `antes-despues`, `mito`,
   `cifra`, `opinion`, `checklist`, `testimonio`. Cierres: `diagnostico`,
   `articulo`, `pregunta-diagnostica`, `guardar`.
   **El tipo decide la plantilla de la pieza**, así que solo se elige con su
   prueba en `facts`: `caso` solo con una entrada que dé el caso como real;
   `testimonio` solo con una cita con nombre y permiso; `cifra` solo con una
   cifra publicada; `pregunta-real` con una pregunta frecuente. Pon el id de
   esa entrada en `source` (`caso:<id>`, `facts:<id>`) o, si sale de un
   artículo, nómbrala en el ángulo.
   En la semana, al menos una pieza de prueba visible (`caso`, `cifra` o
   `testimonio`) si `facts` la permite, y al menos un carrusel de Instagram
   (`checklist`, `mito` o `caso`).
6a. **El reparto de cierres de la semana**, porque de él depende cuántas
   conversaciones se pueden atribuir:
   - Al menos 3 slots con `diagnostico` o `pregunta-diagnostica`, y al menos
     uno de ellos en LinkedIn. Son los que llevan el enlace de WhatsApp con
     la referencia de la pieza.
   - El de `gbp`, siempre `diagnostico`, con una frase de búsqueda en el
     ángulo: la de más impresiones de `gbpSearchKeywords` que ninguna pieza
     de `pieces` haya usado, o una de `busquedas` si Metricool no trae.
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
   - La mezcla de pilares parecida a la objetivo de la configuración.
   - **Lo que trajo contactos se repite, con otro tema.** Si `pieces` tiene 5
     piezas o más y alguna combinación de red, `postType` y `cta` trajo
     contactos, dale al menos un slot de la semana en esa red, y dilo en el
     ángulo ("mismo formato que la pieza X, que trajo contactos"). Una que
     tuvo impresiones y cero clics dos veces o más, no se repite esa semana.
     Con menos datos, o clics vacíos, no saques conclusiones.
   - Nada que repita un tema de lo ya publicado (`pieces` o `recientes`),
     salvo con otro ángulo, y entonces el ángulo va en `topic`.
8. **`postType` y `cta`** en cada slot, de las listas de la regla 6.
   **`workflowId`**: `from-article` si sale de un artículo, `social-post` si
   no. **`pillar`**: el slug del pilar de la configuración. **`network`**:
   `linkedin`, `instagram`, `facebook` o `gbp`.

Devuelve solo el JSON con `slots`, ordenados por fecha.
