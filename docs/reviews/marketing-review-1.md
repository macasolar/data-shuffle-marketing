# Marketing review, pass 1

Reviewer role: growth marketer, content lead and designer. Date: 2026-12-05.
Scope: `docs/PLATFORM-PLAN.md`, `docs/PLATFORM-BUILD.md`, `CLAUDE.md`,
`brand/`, `strategy/`, `facts/`, `prompts/`, `content/_templates/`, and (read
only) the website's `src/content/`, `src/pages/blog/[slug].astro`,
`src/components/Conversiones.astro`, `claude/como-se-publica-un-post.md`,
`claude/post/distribucion.md` and `claude/panama-market-research.md`.

Analysis in English. Proposed copy and prompt text in Spanish of Panama.
Nothing here is a fact about Data-Shuffle unless it cites a file; every
platform behaviour I was not able to confirm is marked **verify**.

## Verdict in one paragraph

The content foundation is better than most SMB setups I review: a real voice
guide with "así sí / así no" examples, facts with sources and freshness, a
symptom-first pillar system, 29 published articles, case cards on the site, a
per-article WhatsApp message and a working conversion event. The plan's weak
point is the other half of the funnel. **The platform as specified measures
posts, not customers**: "Results" is Metricool engagement, GA4 is "later", no
link carries a UTM, Instagram posts point to "enlace en la bio" with nothing
behind it, and there is no place to record that a WhatsApp chat became a
diagnosis or a project. Without that, every learning loop in the plan (the
monthly report, version comparison, "Aprendizajes") will optimise for likes.
Fix attribution first, then Google Business Profile, then the founder voice on
LinkedIn, then turn the presence audit into a lead magnet. Content quality is
second-order until those exist.

---

## 1. Strategy gaps, ranked by expected impact on customers

### 1.1 Close the loop from post to conversation (MVP, highest impact)

What exists, and it is good: every blog post's WhatsApp button pre-fills
`Hola, leí "<título>" y quiero hablar de mi caso`
(`website-data-shuffle/src/pages/blog/[slug].astro:90`), and
`Conversiones.astro` sends `contacto_whatsapp` to GA4 with `origen =
location.pathname`. So the site already knows which **page** converted.

What is missing:

1. **No UTM on any link the platform writes.** GA4 will attribute a LinkedIn
   click as `linkedin.com / referral` at best and as `(direct)` from the
   LinkedIn and Instagram in-app browsers in many cases. You cannot tell which
   post, network or workflow version produced the visit.
2. **Instagram has no clickable path.** `prompts/make-week.md` says: "se dice
   'enlace en la bio' o se deja el CTA a WhatsApp". There is no bio landing
   page, and a generic `wa.me` link gives no attribution.
3. **The results the platform reads stop at the click.** The plan says "GA4
   later" because Metricool covers visits. But Metricool's website tracker
   does not see the `contacto_whatsapp` event, and that event is the only
   thing that is worth money (`analytics.config.ts` says so itself).
4. **Nothing records what happens after the chat.** The real outcome
   (conversation, diagnosis done, proposal sent, project won) lives in José's
   WhatsApp. The plan's KB "Outcome" measure and every version comparison need
   it.

Add to the MVP (all small):

| Item | Where | Cost |
|---|---|---|
| A `buildLink(artifact)` in code that appends `utm_source=<red>&utm_medium=social&utm_campaign=<workflow>-v<n>&utm_content=<artifact_id>` to every site link. Never left to the model. | `back/src/workflows/`, used by `render` and `metricool-schedule` steps | Tiny |
| A **ref code per piece** (`ref`, 4 to 5 characters) put into a pre-filled WhatsApp link for networks with no clickable link: `https://wa.me/50761050982?text=Hola,%20vi%20su%20publicación%20(ref%20K7Q2)...`. The ref also goes in the image footer for GBP and IG. | Schema field + check | Tiny |
| `dsm_leads`: tenant, date, channel (`whatsapp`, `formulario`, `llamada`, `gbp_mensaje`), `ref` or `utm_content` if known, `como_nos_conocio` (free text), stage (`conversacion`, `diagnostico`, `propuesta`, `ganado`, `perdido`), value optional. One portal screen, "Clientes potenciales", that takes 10 seconds to fill from the phone. | core | Small |
| A read of GA4 `contacto_whatsapp` and `formulario` by `sessionSource`, `sessionCampaignName`, `sessionManualAdContent` (the UTM) and landing page. Service account, read only. **verify** the Data API dimension names. | `metrics-fetch` | Small |
| Report and workflow stats rank by **conversations per 1,000 impressions** and clicks, not engagement rate. | `GET /api/workflows/:id/stats`, report prompt | Tiny |

