# Presence tool: expert marketing review (2026-12-12)

Scope: the checklist (177 items, 99 essential / 54 recommended / 24 optional, 24 sections), the landing promises
(`landing/content.ts`) and the plans (`docs/PRODUCT-PLANS.md`). The internal publishing feature is out of scope.
Method: read the outline and a few items; no live testing of the scan. Item ids are in `[brackets]`.

## 1. Verdict

The checklist is strong on foundations (accounts, domain, email authentication, legal, structured data, AI answers)
and unusually current (AI search, Consent Mode, Apple Business). Its weakness is not coverage but **shape**: it is a
one-time setup guide for a technical-minded owner, while the typical Panamanian SME (restaurant, clinic, shop,
contractor, salon) wins or loses on four things: Google Maps ranking, WhatsApp response speed, reviews, and
Instagram/Facebook activity. Those four are present but buried among 177 items, and nothing measures whether the
owner is getting more calls, messages and visits afterward. The product sells "we keep track" and "monthly check",
but the tracking is a tick-box, not a result.

Also: the landing says "about 150 tasks"; the real count is 177. And "six groups" on the landing do not match the 24
sections or the 7 internal groups (base, web, local, redes, crecimiento, automatizacion). Align the copy.

## 2. What is missing

### 2.1 Local and marketplace platforms (Panama-relevant)

| Gap | Why it matters | Suggested item (section) |
|---|---|---|
| Google Maps ranking factors beyond the profile | Most local leads come from the map pack. Today: GBP items are setup only. | "Palabras clave locales en el perfil y categorías secundarias" (extend `gbp-datos-principales`), "Mapa de competidores locales" (new, Perfil de Empresa) |
| Delivery and food marketplaces | Food and retail: PedidosYa, Uber Eats, Rappi are the real storefront. Not mentioned anywhere. | New section "Plataformas de pedidos y venta" (conditional by business type): PedidosYa, Uber Eats, Rappi, Mercado Libre, Facebook Marketplace, Instagram Shop |
| Booking and reservation marketplaces | Tourism, restaurants, health: TripAdvisor, Booking, Airbnb, OpenTable-like, Doctoralia. `directorios-sector` is one generic item. | Split `directorios-sector` into sector packs (restaurantes, hotelería/turismo, salud, legal, inmobiliaria, oficios) with named platforms |
| TripAdvisor | The review site tourists use in Panama; absent from `resenas-*`. | "Reclamar la ficha de TripAdvisor" (conditional) |
| Facebook Marketplace and Groups | Widely used for local sales and community presence in LatAm. | "Marketplace y grupos locales de Facebook" (Meta) |
| WhatsApp Channels and Communities | Cheap broadcast channel; also the status/catalogue use. `meta-whatsapp-*` stops at the app setup. | "Canal de WhatsApp o lista de difusión con consentimiento" (Meta) |
| Yelp alternatives | Yelp is weak in Panama; do not add Yelp. Use Foursquare (feeds Apple/others), Cylex, Hotfrog, Infobel and local guides. | Make `paginas-amarillas-pa` essential for service businesses, name concrete targets, add "Data aggregators (Foursquare, Cylex)" |
| Digital payments as trust signal | Yappy, Nequi-like wallets, card links: owners expect it in WhatsApp/Instagram sales. | "Medios de pago visibles (Yappy, tarjeta, enlace de pago)" (Sitio or Meta) |
| Google Maps extras | Q&A is gone, but the "Reservar", "Pedir", "Menú" links, products and the Google Posts/offers matter. Partly in `gbp-servicios-atributos`. | Add explicit "Enlace de menú y de pedido" and "Ofertas/eventos" |
| Instagram depth | Only profile, highlights, link (`meta-instagram-*`). No content format guidance (Reels), collab, Broadcast channel, location tag, Instagram SEO (keywords in name/bio/alt text), Shop. | "Palabras clave y ubicación en Instagram", "Reels: 3 formatos repetibles" |
| TikTok | 4 setup items only; no location/TikTok Shop/"search" use. Fine as optional, but needs a "should I?" gate (see 4.4). | Add decision item up front |
| Google ecosystem | Missing: Google Merchant free listings (only paid framing in `merchant-center`), YouTube as local search, Google Maps photos by customers, "Google Posts" cadence. | Reframe `merchant-center` as free product listings |
| Telephony and call tracking | Calls are the main conversion for trades/clinics; no call tracking or missed-call process. | "Número de seguimiento o registro de llamadas" |
| Reputation beyond Google | Facebook recommendations, Apple ratings (`apple-calificaciones` exists), TripAdvisor, sector sites. | Consolidate in `resenas-monitoreo` with a channel list |
| Local link building | `ia-menciones` and `camaras-gremios` touch this; no explicit local citations/PR plan (newspapers, chambers, universities, event sponsors). | "Cinco menciones locales con enlace al año" |

