# weekly-batch v1

Escrito el 2026-12-05 por el constructor de flujos y prompts.

## Qué hace

1. `facts`, `posts` (`site-list`) y `metrics` (`metrics-fetch`): los hechos, los
   artículos publicados y lo que dice Metricool.
2. `plan` (`WeeklyPlanOutput`): qué sale cada día, por cadencia, pilares y
   tipos, reciclando artículos publicados antes que inventar temas.
3. `write` (`SocialPostsOutput`): una pieza por slot, **en el mismo orden**
   (`posts[i]` es `slots[i]`). Así el paso `schedule` saca la fecha de cada
   pieza de `steps.plan.output.slots[i].date`, porque `SocialPostsOutput` no
   tiene fecha.
4. Lo demás como en `social-post`: checks, revisión, imágenes, aprobación,
   propuestas a la base de conocimiento y Metricool como borrador.

Una sola aprobación al final: el revisor ve el plan y las piezas juntas.

`prompts/sistema.md` y `prompts/revisar.md` son copia de `social-post/v1`.

## De dónde sale

- `prompts/plan-month.md`: repartir pilares contra la mezcla, la mayoría de
  origen `post`, el tema nombrado por el síntoma, nada repetido salvo con otro
  ángulo, el cross-post de Instagram y Facebook, un `gbp` por semana casi
  siempre de `facts`.
- `prompts/make-week.md`: escribir los slots de la semana; si no hay plan, no
  inventar uno completo (aquí el plan es parte del flujo).
- `strategy/cadence.md`: 3 LinkedIn, 2 Instagram más Facebook, 1 GBP; días y
  horas por defecto; cuando sale un artículo, tres piezas de esa semana salen
  de él.
- `strategy/pillars.md`: un pilar de servicio por día sin repetir dos días
  seguidos, nunca dos de `como-trabajamos` en la semana, reciclar es la norma.
- `prompts/publish-week.md` y `CLAUDE.md`: programar con 3 días de
  anticipación como mínimo durante el piloto.
- `docs/reviews/marketing-review-1.md`: los tipos de pieza y la regla de no
  repetir tipo seguido en la misma red; Instagram y Facebook como dos piezas.

## Decisiones

- El tipo de pieza va al principio de `topic` (`caso: ...`), porque
  `WeeklyPlanOutput` no tiene campo para él.
- La cadencia, los horarios y la mezcla de pilares se leen de la
  configuración del cliente; los valores de Data-Shuffle quedan en el prompt
  como respaldo cuando la configuración no los trae.

## Qué se dejó fuera

- El plan del mes (`plan-month`) y su archivo `plan.md`. Aquí se planifica
  semana a semana con los datos de Metricool de ese momento. Un flujo mensual
  puede venir después.
- La sección "Hechos que faltan" del plan: ahora son los `gaps` del paso
  `write`, que la plataforma junta por cliente.
- El reporte mensual (`monthly-report`): no es un flujo del MVP.