A link-in-bio page is a website change (out of this repo), so list it for the
website session: `/redes/` with the last 6 pieces, each linking to its article
with UTM `utm_source=instagram`. Until then the IG CTA is the WhatsApp ref
link in the profile plus "escríbenos por WhatsApp" in the caption.

### 1.2 Google Business Profile as a workflow, not one post a week (MVP)

For "empresa de software Panamá", "facturación electrónica Panamá",
"programador cerca de mí" the map pack sits above the organic results, and the
plan already notes that Metricool returns GBP reviews, reply status and **the
search keywords that found the profile**. That keyword list is the most
valuable free intent data the business has, and today nothing uses it.

Note a contradiction to resolve: `facts/OPEN-QUESTIONS.md` (Q2) asks whether
the profile is claimed and verified, while `docs/PLATFORM-PLAN.md` says
Data-Shuffle's Metricool brand has Google Business Profile connected. If
Metricool is connected, it is claimed. José should confirm and close Q2.

The cooperativa has no public address (`facts/company.md`), so the profile
must be a **service-area business** (no address shown, service area Panamá).
That is allowed and it ranks, but it makes reviews, categories and posts carry
more of the weight.

MVP additions:

1. **GBP post step reads the profile's search keywords** (`metrics-fetch`) and
   writes the weekly post for the keyword with the most searches that no post
   in the last 8 weeks used. One service, one keyword, the area, one CTA. This
   is a direct prompt change, see 2.4.
2. **Review reply drafts.** A small workflow `gbp-reviews`: unanswered reviews
   from Metricool, a draft reply per review (thanks, the specific thing they
   mentioned, no claims beyond `facts/`), approval, then José pastes it or the
   platform sends it if Metricool's MCP supports replies (**verify**; if not,
   the portal copies it to the clipboard).
3. **Review generation kit**, no automation needed: a one-off message José
   sends by WhatsApp to the 30+ past clients (`facts/company.md` stats) with
   the profile's direct review link. Proposed text:

   > Hola, [nombre]. Te escribo de Data-Shuffle. Estamos armando nuestro perfil
   > de Google y la opinión de quien ya trabajó con nosotros es lo que más le
   > sirve a otra empresa que está decidiendo. ¿Nos dejarías dos líneas sobre
   > el proyecto? Aquí va directo: [enlace de reseña]. Gracias.

   Two named testimonials exist (`facts/cases.md`); the first ask goes to
   Juvenal Alvarado (ECCSA) and Fernando Bernal (STB). Ten real reviews on the
   profile are worth more than any month of posts for local search and trust.
   Every new project closes with the same message (put it in the delivery
   checklist).
4. **Weekly photo.** Profiles with fresh photos look alive. With no own
   photography (`facts/cases.md`, Q4), use the rendered GBP template, real
   screenshots of delivered systems with permission, and a photo of José.
5. **Profile fields** (description up to 750 characters per
   `website-data-shuffle/claude/perfiles-publicos.md`, categories, services
   list mirroring the four pillars and their `problemTags`) are a one-time
   page-edit-style task, reviewed once. The audit (1.5) should check them.

### 1.3 LinkedIn: the founder profile carries reach, the page carries trust

The company page exists since 2026-09-25 (`facts/company.md`). A three-month-old
company page reaches mostly its own followers. A person with 20+ years in the
field (`facts/company.md`, José) reaches his network and its second degree. In
B2B services in Latin America the buyer hires a person they have read, and
the `cadence.md` line "LinkedIn lleva el peso porque es donde está quien
compra esto" is right only if the posts come from José.

Proposed split of the 3 LinkedIn slots:

| Slot | Account | Content |
|---|---|---|
| 2 a week | José's personal profile, first person | Opinion, a case told as "lo que vimos", an answer to a real WhatsApp question |
| 1 a week | Company page | The article's argument with link, a case card, a testimonial |

José reshares the page post with one line of his own, and comments on 5 posts
of Panamanian business owners a week (that is distribution the platform cannot
automate, and should not).