### 2.2 Website and conversion

- No "above the fold" conversion audit: is there a clear offer, phone, WhatsApp, map and hours in the first screen?
  `canales-contacto` checks existence only. Add "Primera pantalla: qué haces, dónde, cómo contactarte".
- No testimonials/social proof item on the site (reviews embedded, logos, case studies). Important for trust.
- No "página por servicio y por zona" item (service x neighbourhood landing pages) which is the core local SEO
  tactic; `arquitectura-paginas` and `plan-contenidos` do not say it.
- No "Quiénes somos / equipo" trust page, and no price/FAQ transparency item (owners fear showing prices).
- No Google Maps embed + directions link on the contact page (small, high value, easy).
- No privacy-safe lead-form spam protection or form delivery test (forms silently failing is very common).

### 2.3 Brand and foundations

- No competitor snapshot (who ranks, what do they do). One-page "Competidores locales" would sharpen priorities and
  powers the before/after story.
- No customer/audience definition item (who, where, which channels). The onboarding questions ask it, but there is no
  task that stores it as brand "voz y público" to feed every bio, and the brand kit stops at logo/images.
- No brand voice and tone item, no colour/typography record, no short "Pitch de 1 línea" (a 3-line description is in
  `descripcion-base`, but a slogan is not).
- No offline-to-online items: QR on receipts/windows/menus pointing to the review link and WhatsApp
  (`meta-whatsapp-enlaces` mentions a QR, `resenas-proceso` should too), signage showing the handle, business cards,
  vehicle/uniform branding. For Panamanian SMEs this is where reviews and followers actually come from.
- No seasonality item (Carnaval, Navidad, Día de la Madre, vacations, rainy season): a yearly promo calendar.

### 2.4 Operations

- No inventory of a "quick wins in the first 7 days" path (see 6.1).
- No "response speed" measurement item (WhatsApp, Messenger, calls): `operacion-respuesta` is a policy, not a number.
- No staff training/ownership item ("who answers WhatsApp when the owner is off").
- No backup of the social accounts' content and contacts (export of WhatsApp customers, Instagram archive).

## 3. Redundant, mislabelled or wrongly prioritised

Redundancy (merge or make one a "see also"):
- `ga4-consentimiento` duplicates `consent-mode-v2` and overlaps `aviso-cookies`. Three items for one task; merge
  into one "Cookies y consentimiento (banner + Consent Mode)", with Consent Mode as an advanced step shown only to
  sites that run ads or EEA traffic.
- `analitica-referencia` (Sitio) duplicates the Analítica section. Remove or turn into a pointer.
- `estrategia-cuentas`, `dos-administradores`, `inventario-accesos` and `operacion-auditoria-accesos` are four
  items for one concept. Keep two: "Cuentas de la empresa y dos administradores" and the quarterly audit.
- `meta-facebook-accesos`, `meta-socios-agencia` and `meta-portfolio` overlap on access.
- `meta-whatsapp-perfil` / `meta-whatsapp-mensajes` and `mensajes-meta-automaticos` / `mensajes-faq` split the same
  topic across Redes and Automatización. Say once where it lives.
- `seguimiento-pedir-resena` and `resenas-proceso` are the same process, manual then automated; link them as one
  item with two levels.
- `dkim`, `spf`, `dmarc`: three items to the owner for one outcome ("mi correo no cae en spam"). Present as one task
  with three checks, and drive it from the automatic check (see 5).
- `datos-estructurados-negocio` and `datos-estructurados-sitio`, plus `canonicas`, `robots-txt`, `sitemap-xml`:
  keep for developers, but hide from owners (see 4).

Priority problems (priority is essential 99 / recommended 54 / optional 24; 56% essential dilutes the word):
- Too many `essential` items for a 5-person shop. Essential should mean "without it you lose customers or money this
  quarter": GBP (`google-business-profile`, `gbp-datos-principales`, `gbp-resenas`), WhatsApp (`meta-whatsapp-*`),
  `nap-canonico`, HTTPS, mobile, contact channels, `resenas-proceso`, email authentication, Facebook/Instagram
  profile. Legal items like `inventario-datos-personales`, `custodios-proveedores`, `seguridad-brechas`,
  `revision-legal-periodica` are important for a business that stores personal data but are not first-month tasks.
  Target about 35 essential.
