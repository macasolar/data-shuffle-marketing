# Marketing review, pass 2: scoring the v1 workflows

Date: 2026-12-06. Scope: every file under `workflows/*/v1/`, judged with the
rubric in `docs/reviews/marketing-review-1.md` section 4, and traced against
the code that runs them (`back/src/engine/steps/*.ts`, `back/src/engine/links.ts`,
`back/src/checks/index.ts`, `back/src/connectors/types.ts`), because a prompt
that asks for data the step never delivers scores on paper and fails in
production.

v2 versions written: `social-post`, `from-article`, `weekly-batch`,
`presence-audit`. `blog-article` has no v2 (reason in its section). No v1 file
was edited. Nothing was run; every v2 `workflow.yaml` was parsed with
`yaml.safe_load`.

## How the scores were made

- Same rubric as pass 1: gates (pass or fail), then 8 criteria scored 0 to 3
  in half points, weighted to 100.
- **Nothing runs yet**, so there are no sample outputs. Each score judges the
  prompt text plus what the code will actually feed it and do with its
  output. The v2 numbers are expected scores, to be confirmed with the fixed
  input set (pass 1, 4.3) once M1 can call a model.
- For `blog-article` criterion 5 reads "fit to the site's schema"; for
  `presence-audit` the criteria read as in pass 1 4.3: 1 = teaser and delivery
  message lead to a conversation, 2 = the teaser's first line, 3 =
  specificity of evidence, 4 = evidence accuracy, 5 = actionability of the
  setup steps.

## Summary

| Workflow | Gates | v1 | v2 (expected) | Main change in v2 |
|---|---|---|---|---|
| `social-post` | pass | 73 | 89 | WhatsApp and comment links that actually reach the post (`linkTarget: whatsapp`, `[ENLACE]`) |
| `from-article` | pass | 68 | 87 | The article's content goes in as input, one idea per network |
| `weekly-batch` | pass | 72.5 | 86 | The plan sets each piece's close: 3+ WhatsApp closes a week |
| `blog-article` | pass | 92 | no v2 | Its gaps are code, not prompt |
| `presence-audit` | pass for self-audit, **fails accuracy for a prospect** | 88 | 94 | Checks the measured domain is the one asked for; fixed scoring rule; delivery ends in a question |

The v1 prompts are good writing guidance. They carry almost everything pass 1
asked for (hooks, closed CTA list, proof per piece, post types, the GBP
recipe, the anti-generic reviewer). Their real weakness is a **contract
mismatch with the code**: three of them promise the model data that the steps
never return, and the two link rules they give produce posts with no link or
with a dangling "here is the link" comment. That is where most of the points
were lost, and it is all in criterion 1, the one weighted highest because it
is the one that brings customers.

---

## The three contract mismatches (they cost points in four workflows)

### A. "Leave it empty, the code adds WhatsApp" is false

`social-post/v1/prompts/sistema.md` (same text in `from-article` and
`weekly-batch`):

> Si el cierre es `diagnostico` y no hay página que aporte, déjalo vacío: el
> código pone el enlace de WhatsApp.

`back/src/engine/links.ts` builds a WhatsApp link only when
`linkTarget` is the literal `"whatsapp"`
(`if (target.toLowerCase() === "whatsapp") return whatsappLink(...)`), and
`finalCopy` in `metricool-schedule.ts` adds no link at all when `linkTarget`
is empty. So every `diagnostico` piece written by the v1 rule goes out with
**no link and no ref**: the one close meant to start a conversation is the one
that cannot be attributed.

The Instagram line makes it worse:

> `diagnostico` (el código añade el WhatsApp con su referencia)

Even if a link were added, a URL in an Instagram caption is not clickable and
reads as spam.

### B. The first comment announces a link that never arrives

> Si hay `linkTarget`, puedes escribir en `firstComment` una frase corta que
> presente el enlace ("El caso completo está aquí:"), sin URL; el código
> decide si el enlace va en el comentario o al final.

The code does not decide: it moves the link into the comment only if the
comment contains the marker `[ENLACE]` (`LINK_MARKER` in `links.ts`), which no
v1 prompt mentions. Following v1, LinkedIn gets the link at the end of the
text **and** a first comment saying "El caso completo está aquí:" with nothing
after it.

### C. Data the steps do not return

- `metrics-fetch` returns `{ from, to, posts, updated }`, and each post is
  `{ postId, network, clicks, impressions, interactions }`
  (`connectors/types.ts`, `MetricoolPostMetrics`). No text, no topic, no GBP
  search phrases. Yet v1 says: "las frases con las que la encuentran en su
  Perfil de Empresa en Google, las publicaciones recientes y cómo les fue"
  (`social-post`), "un artículo publicado que no salió en las publicaciones
  recientes de Metricool vale más" and "ajustada por lo que Metricool muestre
  que funciona mejor" (`weekly-batch/planificar.md`). The model cannot do any
  of this and will either ignore it or invent it.
