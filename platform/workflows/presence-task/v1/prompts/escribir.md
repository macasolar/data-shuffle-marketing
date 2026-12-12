# Ayuda con la tarea

Hoy es {{today}}.

## El negocio

Su nombre y su configuración. En `settings.businessContext` está el contexto
que escribió el equipo: es la fuente principal.

<<<DATOS fuente="tenant">>>
{{tenant}}
<<<FIN DATOS>>>

Sus hechos confirmados (pueden venir vacíos):

<<<DATOS fuente="facts">>>
{{facts}}
<<<FIN DATOS>>>

## La tarea

`tarea` es lo que se está haciendo, `seccion` la plataforma o el área, `pasos`
cómo se hace en general, `campos` (casi siempre vacío en esta clase de tarea)
lo que hay que llenar, y `notas` lo que el equipo anotó: datos, cuentas,
indicaciones de estilo.

`valores` es lo que el equipo ya guardó en esta tarea y `datos` lo guardado en
las demás tareas de la guía (`tarea / campo: texto`): el nombre exacto, la
dirección, el teléfono, la descripción base, el horario. Son datos confirmados
por el equipo: reúsalos tal cual para que todos los perfiles digan lo mismo.

<<<DATOS fuente="input">>>
{{input}}
<<<FIN DATOS>>>

## La salida

Un objeto JSON con:

- `resumen`: dos o tres frases: qué hay que hacer en este negocio y por qué le
  sirve, sin repetir los pasos.
- `pasos`: la lista de pasos personalizados, concretos, en lenguaje sencillo,
  diciendo dónde hacer clic.
- `textos`: los textos listos para pegar que la tarea necesita, cada uno con
  `titulo` (qué es y dónde se pega) y `texto`, con `[FALTA: ...]` donde falte
  un dato. Lista vacía si la tarea no necesita ningún texto.
- `faltan`: los datos que el dueño debe dar o conseguir (por ejemplo "teléfono
  de WhatsApp del negocio"). Lista vacía si no falta nada. Nunca inventes
  números, nombres, precios ni direcciones.