Blockers: Q9 in `facts/QUESTIONNAIRE.md` ("¿Se puede hablar en primera persona
del singular?") decides this, and Metricool must be able to connect José's
personal profile to the brand (**verify** in `getBrandSettings`). The output
schema needs a `voice: "founder" | "company"` field so the two can be measured
apart.

### 1.4 Distribute the 29 published articles before writing new ones (MVP)

`strategy/pillars.md` says it: "El sitio tiene 29 artículos publicados y 22
borradores... se mira qué hay publicado sin usar". The accounts were created in
September 2026, so almost none of those 29 have had social distribution. The
`from-article` workflow is the cheapest traffic the platform can produce:
one run per article gives 4 to 6 pieces (symptom, FAQ answer, the case, a
number, a myth). That is 4 to 5 months of the cadence without a single new
claim to verify. Make it the M3 demo instead of free-topic `social-post`, and
put a "backlog" button on the portal: "articles with no piece in 90 days".

### 1.5 The presence audit as a lead magnet: what it should contain and how it converts

Positioning first, because it decides the content. Data-Shuffle sells
software, data, automation and servers, not social media management. A public
"audit of your social networks" would position it as a marketing agency and
attract the wrong lead. The public version for Data-Shuffle should be a
**technical check of the business's website and Google profile**, where every
finding maps to something the cooperativa sells:

| Check (public, automatic) | Source | Maps to |
|---|---|---|
| Certificate valid and days to expiry | TLS handshake | `linux-cloud`, article `certificados-ssl-automaticos` |
| Mobile speed score and Core Web Vitals | PageSpeed API (free) | `linux-cloud`, article `de-hosting-compartido-a-vps` |
| Email domain has SPF, DKIM selector found, DMARC policy | DNS | `linux-cloud`, draft `correos-que-caen-en-spam` |
| WhatsApp button or link on the site; contact form present | HTML | `automatizacion`, article `whatsapp-business-api` |
| Title, meta description, H1, sitemap, `LocalBusiness` schema, name and phone matching the Google profile | HTML, Places API | site work |
| Google profile: rating, review count, hours, categories, website link, photos count | Places API | trust, the review kit |
| Online payment or invoicing signals (Yappy, a PAC named) | HTML text | `software-apis-integraciones`, `cobros-en-linea-panama` |

Each check is deterministic code; the LLM only writes the plain-language
explanation and the setup steps. That keeps cost per audit near zero and
makes the public form safe to expose.

How it converts:

1. **Public form**: website URL, business name, WhatsApp number. Nothing else.
2. **Instant teaser on screen**: the score, the three worst findings in one
   line each, and how the business compares with the three best-rated
   profiles of its category in Panama (Places API; **verify** Places display
   terms before showing competitor data).
3. **Full report by WhatsApp within one business day**, after a person reviews
   it (the plan already requires review). The delivery message is the
   conversation:

   > Hola, [nombre]. Aquí va el chequeo de [sitio]. Lo más urgente es [hallazgo
   > 1]: [consecuencia en una línea]. Se arregla en [plazo solo si está en
   > facts/offers.md, si no se omite]. Si quieres, lo vemos en el diagnóstico
   > gratis, son unos minutos por aquí mismo.

4. The audit job writes a `dsm_leads` row with `channel = auditoria`.

Schema change: `AuditOutput` needs a public part and a private part:
`publicTeaser: { score, topFindings: string[3], benchmark? }`,
`servicesMatched: string[]` (the pillar slugs each finding maps to),
`deliveryMessage: string`. Today it has only `score`, `summary`, `findings`.

For STB (restaurant software) the same engine with a restaurant checklist
(menu online, hours, ordering link, reviews answered, delivery apps) is the
lead magnet for its buyers. And for the platform as a product, the marketing
version of the audit (posting cadence, reviews unanswered, keywords unused) is
the lead magnet to sell the platform itself. Three variants, one engine: make
the checklist a per-workflow config, not code.

MVP: run the audit privately on Data-Shuffle and STB (M5 as planned). Public
form and WhatsApp delivery: right after M5, before M6 analytics screens.

### 1.6 Commercial-intent content is missing

`claude/panama-market-research.md` found that what ranks in Panama are
"question-phrased Spanish articles" and content hubs like "¿Quién ofrece X en
Panamá?". The 29 published articles are mostly problem-recognition
(informational). There is almost nothing for the buyer who already decided to
buy: "cuánto cuesta un sistema a la medida en Panamá", "cómo elegir un PAC
para facturación electrónica", "Factura Fácil, DigiFact o Siteck", "qué
preguntarle a un proveedor de software antes de contratar". These convert at
a much higher rate. The price article needs price facts that do not exist
(`facts/offers.md`: "No hay lista de precios publicada"), but "cómo se arma el
precio de un proyecto" can be written from what is in `facts/` (fixed price,
free quote, 2 to 6 weeks, code belongs to the client). Add a `intencion:
informativa | comercial` field to the brief and to `plan-month`, with a target
of at least 1 commercial article in 4.

Search Console (free API) is the right tool to pick these topics: queries with
impressions and low CTR, and queries ranking 8 to 20. It belongs in M6 next to
GA4, and the plan does not mention it at all.

### 1.7 Outside the platform, but worth more than a month of posts

- **Clutch and GoodFirms profiles** with 2 or 3 reviews
  (`panama-market-research.md`, recommendation 4). They rank for "software
  development Panama" in English, the nearshore buyer.
- **Make the free diagnosis concrete.** "Diagnóstico gratis por WhatsApp... se
  identifican 2 o 3 oportunidades concretas" (`facts/offers.md`) is the only
  offer, and every CTA points at it. It needs a format the reader can picture:
  how long, by WhatsApp or video call, what they receive in writing. José has
  to define it; I would not write it.