- `indexnow`, `microsoft-clarity`, `bing-webmaster-tools`, `ia-bing-copilot`, `microsoft-advertising`: Bing share
  is small in Panama (mobile is Google/Apple). Keep optional, or make them follow-ups after Google basics.
- `waze` is "recommended"; for businesses with customers who drive (restaurants, clinics, workshops) it is
  essential and is a 10-minute task in Panama traffic reality. Conditional by business type.
- `paginas-amarillas-pa` is optional; local directories are a minor ranking factor but quick NAP wins.
  Hold at recommended.
- `meta-one-verificado` and `linkedin-showcase` and `otras-threads`/`otras-x`/`otras-pinterest`: fine as optional;
  `otras-threads` should not be "recommended" for a local business. Downgrade.
- `ia-monitoreo` is "recommended" but is the only item that proves AI-answer visibility; it belongs in the monthly
  routine (section 6), not in setup.
- Advertising section: accounts without campaigns are premature for most owners. Keep only `google-ads-cuenta`,
  `meta-pixel-capi` when they plan ads; hide the rest by default.
- `crm-*`, `conectores-*`, `mensajes-asistente` are for growth-stage teams. Show only when the profile says "more than
  X inquiries a week" or after setup completes.

## 4. Too technical for a non-technical owner

1. **Hide developer-only items by default**, show them as "Para tu desarrollador" with one button that copies the
   brief (already promised): `canonicas`, `robots-txt`, `sitemap-xml`, `hreflang`, `datos-estructurados-*`,
   `errores-redirecciones`, `core-web-vitals`, `dns-gestion`, `dkim`, `spf`, `dmarc`, `gtm-contenedor`,
   `ga4-eventos-clave`, `ga4-vinculaciones`, `consent-mode-v2`, `indexnow`, `meta-pixel-capi`,
   `tiktok-pixel-events-api`, `linkedin-insight-campaign`, `monitoreo-respaldos`.
2. **Rename in owner language**: "SPF/DKIM/DMARC" to "Que tus correos lleguen a la bandeja"; "Core Web Vitals" to "Que
   tu sitio cargue rápido en el celular"; "Datos estructurados" to "Que Google muestre tu horario y reseñas";
   "hreflang" to "Sitio en español e inglés"; "robots.txt" to "Dejar que Google lea tu sitio".
3. **One decision wizard per platform**: before 8 TikTok or 18 Meta items, ask "¿Quieres estar en TikTok?" with a
   recommendation from the business profile (sector, team, time per week). A "no" archives the section. The Meta
   section (17 items) should open with a "recommended path in 5 steps" and keep the rest as an "advanced" tab.
4. **Group the wording**: the legal section talks of RGPD, LGPD, CCPA, PIPEDA for a Panama bakery. Panama's own
   data law (Ley 81 de 2019) should be the default and others shown only if the profile has customers there. The
   section intro should not open with a list of foreign laws.
5. **Time-box each task** (the landing promises "cuánto toma"); add a "5 min / 30 min / 1 h / half-day" and a visible
   "Hoy puedes hacer" strip of three tasks, not a list of 99.
6. **Progress by outcome, not by count**: "Apareces en Google Maps: sí/no", "Recibes mensajes por WhatsApp: sí/no",
   "Tu correo llega: sí/no" ("5 semáforos") instead of "42 of 177 tasks".

## 5. What the tool should verify or automate itself

The scan already reads the home page and runs HTTPS/speed checks without AI. Extend it to produce **semáforos with
evidence**, re-run monthly, and tick items automatically (the owner confirms). All of these are free or cheap and
need no credentials from the owner:

