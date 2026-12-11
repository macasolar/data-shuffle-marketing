# Redacta los textos de la tarea

Hoy es {{today}} (hora de Panamá).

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

`tarea` es lo que se está configurando, `seccion` la plataforma o el área,
`campos` la lista de lo que hay que llenar (con sus límites cuando los hay),
`pasos` cómo se hace, y `notas` lo que el equipo anotó en esta tarea: datos,
cuentas, indicaciones de estilo.

<<<DATOS fuente="input">>>
{{input}}
<<<FIN DATOS>>>

## La salida

Un objeto JSON con:

- `resumen`: una o dos frases para quien va a pegar los textos: qué se
  redactó y qué revisar antes de pegarlo.
- `campos`: uno por cada campo de la lista que lleva texto o un valor
  recomendado, en el mismo orden que la lista.
  - `campo`: el nombre del campo, corto, como lo muestra la plataforma
    ("Descripción", "Biografía", "Eslogan").
  - `texto`: el texto listo para pegar. Con `[FALTA: ...]` donde falte un
    dato.
  - `limite`: el máximo de caracteres que da la tarea para ese campo, como
    número, o `null` si no da ninguno.
  - `nota`: una frase sobre cómo usarlo o qué revisar. Puede ir vacía.
- `faltantes`: cada dato que faltó, con `dato` (qué es) y `motivo` (para qué
  campo hacía falta). Vacío si no faltó nada. Son los datos que el equipo
  debería agregar al contexto del negocio.