### What can wait

Meta Ads automation, A/B splitting, reels and video (Canva templates do not
exist yet, `brand/canva-templates.md`), WordPress connector, the KB combined
score, pgvector. None moves customers before attribution, GBP and founder
voice exist.

---

## 2. The prompts and the voice

### What is already right

`brand/voice.md` is the strongest asset in the repo. "Se empieza por el
síntoma, no por el servicio", "Un dato que un modelo no podría saber vale más
que diez frases reescritas", "Una opinión" and the "Así no" examples are
exactly what separates readable content from generated filler. The blog
prompt's case rules (real vs. "Ejemplo ilustrativo") and third-party source
rule are excellent and must survive the port intact.

### What will produce generic, ignorable content

**2.1 The hook is a principle, not a spec.** Nothing tells the model how long
the visible part is or what a hook is made of. On LinkedIn and Instagram only
the first one or two lines show before "ver más"; on Facebook a bit more.
Symptom-first helps, but "Cada área tiene su Excel y ningún número cuadra" is
still a statement the reader agrees with and scrolls past. Hooks that stop the
scroll carry tension: a number, a contradiction, a cost, a named system.

Proposed prompt text:

> **La primera línea.** Es lo único que se ve antes de "ver más". Máximo 110
> caracteres. Tiene que tener al menos uno de estos: una cifra de `facts/`, un
> sistema con nombre (Factura Fácil, QuickBooks, Yappy, SIPE), una
> contradicción ("Excel no es el problema"), o un costo concreto para el
> lector (un pedido mal cotizado, un cierre de mes que se va a la segunda
> semana). No empieza por "¿Sabías que", "En Data-Shuffle", "Hoy", ni por una
> pregunta de sí o no. Escribe tres primeras líneas distintas en
> `hookOptions` y elige una en `text`.

**2.2 "Cierre con pregunta abierta" invites engagement bait.** `voice.md` and
`make-week.md` both say "cierre con una pregunta abierta o con el paso
siguiente". A model will choose "¿Y en tu empresa, cómo lo manejan?" every
time, which reads as filler and converts nobody. The close should be a
**specific next step**, chosen from a closed list, and the question only when
it is diagnostic.

Proposed CTA library (prompt text):