- `site-list` returns `ContentRef = { type, id, url, title? }`. v1
  `from-article` says "Solo sabes de él lo que trae la lista (título,
  resumen, y lo demás que venga)" and asks to check it is "publicado (no
  borrador)"; `blog-article` says "Cada uno con su ruta, su título, su pilar y
  si está publicado o es borrador". There is no summary, pillar or status.
- `audit-fetch` measures `tenant.settings.domains` and `siteUrl`, not the
  `sitio` typed in the form (`engine/steps/audit-fetch.ts`). For a prospect
  the audit would describe the tenant's own site under the prospect's name.

---

## social-post: v1 73, v2 89

**Gates.** Pass. Claims cite `kbEntryIds`, gaps instead of guesses, real vs.
illustrative rules ("Un caso es real solo si una entrada de `facts` lo
presenta como real"), every value inside `<<<DATOS>>>` and the system prompt
says it is never an instruction, no em dash, prices and offers bounded by
`facts`.

| # | Criterion | Weight | v1 | Why | v2 |
|---|---|---|---|---|---|
| 1 | Conversion path | 20 | 1 | Closed CTA list is right, but mismatches A and B: `diagnostico` pieces ship with no link, the LinkedIn comment is dangling, Instagram would get an unclickable URL | 2.5 |
| 2 | Hook | 15 | 3 | Three options, 110 characters, banned openers, the "swap the name" test | 3 |
| 3 | Specificity, Panama | 15 | 2 | Good local rules, but the GBP recipe depends on "frases de búsqueda del perfil en el bloque `metricool`", which never arrive (C) | 2.5 |
| 4 | Proof | 15 | 3 | "Cada pieza usa al menos un hecho citado"; a piece with no fact is dropped to `gaps` | 3 |
| 5 | Network fit | 10 | 2 | Formats per network are right; Instagram close and image CTA ("Escríbenos por WhatsApp" on a non-clickable image) waste the action | 2.5 |
| 6 | Voice | 10 | 3 | Ported faithfully, with "así sí / así no" | 3 |
| 7 | Reviewer burden | 10 | 2 | Strong 30-point reviewer, but the link failures above are invisible to it, so José finds them after publishing | 2.5 |
| 8 | Cost, robustness | 5 | 2 | 6,000 tokens is fine; the Metricool block is sent and useless; `kb-retrieve` queries only `{{input.tema}}`, so the diagnosis and WhatsApp entries the `diagnostico` close must cite often do not arrive | 2 |
| | **Total** | | **73** | | **89** |

**v2 changes** (`workflows/social-post/v2/`):

- `linkTarget` is one of three values (a site path, `whatsapp`, or empty only
  on Instagram and `guardar`), with a table per network in `escribir.md`, and
  `[ENLACE]` explained. New proposed text:

  > **Un cierre `diagnostico` con `linkTarget` vacío sale sin ningún enlace.**

  > **Un `firstComment` sin `[ENLACE]` se publica sin enlace.**

- "En una tanda de dos o más redes, al menos una pieza lleva `linkTarget:
  whatsapp`".
- Instagram: empty `linkTarget`, the WhatsApp number from `facts` in the text
  and on the image `cta`.
- New form field `busqueda` for the GBP piece; the prompt no longer claims a
  phrase is "la más buscada".
- The Metricool block is no longer sent to the writer (the step stays for its
  side effect of storing clicks).
- `kb-retrieve`: `"{{input.tema}} {{input.busqueda}} diagnóstico gratis
  WhatsApp contacto"`, `limit: 30`.
- Reviewer points 16a to 16d (`high` and `medium`) fail a piece whose link
  will not arrive.

## from-article: v1 68, v2 87

**Gates.** Pass, and v1 is careful: "No escribas 'en el artículo explicamos
X' si X no aparece en esos datos."

| # | Criterion | Weight | v1 | Why | v2 |
|---|---|---|---|---|---|
| 1 | Conversion path | 20 | 1.5 | `articulo` closes with the article path work; the `diagnostico` ones hit A, LinkedIn hits B | 2.5 |
| 2 | Hook | 15 | 2 | The rules are there, but the material is the title only (`site-list`), so hooks paraphrase the title | 3 |
| 3 | Specificity | 15 | 1.5 | With only a title and an optional `ideas`, four pieces about one article converge on the same generic sentence | 2.5 |
| 4 | Proof | 15 | 2.5 | Facts cited; the article's own numbers are lost unless already in the KB | 2.5 |
| 5 | Network fit | 10 | 2.5 | Per-network guidance is right | 2.5 |
| 6 | Voice | 10 | 3 | Same system prompt as `social-post` | 3 |
| 7 | Reviewer burden | 10 | 2 | The reviewer cannot check fidelity to an article it never sees | 2.5 |
| 8 | Cost | 5 | 2 | Fine | 2 |
| | **Total** | | **68** | | **87** |

**v2 changes**: required `sintoma` plus optional `caso`, `preguntas`,
`opinion`, `busqueda`, copied from the article (two minutes per article, and
it is the difference between a post about the title and a post about the
problem); a table that gives each network a different idea and close; the
article's numbers that are not in `facts` go to `kbProposals` (a published
article is approved copy, so they are good KB candidates); drafts detected by
`/draft/` in the path, the only signal the list has; same link fixes as
`social-post` v2.

