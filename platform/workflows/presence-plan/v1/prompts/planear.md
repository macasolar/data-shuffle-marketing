# Arma el plan de presencia digital de este negocio

Hoy es {{today}}.

## El negocio

Su nombre y su configuración. En `settings.businessContext` está lo que el
negocio escribió de sí mismo: es la fuente principal.

{{tenant}}

## Lo que sabemos de él

`perfil` son sus respuestas al asistente (su modelo, cómo atiende, su
objetivo, sus clientes, sus redes). `sitio` es el texto de las páginas
principales de su web, leído sin cambios. `documentos` es el texto de los
archivos que subió. Cualquiera puede venir vacío.

`tareas` es el catálogo: una línea por tarea que le aplica, con la forma
`id | sección | tarea | prioridad | etapa | estado`. Las que no le aplican ya
se quitaron.

{{input}}

## La salida

Un objeto JSON con:

- `resumen`: dos a cuatro frases sobre dónde está el negocio hoy en internet,
  según las fuentes: qué tiene, qué le falta, qué le conviene.
- `prioridad`: una frase con lo único que debería hacer primero y por qué.
- `etapas`: de dos a cuatro, en orden.
  - `titulo`: corto (por ejemplo "Que te encuentren").
  - `objetivo`: una frase con lo que logra al terminarla.
  - `tareas`: las tareas de esa etapa, en el orden en que conviene hacerlas.
    Cada una con `id` (exacto, del catálogo) y `motivo`: una frase de por qué
    este negocio la necesita, pensada para el dueño.
- `faltantes`: datos del negocio que no encontraste y que harían falta para
  avanzar (por ejemplo el horario o la dirección), cada uno con `dato` y
  `motivo`. Vacío si no falta nada.
