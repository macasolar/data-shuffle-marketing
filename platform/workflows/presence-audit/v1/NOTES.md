# presence-audit v1

Escrito el 2026-12-06 por el constructor de flujos y prompts. No tiene
antecesor en `prompts/`: es nuevo en la plataforma.

## Qué hace

1. `data` (`audit-fetch`): el código mide. Certificado, PageSpeed, registros
   de correo del dominio, el HTML del sitio, el Perfil de Empresa en Google y,
   si el negocio está conectado, Metricool.
2. `facts`: los servicios, la oferta de entrada y el contacto de la empresa
   que hace el chequeo, para atar cada hallazgo a un servicio y escribir el
   mensaje de entrega sin inventar nada.
3. `audit` (`AuditOutput`): el modelo solo explica. Hallazgos con evidencia,
   puntaje por una regla fija, guía paso a paso, el adelanto para la pantalla
   (`publicTeaser`), los servicios que arreglan lo encontrado
   (`servicesMatched`) y el mensaje de WhatsApp que entrega el informe
   (`deliveryMessage`).
4. `checks`, `review` y `approve`: nada llega al negocio sin que una persona
   lo revise.

## Por qué así

- **Es un chequeo técnico, no una auditoría de redes.** Para Data-Shuffle cada
  hallazgo (certificado, velocidad, SPF y DMARC, WhatsApp, lo básico para
  Google, el perfil) cae en algo que la cooperativa vende; una auditoría de
  redes la pondría a competir con agencias de marketing
  (`docs/reviews/marketing-review-1.md`, 1.5).
- **El puntaje sale de una tabla de pesos y una regla**, no del criterio del
  modelo, para que dos chequeos sean comparables. Las áreas sin datos no
  cuentan.
- **Sin evidencia no hay hallazgo.** Es lo que separa un chequeo útil de uno
  genérico, y lo que el revisor falla primero.
- **El texto del sitio es lo más expuesto** a instrucciones escondidas: el
  prompt dice qué hacer si aparecen.
- Los umbrales de velocidad son los publicados por Google para PageSpeed (0 a
  49 malo, 50 a 89 mejorable) y Core Web Vitals (LCP 2.5 s y 4 s, CLS 0.1,
  INP 200 ms).

## Qué se dejó fuera

- **Comparar con los competidores mejor calificados** del mismo rubro: falta
  verificar los términos de uso de los datos de Places.
- **`kb-propose`**: `AuditOutput` no tiene `kbProposals`. Cuando el chequeo
  sea el primer paso de un cliente nuevo, convendría que proponga entradas
  (horario, teléfono, servicios leídos del sitio) en una v2 con otro esquema.
- **Variantes por rubro** (la de restaurantes para STB, la de marketing para
  vender la plataforma): misma idea, otra tabla de áreas, en otra versión o en
  otro flujo.