| Check | Auto-tick / alert for item | How |
|---|---|---|
| HTTPS, redirects www/http, certificate expiry date | `hosting-https`, `errores-redirecciones` | HTTP fetch, TLS read |
| Domain expiry, registrar, lock | `dominio-renovacion-bloqueo` | RDAP/WHOIS (expiry alert 60/30/7 days) |
| SPF, DKIM (common selectors), DMARC policy, MX | `spf`, `dkim`, `dmarc`, `correo-dominio` | DNS lookups |
| Mobile viewport, title, meta description, H1, canonical, hreflang, robots, sitemap, noindex | `diseno-movil`, `titulos-meta`, `encabezados-contenido`, `canonicas`, `robots-txt`, `sitemap-xml`, `hreflang` | HTML parse |
| Alt text coverage, image weight | `imagenes-optimizadas` | HTML parse |
| JSON-LD present and valid (Organization/LocalBusiness) | `datos-estructurados-*` | Parse; Rich Results rules |
| Open Graph, favicon, 404 behaviour | `open-graph`, `favicon-iconos`, `errores-redirecciones` | Fetch |
| Core Web Vitals (field data) | `core-web-vitals` | PageSpeed Insights API / CrUX (free key) |
| AI crawlers allowed in robots.txt (GPTBot, ClaudeBot, PerplexityBot, Google-Extended policy) | `ia-acceso-rastreadores` | Parse robots.txt; also `llms.txt` presence if adopted |
| GA4, GTM, Meta pixel, Clarity, cookie banner scripts detected | `ga4-propiedad`, `gtm-contenedor`, `meta-pixel-capi`, `microsoft-clarity`, `aviso-cookies` | Script/network detection on page |
| Verification meta tags/DNS TXT for Search Console, Bing, Meta domain | `search-console`, `bing-webmaster-tools`, `meta-dominio` | Page + DNS |
| WhatsApp link (wa.me), tel: link, form present, contact visible | `canales-contacto` | HTML parse; wa.me link format |
| Privacy policy, terms, cookies page links in the footer | `politica-privacidad`, `terminos-uso` | Link text detection |
| NAP on site vs what the owner entered (name, phone, address format) | `nap-canonico`, `auditoria-nap` | Compare scan vs canonical record |
| Social links on the site that return 404, or are missing | `otras-reservar-usuario`, `meta-instagram-vinculo` | Fetch social URLs (status only) |
| Broken links, mixed content, redirect chains | `enlaces-internos`, `hosting-https` | Crawl 20-50 pages |
| Uptime | `monitoreo-respaldos` | Simple HTTP ping every 5 min (also a retention feature) |
| Public Google Places data (name, rating, review count, hours, photos count) via Places API | `google-business-profile`, `gbp-*`, `gbp-resenas` | Places API text search by name+address (cost per call, cache) |
| Review count/rating snapshots per month | `resenas-monitoreo` | Places API; for Facebook only with owner connection |
| Search Console and GA4 data | `search-console-informes`, `ga4-*` | Optional OAuth read-only (see 7); big value |
| Social profile completeness (public bio, link, avatar) | `meta-instagram-perfil`, `linkedin-informacion` | Limited by scraping rules; prefer manual confirm with a link check |

Rule: the tool proposes ("detectamos DMARC en p=none"), the owner confirms or fixes; items stay manual when the
platform forbids scraping (Instagram, TikTok, Facebook). Never claim a verified state it cannot prove.

Other automation: a **"Mi prompt para ChatGPT/Gemini"** and the "ficha para desarrollador" already planned should be
joined by copy-ready texts generated from the brand data: GBP description, Instagram bio (150 chars), LinkedIn About,
WhatsApp greeting, Google Post drafts, review-reply templates (positive/negative), 12 post ideas. These are the
highest value AI outputs for a non-technical owner and are cheap to produce once the profile exists.

## 6. Ongoing monthly work the tool must drive

Today the only recurring items are `operacion-auditoria-accesos`, `revision-legal-periodica`, `ia-monitoreo`,
`operacion-reporte-mensual` and `email-entregabilidad`. The plans promise "Revisión mensual y alertas" for paid
tiers, which is the actual retention product, but nothing defines it. Proposal: a **monthly routine of 8 to 10
tasks, 45 minutes, generated each month**, with a due date and an email/WhatsApp reminder:

1. Re-scan the site, show changes since last month (new errors, fixed items, expiry dates).
2. Reviews: count and rating delta, unanswered reviews (list), "pide 5 reseñas esta semana" target.
3. Google Business Profile: 2 posts, check hours (holidays, Panama public holidays pre-filled), upload 3 new photos,
   check for edits suggested by users and for duplicate listings.
4. Social: publish at least N posts (N from chosen cadence), answer pending comments and DMs.
5. WhatsApp: review message templates, response time, labels cleanup; send one broadcast if consented.
6. Content: one blog/FAQ answer page (`plan-contenidos`, `ia-contenido-respuestas`) with a suggested topic from
   Search Console queries or customer questions.