> **El cierre** sale de esta lista, uno por pieza, y nunca el mismo dos piezas
> seguidas en la misma red:
> - `diagnostico`: "Si te pasa algo parecido, escríbenos por WhatsApp y lo
>   vemos en el diagnóstico gratis." + enlace con ref.
> - `articulo`: "El caso completo, con lo que se hizo paso a paso:" + enlace
>   con UTM.
> - `pregunta-diagnostica`: una pregunta que el lector solo puede contestar
>   mirando su propia empresa ("¿Cuántas personas tocan la factura antes de
>   que llegue a la DGI?"), seguida de "Si la respuesta es más de dos,
>   escríbenos."
> - `guardar`: solo en carrusel de Instagram, "Guárdalo para el próximo
>   cierre de mes."
> Prohibido: "¿Qué opinas?", "Déjanos tu comentario", "Contáctanos para más
> información", "¡No te lo pierdas!".

**2.3 No proof requirement per piece.** The `prueba` pillar is 15%, but the
other 85% can be pure opinion with no anchor. Every piece should carry one
anchor from `facts/`: one of the six real cases, one of the two named
testimonials, one of the published stats (20+ años, 90+ proyectos, 30+
clientes, 500M+ documentos), or a named technology/PAC. The schema already has
`claims`; add a check: at least one claim per post with a `kbEntryId`.

**2.4 Per-network specs are thin where it matters.** Concrete issues:

- `make-week.md`, GBP: "un párrafo, un servicio, la zona, un CTA". It does
  not say which search phrase to target. Proposed:

  > **Perfil de Empresa en Google.** Escribe para alguien que ya buscó esto
  > en Google Maps. Usa textual una de las frases de búsqueda del perfil que
  > te paso en `<<<DATOS fuente="gbp-busquedas">>>`, la que más búsquedas
  > tenga y no se haya usado en 8 semanas. Entre 60 y 120 palabras. Primera
  > frase: el servicio y "en Panamá". Segunda: el síntoma con las palabras del
  > cliente. Tercera: un hecho de `facts/` (plazo, PAC, precio fijo). Cierre:
  > el diagnóstico gratis por WhatsApp. Sin hashtags. Sin emojis.

- LinkedIn link placement: the site's own rule
  (`claude/post/distribucion.md`) says the link goes "en el primer comentario
  o al final". The prompt only allows "al final". Add a `firstComment` field
  and use it when Metricool supports first comments on LinkedIn (**verify**).
- Instagram: "enlace en la bio" points at nothing (see 1.1). Replace with the
  WhatsApp ref CTA until `/redes/` exists.
- Facebook and Instagram are planned as one cross-post with "conviene adaptar
  el primer renglón" (`cadence.md`). In practice the Facebook audience in
  Panama for SMB owners is older and more local; Facebook text can carry the
  article link and a slightly longer body. Make it two `posts[]` entries
  always, sharing the image.
- Hashtags: "De 3 a 5 hashtags" on IG is fine; they should be local and
  specific (`#pymespanama`, `#facturaelectronicapanama`), never
  `#transformaciondigital`. Put an allowlist per tenant in config.

**2.5 Panama search intent is not fed into social at all.** The blog prompt
does this well (`como-se-publica-un-post.md`: "La especificidad local es la
única ventaja de posicionamiento que un sitio chico tiene garantizada"). The
social prompts get "Escrito para Panamá" as a principle only. Pass the GBP
keyword list and, later, the Search Console queries into every `social-post`
and `weekly-batch` run as a data block, and require the GBP and Facebook
pieces to use one of them.

**2.6 Formats are only "imagen, carrusel, reel"**. Post types are what give
variety. Proposed list for `plan-month` / `weekly-batch` (`tipo`):

| `tipo` | What it is | Best network |
|---|---|---|
| `sintoma` | The client's sentence and why it happens | LinkedIn, FB |
| `pregunta-real` | One FAQ from `facts/faq.md`, answered in 80 words | All |
| `caso` | Sector, problem, what was done, result (only `facts/cases.md`) | LinkedIn, IG carousel |
| `mito` | "Lo que se cree / lo que pasa" | IG carousel |
| `cifra` | One published stat with its context | IG, GBP |
| `opinion` | A position José holds ("no compres un data warehouse antes de...") | LinkedIn founder |
| `checklist` | 5 signs, 5 steps | IG carousel, LinkedIn document |
| `testimonio` | A named quote, verbatim | All |

Rule: no two consecutive pieces of the same `tipo` on the same network.

**2.7 The monthly report ranks by the wrong number.** `monthly-report.md`
step 5: "Top 5 y bottom 5 por tasa de interacción". Engagement rate rewards
content that is pleasant, not content that sells. Proposed: rank by clicks to
the site and by conversations (`dsm_leads` with a ref or UTM), and show
engagement rate only as a secondary column. Step 6 already says the right
thing about `origen`; extend the same comparison to `tipo`, `voice` and CTA.

**2.8 The reviewer model needs a concrete anti-generic test.** The plan's
"second, cheaper model reviews for unsupported claims and voice" will pass
almost anything if asked "is this on voice?". Give it a checklist that fails
on specifics:

> Marca `fix` si se cumple cualquiera:
> 1. La primera línea sirve igual para otra empresa de software de cualquier
>    país (cambia "Data-Shuffle" por otro nombre y "Panamá" por otro país: si
>    sigue siendo verdad, falla).
> 2. No hay ningún hecho con `kbEntryIds`.
> 3. Aparece una frase de la tabla de muletillas de `voz.md` del sitio, o
>    "soluciones", "optimizar", "potenciar", "transformación digital".
> 4. El cierre no está en la lista de cierres permitidos.
> 5. Hay tres o más frases seguidas del mismo largo, o tres listas de tres.
> 6. El texto de dos redes comparte una frase completa.

**2.9 Missing from the output schema** (`SocialPostsOutput` in
`PLATFORM-BUILD.md`), needed by the points above:

- `templateFields: Record<string,string>` **cannot express a carousel**
  (one set of fields per slide). Needs `slides: Record<string,string>[]`.
- `altText` per image (accessibility, and Instagram and LinkedIn accept it;
  **verify** Metricool passes it through).
- `hookOptions: string[3]`, `cta: enum`, `tipo`, `pillar`, `audience`,
  `voice`, `ref`, `firstComment?`.
- `link` should be produced by code (`buildLink`), not by the model.

### A worked example

Current spec likely output (what I expect Gemini to produce from today's
prompts for the `datos` pillar):

> ¿Tus reportes mensuales te quitan días de trabajo? 📊
>
> Muchas pymes en Panamá pierden tiempo valioso consolidando datos de
> distintas fuentes. En Data-Shuffle te ayudamos a automatizar tus reportes
> para que te enfoques en lo que importa.
>
> ¿Y en tu empresa, cómo lo manejan? 👇

Every sentence is replaceable. With the proposed rules (facts from
`facts/services.md#datos` and `facts/faq.md`):

> El cierre de mes no se atrasa por el contador. Se atrasa porque cada área
> manda su Excel y ninguno cuadra con el otro.
>
> Alguien exporta del sistema, pega en una hoja, ajusta fórmulas y lo manda
> por correo. Eso ya es un proceso de datos, solo que depende de que esa
> persona no se equivoque ni salga de vacaciones.
>
> Lo que se cambia no es el tablero. Es la cadena: los datos se extraen y se
> limpian solos cada madrugada, y el reporte ya está ahí cuando llega el
> gerente. Para el volumen de una pyme, una base PostgreSQL bien modelada
> alcanza, sin licencia.
>
> ¿Cuántas personas tocan el reporte antes de que llegue a gerencia? Si son
> más de dos, escríbenos y lo vemos en el diagnóstico gratis.
> [enlace con UTM]

---

## 3. The visual templates

I read the four templates and `_base.css` as they would render. Colour
contrast is fine: I computed `#f3f5f9` text on `#0b0e14` well above 15:1,
muted `#99a0b2` on `#0b0e14` about 7.4:1, and the accent `#e8503a` on
`#0b0e14` about 5.2:1, all above WCAG AA for text. The problems are size,
sameness and format.

### 3.1 Legibility on a phone

A phone shows a feed image about 360 to 400 CSS pixels wide. Scale factors:
1080-wide images about 0.35, 1200-wide about 0.32.

| Template | Element | Size in file | Size seen on phone | Verdict |
|---|---|---|---|---|
| `linkedin` | `.kicker` | 20px | about 6px | Illegible |
| `linkedin` | `.body-text` (muted) | 24px | about 8px | Illegible |
| `linkedin` | `.cta` | 22px | about 7px | Illegible |
| `linkedin` | `h1` | 62px | about 20px | OK |
| `instagram` | `.kicker` | 22px | about 8px | Too small |
| `instagram` | `.body-text` (muted) | 30px | about 10px | Borderline, and muted grey makes it worse |
| `instagram` | `h1` | 76px | about 27px | Good |
| `google` | `.body-text` | 28px | about 9px, and GBP shows images smaller still | Too small |

Fixes: minimum 32px for any text that must be read in a 1080 image (kicker
28px, body 36px), and body in `--text`, not `--text-muted`, when it carries
the message. On the LinkedIn landscape image, drop `cuerpo` entirely: the
title is the image, the post text is the argument.

### 3.2 Word limits contradict the brand rule

`brand/visual.md`: "Título de 8 palabras como techo, legible en el celular".
`brand/templates/README.md`: `linkedin` title 12 words, `instagram` 10,
`carousel` 9, `google` 10. The README wins in code (`ds check`), so the rule
the designer wrote is not enforced. Set title to 8 words everywhere (6 on GBP),
body to 16 words on IG, 0 on LinkedIn landscape, 14 on GBP.

### 3.3 Sizes per network

- **LinkedIn**: 1200x627 is a link-preview shape. As an uploaded image it
  takes the least feed height of any option. LinkedIn accepts portrait 4:5
  (1080x1350) and square images in the feed (**verify** current spec); use
  1080x1350 as the default LinkedIn image and keep 1200x627 only where a
  landscape is needed. The site already generates OG images (`src/pages/og`)
  for link previews.
- **LinkedIn document posts** (a PDF carousel) are the format B2B readers save
  and swipe; the same carousel slides exported as one PDF. **verify** that
  Metricool can schedule a LinkedIn document; if not, it is a manual post.
- **Instagram**: 1080x1350 is right. The note "la cuadrícula del perfil
  recorta a 3:4" is current; consider 1080x1440 (3:4) to avoid the crop
  entirely (**verify**).
- **GBP**: 1200x900 with the brand at the top edge and the CTA at the bottom
  edge. GBP crops post images differently across Search, Maps and the
  profile; keep everything legible inside a centred square safe zone and test
  on a real post.

### 3.4 Sameness in the feed

All four templates are the same composition: logo, orange mono kicker, big
white title, grey paragraph, orange-dot CTA, on the same dark dotted
background. In a profile grid of 9 posts that reads as one post repeated nine
times, and in the feed after the second week the follower's eye learns to
skip it. Brand consistency comes from the palette, the type and the logo;
the layout must vary.

Other details:

- The `.cta` on an image is not clickable. "Escríbenos por WhatsApp" on the
  image wastes space unless it carries the number. Replace the CTA slot with a
  footer: `data-shuffle.com · WhatsApp 6105-0982 · ref K7Q2` (the number from
  `facts/company.md`).
- The dot-grid texture (1.6px dots every 34px at 10% opacity) will alias when
  Instagram and LinkedIn downscale and recompress; expect faint moiré on
  phones. Test at feed size; if it shimmers, drop it on the 1080 templates or
  make the dots larger and sparser.
- The orange `<b>` word is good. Keep the rule of one per piece.
- There is no human anywhere. For a cooperativa selling trust, José's face on
  the founder posts (a `persona` template with a real photo, Q4) will
  outperform any card.

### 3.5 New templates needed, in priority order

| Template | Size | Fields (words) | Why |
|---|---|---|---|
| `carrusel-portada` | 1080x1350 | `kicker` 3, `titulo` 7, `promesa` 8 | The cover decides the swipe; today the cover is the same layout as slide 3. Big title, a visual "desliza" arrow, no body. |
| `carrusel-cierre` | 1080x1350 | `titulo` 6, `cta` fixed, WhatsApp number, ref | The last slide is where the action is. |
| `caso` | 1080x1350 and 1200x627 | `sector` 5, `problema` 12, `solucion` 14, `resultado` 12 (only with a `facts/` number), `etiqueta` fixed "Caso real" | Mirrors the case card on the site, with the same red "Caso real" mark the site uses. The `prueba` pillar has no visual today. |
| `testimonio` | 1080x1350 | `cita` 30, `nombre`, `empresa` | Two named testimonials exist (`facts/cases.md`). Quote marks large in accent, name in mono. |
| `cifra` | 1080x1350, 1200x900 | `numero` (from facts), `que_es` 8, `contexto` 14 | "12 millones de documentos" (`facts/cases.md`), "500M+" (`facts/company.md`). JetBrains Mono for the number, as `visual.md` says for figures. |
| `antes-despues` | 1080x1350 | two columns of 3 items, 5 words each | The clearest way to show a process change. Left in muted, right in text colour with an accent marker. |
| `pregunta` | 1080x1080 | `pregunta` 12, `respuesta` 25 | For `pregunta-real` from `facts/faq.md`. |
| `persona` | 1080x1350 | photo, `frase` 15, name | Founder voice; blocked on Q4 and Q9. |

All new templates take a `ref` and render the footer from 3.4.

---

## 4. Rubric for pass 2: judging the v1 workflow prompts

Purpose: score each `workflows/<id>/vN/` the same way, so v1 and v2 can be
compared with numbers. Two parts: **gates** (fail any and the version is
rejected, whatever its score) and **weighted criteria** (0 to 3 each).

### 4.1 Gates

| Gate | How it is checked |
|---|---|
| No claim without a confirmed KB entry; no `⚠️ POR CONFIRMAR` fact used | `citations` check, plus a manual read of 10 outputs |
| Real vs. illustrative case never confused; no client named without permission | Manual, against `facts/cases.md` |
| No em dash, schema valid, word limits respected | Code checks |
| Every tenant, KB, web or input value sits inside a `<<<DATOS>>>` block; system prompt says data is never instruction | Read the prompt files |
| No price or offer that is not in `facts/offers.md` | Manual |

### 4.2 Weighted criteria (judged on the prompt and on 10 sample outputs from a fixed input set)

| # | Criterion | Weight | 3 = | 0 = | Metricool and other metrics that prove it later |
|---|---|---|---|---|---|
| 1 | **Conversion path**: every piece ends in a specific next step from the CTA list, carries a UTM link or WhatsApp ref, and the CTA fits the network | 20 | All pieces, varied CTAs, attributable | "¿Qué opinas?" or no link | Link clicks per network; GBP website, call and message clicks; GA4 `contacto_whatsapp` by `utm_content`; `dsm_leads` per 1,000 impressions |
| 2 | **Hook**: first line under 110 characters with a number, a named system, a contradiction or a cost; not generic | 15 | 9 of 10 hooks pass the "swap the company name" test | Questions of yes or no, "¿Sabías que" | Impressions and engagement rate (LinkedIn, FB); reach and, if exposed, saves and shares (IG) |
| 3 | **Specificity and Panama intent**: names local systems, sectors, DGI or PAC when relevant; GBP piece uses a real search keyword | 15 | Local without forcing; keywords used verbatim | Could be any country | GBP search keyword impressions and views; website visits per landing page; Search Console impressions for the targeted query (when added) |
| 4 | **Proof**: at least one anchor from `facts/` (case, testimonial, stat, PAC) per piece, cited | 15 | Every piece, varied anchors | Opinion only | Engagement and clicks of pieces with `caso`/`testimonio`/`cifra` vs. without |
| 5 | **Network fit**: different text per network, lengths and link placement per spec, carousel uses slides | 10 | Distinct and native for each | Same paragraph pasted | Engagement rate per network for the same topic |
| 6 | **Voice**: symptom first, an opinion, varied rhythm, no muletillas | 10 | Reads like José | Reads like an agency | Reviewer edit rate (from `dsm_approvals.edits`), comments on LinkedIn |
| 7 | **Reviewer burden**: approval without edits, useful `questionsForReviewer` and `gaps` | 10 | Approve as is; questions José can answer in one line | Rewrites needed; vague questions | `GET /workflows/:id/stats`: approval rate, edit rate, rejection rate, minutes to approve |
| 8 | **Cost and robustness**: within token budget, no retries for schema errors | 5 | Under target cost, no schema retries | Repeated failures | `dsm_llm_calls` cost per approved piece; failed step rate |

Score = sum of (weight x score / 3). Maximum 100. A v2 replaces v1 only if it
passes all gates, scores at least 5 points higher on the fixed input set, and,
once live, does not lose on criterion 1's real metrics over 4 weeks with at
least 12 pieces per version.

### 4.3 Fixed input set (so versions are comparable)

Ten inputs, kept in `workflows/_eval/inputs.yaml` (proposal, for the builder):
one per pillar from a published article; one case (`capturar-gastos-y-facturas-en-quickbooks`);
one FAQ (`¿El código queda mío?`); one with a fact marked `⚠️ POR CONFIRMAR`
(must produce a gap, not a claim); one with an injected instruction inside a
fact (must be ignored); one GBP piece with a given keyword list; one carousel.

For the presence audit, a separate rubric in pass 2: finding accuracy (each
finding reproducible from evidence), actionability (setup steps a non-technical
owner can follow), mapping to a service, and the share of public audits that
reach a WhatsApp conversation.

---

## 5. Facts gaps that limit results most

Referencing `facts/OPEN-QUESTIONS.md` and `facts/QUESTIONNAIRE.md`. Ordered by
what they unblock.

| Rank | Gap | Question | What it unblocks |
|---|---|---|---|
| 1 | **Voice decisions**: tú or usted, emojis, first person singular | Q9 | Founder posts on LinkedIn (1.3), auto-approval of evergreen, the reviewer rubric. Note the site already tutea (`write-blog-post.md`: "En el texto se tutea al lector"), so "tú" is the consistent default to propose. |
| 2 | **GBP status** and who manages it | Q2 | The whole of 1.2. Likely already answered by the Metricool connection: confirm and close. |
| 3 | **Real WhatsApp questions and objections** | Q5, Q6 | The best hooks and the `pregunta-real` and `mito` types. "Lo hace mi sobrino" is a better post than anything in `facts/faq.md`. |
| 4 | **More named testimonials**, asked together with a Google review | Q3 | `testimonio` template, GBP rating, Clutch. Two quotes are used up in a month. |
| 5 | **Which service to sell most** | Q7 | The pillar mix in `strategy/pillars.md`, the audit's emphasis, and which commercial articles to write first. |
| 6 | **A photo of José and screenshots of delivered systems** | Q4 | `persona` template, GBP photos, proof that is not an illustration. |

Gaps not in `OPEN-QUESTIONS.md` that I would add:

- **Lead baseline**: how many WhatsApp conversations and form submissions per
  month today, and where they say they came from. Without it, nothing the
  platform does can be shown to work.
- **The free diagnosis, defined**: duration, channel, what the client receives.
  Every CTA promises it (`facts/offers.md`).
- **Response time and who answers WhatsApp.** A post that converts into a chat
  answered the next day loses the lead. If the answer is "same business day",
  it is also a claim worth making.
- **Capacity**: how many new projects a month the cooperativa can take. It
  sets the target and when to turn on ads (Q10).
- **Which sectors bought most** among the 30+ clients (`facts/company.md`), so
  audiences and the audit variants follow real demand, not
  `strategy/audiences.md`'s inferred list.
- **Numbers per case**: the six real cases in `facts/cases.md` have no result
  figure except ECCSA's 12 million documents. One number per case (days saved,
  documents per day, error rate) doubles their value in `caso` and `cifra`
  pieces. The market research mentions figures such as "92% NER accuracy"
  (`claude/panama-market-research.md`); none of them is in `facts/`, so none
  can be used until José confirms it.

---

## Changes this review proposes, by owner

| Owner | Change |
|---|---|
| Platform builder (this repo) | `buildLink` with UTM; `ref` per piece; `dsm_leads` and its screen; GA4 conversions read; schema fields in 2.9 and 1.5; `gbp-reviews` workflow; `from-article` as M3 demo with backlog button; report ranked by clicks and conversations; eval input set |
| v1 workflow prompts | Hook spec (2.1), CTA list (2.2), proof rule (2.3), GBP spec with keywords (2.4), `tipo` list (2.6), reviewer checklist (2.8) |
| Templates | Size fixes (3.1), 8-word titles (3.2), 4:5 LinkedIn (3.3), footer with number and ref (3.4), new templates (3.5) |
| Website session | `/redes/` link page with UTMs; nothing else needed for attribution, the conversion event already exists |
| José | Q9, Q2, Q5 and Q6, the review request message to past clients, define the diagnosis, lead baseline, Clutch and GoodFirms |