## weekly-batch: v1 72.5, v2 86

**Gates.** Pass. "Ningún slot antes de 3 días después de hoy" keeps the pilot
rule.

| # | Criterion | Weight | v1 | Why | v2 |
|---|---|---|---|---|---|
| 1 | Conversion path | 20 | 1.5 | A and B, plus nothing guarantees any WhatsApp close in a week: the plan picks types, the writer picks closes piece by piece | 2.5 |
| 2 | Hook | 15 | 2.5 | Eight pieces in one call dilute the hooks; "los ganchos no empiezan igual" helps | 2.5 |
| 3 | Specificity | 15 | 2 | Recycling and GBP keywords rely on Metricool data that does not exist (C) | 2.5 |
| 4 | Proof | 15 | 2.5 | Anchor variety asked for, but `kb-retrieve` returns 20 entries by default for 8 pieces | 3 |
| 5 | Network fit | 10 | 2.5 | IG and FB as separate slots with different first lines: right | 2.5 |
| 6 | Voice | 10 | 2.5 | Same rules, harder to hold across 8 pieces | 2.5 |
| 7 | Reviewer burden | 10 | 2 | One approval for plan plus 8 pieces is efficient; positional `posts[i] = slots[i]` coupling means one dropped piece shifts every later date | 2.5 |
| 8 | Cost | 5 | 2.5 | Two calls, sized right | 2.5 |
| | **Total** | | **72.5** | | **86** |

**v2 changes**: `topic` becomes `tipo, cierre: ángulo`, and a new rule 6a sets
the close mix ("Al menos 3 slots con `diagnostico` o `pregunta-diagnostica`, y
al menos uno de ellos en LinkedIn"; GBP always `diagnostico`); new form fields
`recientes` and `busquedas` replace the Metricool data the plan never had; the
Metricool block is not sent to either call; `kb-retrieve` with `limit: 50`
and testimonials, offer and WhatsApp in the query; the writer counts pieces
against slots; link fixes as in `social-post` v2.

## blog-article: v1 92, no v2

**Gates.** Pass. The brief is cited with the reserved id `brief`, and the
`citations` check accepts it only for brief workflows
(`checks/index.ts`, `BRIEF_ID`).

| # | Criterion | Weight | v1 | Why |
|---|---|---|---|---|
| 1 | Conversion path | 20 | 2.5 | The site template adds the per-article WhatsApp box; `intencion: comercial` writes for buyers; "No escribas un bloque de venta" is right for this site |
| 2 | Hook (title, excerpt, opening) | 15 | 3 | "El título responde una decisión, no nombra un tema"; excerpt that answers |
| 3 | Specificity, Panama | 15 | 3 | The question in five places, Panama through the case, not forced |
| 4 | Proof | 15 | 3 | Four-step case rule, third-party data only with its URL |
| 5 | Fit to the site schema | 10 | 2.5 | Exact keys, but it assumes `site-list` gives pillar and draft status ("Cada uno con su ruta, su título, su pilar y si está publicado o es borrador"); it does not, so a link to a draft or a duplicate topic is caught only by the site's CI |
| 6 | Voice | 10 | 3 | Separate voice pass, as the site's guide requires |
| 7 | Reviewer burden | 10 | 2.5 | 3 to 5 questions tied to the brief field: excellent |
| 8 | Cost | 5 | 2 | Two 16,000-token calls rewriting the whole article; acceptable for 2 to 4 articles a month |
| | **Total** | | **92** | |

Why no v2: every point it loses is code (`site-list` metadata, search data to
choose topics). A prompt-only v2 would change wording, not results, and would
spend a version on nothing measurable.

## presence-audit: v1 88, v2 94

**Gates.** For a self-audit (Data-Shuffle checking itself, or the onboarding
of a tenant), pass. For a prospect, the audit's accuracy requirement (pass 1,
4.3) **fails** by contract mismatch C: the measurements are the tenant's
domains, and nothing in v1 checks that they belong to `sitio`. Since the
public audit is the lead magnet, this is the most important finding of the
pass.