7. AI answers check (`ia-monitoreo`): 5 fixed questions, record whether the business is named, competitors named,
   and sources cited.
8. Seasonality: next-60-days promo calendar prompt (holidays, school, rainy season).
9. Security and expiry: domain, SSL, plugin updates, backups tested, access removals for people who left.
10. Results: send the one-page monthly report (see 7).

Quarterly: access audit (`operacion-auditoria-accesos`), NAP audit (`auditoria-nap`), competitor snapshot, review
of the keyword list. Yearly: legal review, brand refresh, domain renewal, photo shoot.

Presentation: a "Este mes" tab separate from the setup checklist; setup tasks stay done, the routine renews. Without
this the product is one-time and churns after month 2.

## 7. Making results measurable (before/after)

The biggest missing product feature. The customer's question is "¿me sirvió?"; the tool needs numbers.

1. **Baseline at sign-up (day 0 snapshot)**, stored and shown beside the current value: scan score, PageSpeed mobile
   score, Google rating and review count, GBP photo count, indexed pages (site: estimate or Search Console),
   email authentication status, number of social profiles complete, AI answers visibility (5 test questions).
2. **Presence score (0 to 100) with five sub-scores**: Encontrable (maps and search), Confiable (reviews, HTTPS,
   legal), Contactable (WhatsApp, forms, hours), Activo (posting, response time), Medible (analytics). Show delta since
   day 0 and since last month. Cheap to compute from the checks in section 5.
3. **Outcome inputs the owner can enter in 30 seconds monthly**: leads/calls/WhatsApp chats received, new customers,
   revenue range (optional), and "¿cómo te encontraron?" tally. These are the numbers that actually matter and
   no API gives them for small shops.
4. **Connect read-only data sources (optional, OAuth)**: Search Console (clicks, impressions, top queries),
   GA4 (sessions, key events, channel), Google Business Profile Performance API (calls, direction requests,
   website clicks, messages, searches views), Meta Insights (reach, followers, WhatsApp clicks). These make the
   report real. Fallback manual entry for owners who will not connect.
5. **UTM and trackable links built in**: generate links (`operacion-utm`) automatically per channel, plus a QR and
   short link for the review request, the WhatsApp number (`wa.me` with a pre-filled message tagged by source) and the
   menu. Count clicks on the short link so even without GA4 the owner sees "30 personas escanearon tu QR".
6. **Monthly report (PDF/email), with the branded version for Agencia**: score changes, tasks completed, results
   inputs, three wins, three next actions, and a plain-language note. The same data via the planned API/MCP
   (`GET /v1/companies/:id/metrics`) so agencies and Claude users can pull it.
