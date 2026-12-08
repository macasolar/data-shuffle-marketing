# Empresa

Casi todo este archivo sale del sitio publicado, que es copia ya aprobada.
Fuente de cada bloque indicada abajo. Lo que lleva ⚠️ no se usa hasta que José
lo confirme.

## Datos generales
- Nombre: **Data-Shuffle** (se escribe así, con guión y las dos mayúsculas)
- Qué es: una **cooperativa de más de 7 profesionales** en software, datos e
  inteligencia artificial. No es una consultora de una sola persona y no se
  habla de ella en singular.
- Sitio web: https://data-shuffle.com
- Email: jlvieyra@data-shuffle.com
- WhatsApp: **+507 6105-0982**
- Ubicación: Panamá, Panamá. **Sin local ni dirección de atención**: la
  cooperativa no recibe gente en una dirección, y por eso no se publica una.
- Fuente: `website-data-shuffle/src/site.config.ts`
- Última confirmación: 2026-10-30

## Quién atiende
- José Luis Vieyra, lead. Más de 20 años en software, plataformas de datos y
  sistemas con IA. Suele ser quien toma el primer contacto y define el alcance
  antes de que arranque un proyecto.
- LinkedIn: https://www.linkedin.com/in/jlvieyra/
- Fuente: `website-data-shuffle/src/team.config.ts`
- Última confirmación: 2026-10-30

### El resto del equipo
El sitio muestra seis perfiles más, pero **están marcados como placeholder**:
los nombres y las biografías son inventados. Nunca bloquearon el despliegue
(el chequeo solo avisaba), y el sitio los está cambiando por seis
especialidades sin nombre ni foto.
> ⚠️ POR CONFIRMAR: los nombres, roles y experiencia reales de las otras
> personas de la cooperativa. Hasta entonces, **ningún post nombra a nadie del
> equipo que no sea José**, y se habla de "el equipo" o "la cooperativa".

- Última confirmación: pendiente

## Cifras que el sitio publica
Estas se pueden usar porque ya están publicadas en la portada, en /sobre-nosotros
y en el JSON-LD del sitio.

| Cifra | Qué es |
|---|---|
| 20+ | años de experiencia |
| 90+ | proyectos completados |
| 30+ | clientes satisfechos |
| 500M+ | documentos migrados (acumulado de todas las migraciones, no de un proyecto) |
| 7+ | profesionales en la cooperativa |

- Fuente: `website-data-shuffle/src/site.config.ts` (`stats`, `numeroDeProfesionales`)
- Última confirmación: 2026-10-30

## Redes
- LinkedIn: https://www.linkedin.com/company/data-shuffle/ (creada 2026-09-25).
  Es la que más peso tiene vendiendo a empresas.
- Facebook: https://www.facebook.com/data.shuffle (creada 2026-09-28)
- Instagram: https://www.instagram.com/data.shuffle/ (creada 2026-09-28)
- TikTok: no existe y no se va a crear por ahora.
- Perfil de Empresa en Google: hay piezas de marca hechas para él
  (`website-data-shuffle/brand/`), con coordenadas 9.012409, -79.526564.
> ⚠️ POR CONFIRMAR si el Perfil de Empresa en Google está reclamado y
> verificado, y quién lo administra.

- Fuente: `website-data-shuffle/src/social.config.ts` y `brand/README.md`
- Última confirmación: 2026-10-30

## Medición instalada en el sitio
- Google Analytics 4: `G-NREDG185HK`
- Google Ads: `AW-18466592069`, con conversiones `whatsapp` y `formulario`
- Meta Pixel: `1689401399359995`
- Metricool tracker: hash `524fe9fada2f5b88c0c39cb59d193e24`
- El formulario de /contacto entra por Web3Forms y llega a
  jlvieyra@data-shuffle.com
- Fuente: `website-data-shuffle/src/analytics.config.ts`
- Última confirmación: 2026-10-30