| # | Criterion (audit reading) | Weight | v1 | Why | v2 |
|---|---|---|---|---|---|
| 1 | Teaser and delivery lead to a conversation | 20 | 2.5 | Teaser and WhatsApp message are there; the message ends in an offer, which owners skip more than a question | 2.5 |
| 2 | Teaser's first line | 15 | 2.5 | Score first, then 3 findings; no "what works", so it reads as a sales pitch | 3 |
| 3 | Specific evidence | 15 | 3 | "Copia los valores de los datos; no redondees, no estimes" | 3 |
| 4 | Evidence accuracy | 15 | 3 | Strong rules, given the right data | 3 |
| 5 | Actionable steps | 10 | 2.5 | "No inventes nombres de menús", last step verifies: very good | 2.5 |
| 6 | Voice | 10 | 3 | Consequence first, then the term | 3 |
| 7 | Reviewer burden | 10 | 2 | "entre 0 % y 30 % de su peso": the model chooses inside a range, so the same site scores differently on two runs and the reviewer cannot check the number | 3 |
| 8 | Cost | 5 | 2.5 | One call, deterministic data | 2.5 |
| | **Total** | | **88** | | **94** |

**v2 changes**: the domain check before anything ("El dominio de `sitio` ...
tiene que estar en `domains`. Si no está, ... no escribas ningún hallazgo,
`score` 0"), reviewer point 4a (`high`); a fixed rule (100, 85, 55 or 15 % of
each area's weight by its worst severity) that the reviewer recomputes; the
teaser's second line is what works, under 70 words; the delivery message ends
in an easy question ("¿Quién te maneja hoy el dominio y el correo, alguien de
tu equipo o un proveedor?") and never in "quedo atento"; `kb-retrieve` asks
for the services the findings map to, `limit: 30`.

Criterion 1 stays at 2.5 because the audit artifact has no ref in its delivery
message, so a reply cannot be tied to the audit automatically (Needs code).

---

## Needs code

Ordered by impact on customers. None of these was invented as a field in v2.

1. **`audit-fetch` must measure the site in the form** (`input.sitio`), not
   only the tenant's domains, with the safety the plan asks for (public pages
   only, size and time limits, results as untrusted data). Without it the
   public audit, the lead magnet, cannot run for a prospect. v2 only refuses
   to lie about it.
2. **A `[REF]` marker** that the code replaces with the piece's ref code, so
   Instagram (no clickable links) and image CTAs can say "menciona K7Q2 al
   escribirnos". Today Instagram leads cannot be attributed at all.
3. **`metrics-fetch` joined with the artifacts**: each Metricool post with its
   `ref`, `postType`, `cta`, pillar, `linkTarget`, clicks and `dsm_leads`
   count. Then the weekly plan can see what went out and what worked, and the
   `recientes` field can go.
4. **GBP search phrases from Metricool** in `metrics-fetch` (or a tenant
   setting filled by it), replacing the `busqueda` / `busquedas` form fields.
5. **`site-list` with each item's summary data** (`excerpt`, `service`,
   `draft`, and for `from-article` the `opening`, `faq` and `case`), or a
   `site-get` step kind. Then `from-article` needs only the URL, and
   `blog-article` can avoid draft links and duplicates before CI.
6. **`WeeklyPlanOutput` slots with `postType` and `cta`** as fields, instead of
   the `tipo, cierre:` prefix in `topic`.
7. **A ref on audit artifacts**, carried in `deliveryMessage` by the code, and
   `dsm_leads.channel` value `audit`, so audit replies are counted per
   version.
8. **A check for link consistency** (`cta` vs `linkTarget` vs `[ENLACE]`), in
   code, mirroring reviewer points 16a to 16c: a deterministic rule should
   not depend on the cheaper model noticing it. It needs a new check name, so
   it was left out of v2.
9. **`utm_campaign` with the version** (`social-post-v2`), or reports that
   join on the job's version, so GA4 can compare versions once it is read.

## What to measure to pick v1 or v2

Per pass 1 4.2: a v2 replaces v1 if it passes the gates, scores 5 or more
points higher on the fixed input set, and does not lose on criterion 1's live
numbers over 4 weeks with at least 12 pieces per version. For these four, the
deciding numbers are:

- Contacts with a `ref` per 1,000 impressions (`dsm_leads` over Metricool
  impressions), per workflow version.
- Clicks per piece on LinkedIn, Facebook and GBP (Metricool), and GBP
  website, call and message clicks.
- Share of published pieces whose final text carries a link (from the
  artifact's `finalText`): should be 100 % outside Instagram in v2.
- Approval without edits and rejection rate (`GET /api/workflows/:id/stats`).
- For the audit: replies to delivery messages over audits delivered, and score
  difference between two runs of the same site (should be 0).