7. **Task-to-result attribution light**: when a task is completed (for example `google-business-profile`), record the
   date; the report overlays the metric curves with the dates the tasks were done ("Después de completar tus
   fotos, las visitas a la ficha subieron 18%"). Annotate, do not claim causality.
8. **Benchmark against 3 competitors** entered by the owner (rating, review count, followers, website speed). Easily
   automated with Places API and PageSpeed; a strong motivator ("te faltan 38 reseñas para alcanzar a X").
9. **Goal setting during onboarding**: "llamadas, mensajes, reservas, visitas a la tienda" as the goal, and the
   dashboard and report center on that one metric.

## 8. Product and positioning notes

- Landing "Precios": Free is the guide, Esencial ($6) adds AI plan, API/MCP, monthly re-scan and alerts. To a small
  owner the API/MCP line is noise and does not explain the value; headline the **monthly check, alerts (domain
  expiry, spam, review drop, site down) and the results report**. Move API/MCP into a "Para desarrolladores" row.
- Free plan removes AI but keeps the full guide: right. Make the **day-0 baseline and score free** (acquisition
  hook, shareable "tu presencia: 43/100") and charge for monthly tracking and alerts (retention).
- Agencia ($40, 10 clients): the real value is a client-facing report and a white-label audit page. Add a public
  "auditoría" PDF the agency can send a prospect (lead generation for them). Currently only "Reportes con tu marca".
- Testimonials are placeholders; the landing note says paid plans are "pronto". Replace placeholders with real
  pilots quickly (a before/after of Data-Shuffle's own presence is a free case study).
- The FAQ "¿Es solo para Panamá?" answers "any Spanish speaker". The checklist is Panama-leaning (Waze, Páginas
  Amarillas PA, Apple Business); keep the default country packs honest and add Mexico/Colombia/Costa Rica packs later
  rather than claim a generic fit.
- AI-answers section is a differentiator; keep it prominent, but frame it as "when someone asks ChatGPT 'mejor X en
  Panamá', do they find you?" and give a monthly test.
- Trust: the tool asks for documents and business data; show a short "qué guardamos y qué no" statement near upload.

## 9. Prioritised plan: top 10 changes

| # | Change | Effort | Impact |
|---|---|---|---|
| 1 | **Day-0 baseline + presence score (5 sub-scores) + monthly delta**, free tier gets the baseline, paid gets tracking. Built from section 5 checks (rating/reviews via Places API, PageSpeed, email auth, site checks). | M | Very high: proves value, hook for sign-up, core of retention and the report |
| 2 | **Monthly "Este mes" routine (8 to 10 tasks) with reminders** and the re-scan with alerts (domain/SSL expiry, DMARC change, site down, review drop, unanswered reviews). Makes "revisión mensual y alertas" real. | M | Very high: reduces churn, justifies $6 to $40 |
| 3 | **Re-prioritise and slim the default view**: essential down to about 35, "Hoy puedes hacer" strip of 3, outcome semáforos instead of task counts, hide developer-only items behind "Para tu desarrollador". Rename the technical titles in owner language (section 4). | S | High: lowers abandonment of a 177-item list |
| 4 | **Business-type packs (conditional items)**: restaurante/food (PedidosYa, Uber Eats, Rappi, menu link, Waze essential), tourism (TripAdvisor, Booking), health, trades, retail/Marketplace. One wizard question at onboarding hides irrelevant sections (TikTok, LinkedIn, Merchant, CRM). | M | High: relevance in Panama, fixes the generic `directorios-sector` |
| 5 | **Automatic checks that tick items** (section 5 table; start with SPF/DKIM/DMARC, HTTPS, meta tags, robots/sitemap, JSON-LD, AI crawlers, analytics detection, wa.me/tel links, NAP on site vs canonical). | M | High: less owner work, trust, fewer "I did it" lies |
| 6 | **Copy generator from the brand data**: GBP description, Instagram bio, LinkedIn About, WhatsApp greeting and away messages, review reply templates, 12 post ideas, Google Post drafts. Powers Esencial AI value and the free "generate a prompt". | S/M | High: turns advice into finished assets |
| 7 | **Local conversion and review engine**: QR + short link with click counts for review request and WhatsApp (with tagged `wa.me`), review-request message templates, offline-to-online item (QR at checkout), Maps embed on the contact page, GBP ranking items (secondary categories, service areas, local keywords), service x zone landing pages. | M | High: reviews and WhatsApp are the main local leads |
| 8 | **Optional read-only data connections**: Search Console, GA4, GBP Performance API, Meta Insights; manual entry fallback for leads/calls ("¿cuántos mensajes, llamadas, clientes nuevos?"). Feed the monthly report and the API/MCP. | L | High: real before/after, enables attribution annotations |
| 9 | **Merge redundant items** (cookies and consent x3, access x4, DKIM/SPF/DMARC x3, review process x2, WhatsApp x3, analytics reference), fix the count/groups on the landing (177 items, not "150"), default the legal section to Ley 81 de 2019 for Panama and show other laws only when relevant. | S | Medium: cleaner product and honest copy |
| 10 | **Competitor benchmark and shareable audit PDF** (3 local competitors: rating, reviews, site speed, followers) and a public audit page for Agencia (lead-gen for agencies). Reposition pricing copy around monthly check, alerts and report; move API/MCP to a developer row. | M | Medium/high: motivation, upsell to Agencia, clearer pricing story |

Order of attack: 3 and 9 (quick, S) now, then 1 and 5 together (same data), then 2, 6, 4, 7, 10, and 8 last because
it needs OAuth review by Google/Meta.

## 10. Risks and caveats

- Places API, PageSpeed and Search Console have quotas and costs; cache results and run on the monthly cycle only.
- Do not scrape Instagram/Facebook/TikTok; use user-confirmed states or official OAuth.
- Legal items must keep the "no sustituye a un abogado" note; verify Panama specifics (Ley 81 de 2019 and its
  regulation) with local counsel before shipping defaults. Facts in this review about platforms (e.g. Q&A removal,
  Meta product names, Apple Business) should be re-checked at build time since they change often.
- Attribution claims must stay as annotations, not causal promises, to avoid over-selling.
