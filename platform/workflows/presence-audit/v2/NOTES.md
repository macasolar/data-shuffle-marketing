# presence-audit v2

Escrito el 2026-12-06 en la segunda pasada de la revisión de marketing
(`docs/reviews/marketing-review-2.md`). `sistema.md` es igual al de v1.

## Qué cambia respecto a v1

1. **Comprueba que se midió el sitio pedido.** `audit-fetch` mide los dominios
   de la configuración del cliente (`tenant.settings.domains` y `siteUrl`), no
   el `sitio` del formulario. Para el chequeo de Data-Shuffle sobre sí misma
   da igual; para un prospecto, v1 habría escrito los hallazgos del sitio de
   Data-Shuffle con el nombre del negocio de otro. v2 compara el dominio de
   `sitio` con `domains` y, si no está, no escribe ningún hallazgo. El revisor
   lo falla (punto 4a, `high`). Arreglarlo de verdad es código (ver la
   revisión).
2. **El puntaje es una regla fija.** v1 dejaba rangos ("entre 0 % y 30 %"),
   así que el mismo sitio podía dar 52 un día y 61 otro, y dos negocios no se
   comparaban. v2 usa un porcentaje exacto por la peor severidad del área
   (100, 85, 55, 15), y el revisor rehace la cuenta.
3. **El adelanto dice primero lo que está bien**, en una línea con su dato, y
   tiene menos de 70 palabras. Un adelanto de puras fallas parece hecho para
   vender, y es lo primero que ve un prospecto.
4. **El mensaje de entrega termina en una pregunta fácil** ("¿Quién te maneja
   hoy el dominio y el correo?"), que es lo que abre la conversación, y nunca
   en "quedo atento".
5. **`kb-retrieve` trae los servicios que los hallazgos piden** (certificados,
   servidores, correo, sitio, velocidad, automatización), hasta 30 entradas,
   para que `servicesMatched` y la recomendación se apoyen en entradas reales.

## Criterios de la rúbrica a los que apunta

Leídos para el chequeo (ver la revisión, sección 4):

- 1, camino a la conversión (20): de 2.5 a 3, por el mensaje que termina en
  pregunta.
- 2, primera línea (15): el adelanto, de 2.5 a 3.
- 7, carga del revisor (10): de 2 a 3, porque el puntaje se comprueba con una
  cuenta y no con criterio.
- Puerta de exactitud: de "en riesgo para prospectos" a protegida desde el
  prompt.

## Qué números dirían que es mejor

- **Respuestas al mensaje de entrega** (contactos `dsm_leads` con canal
  `whatsapp` y la referencia del chequeo, sobre chequeos entregados).
- **Chequeos que pasan a diagnóstico** (`dsm_leads` en `talking` o `won`).
- **Diferencia de puntaje entre dos corridas del mismo sitio**: tendría que
  ser 0.
- Ediciones del revisor por chequeo (`GET /api/workflows/presence-audit/stats`).
