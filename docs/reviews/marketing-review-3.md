# Marketing review, pass 3: v3 with the v2 templates

Date: 2026-12-06. Follows `docs/reviews/marketing-review-2.md`. Same rubric
(pass 1, section 4), same method: prompt text traced against the code that
feeds it, no model calls, so the scores below are **expected** and must be
confirmed with the fixed input set.

New versions: `workflows/social-post/v3/`, `workflows/from-article/v3/`,
`workflows/weekly-batch/v3/`. v1, v2 and `LOCK.json` untouched;
`npm run workflows:check` in `back/` reports `workflows ok` (it also verifies
the locked hashes). Not locked: the coordinator releases v3 after review.

## What changed in the code since pass 2, and what v3 does with it

| Code change | v3 uses it like this |
|---|---|
| Empty or `whatsapp` `linkTarget` builds the WhatsApp link with the ref | Every non-`articulo` close says `linkTarget: whatsapp` explicitly |
| `[ENLACE]` and `[REF]` in text and first comment; on Instagram `[ENLACE]` is the number | Instagram closes with "Escríbenos al [ENLACE] y menciona el código [REF]."; the model never writes a number, URL or ref |
| `link-consistency` check | Added to `checks` in all three |
| `utm_campaign` = `<workflow>-v<version>` | NOTES name the v2 vs v3 comparison by campaign |
| Plan slots with `postType` and `cta` | `weekly-batch` puts them in their fields, no more `tipo, cierre:` prefix |
| `metrics-fetch` returns `pieces` (ref, type, cta, target, clicks, leads) and `gbpSearchKeywords` | Back in the writer, planner and reviewer prompts, with a fallback to v2's form fields when empty, and a "fewer than 5 pieces or null clicks, no conclusions" rule |
| v2 templates with fixed footer (WhatsApp, ref) | Template chosen by `postType`; exact field names and limits from `brand/templates/README.md` and `WORD_LIMITS` |

## Template choice by type (the rule all three share)

| `postType` | Template | Only if |
|---|---|---|
| `caso` | `case-card` (`carousel` on Instagram) | a `facts` entry gives the case as real; `resultado` only what the entry says |
| `testimonio` | `testimonial` | a `facts` entry gives the quote with name and permission |
| `cifra` | `big-number` | the number is cited in `claims`; `numero` 7 characters |
| `pregunta-real` | `question` | a frequent question in `facts` |
| `antes-despues` (new) | `before-after` | a process change, no numbers |
| `mito`, `checklist` | `carousel` on Instagram, else `question` / `linkedin-v2` | |
| `sintoma`, `opinion` | `linkedin-v2`, `instagram-v2` | |
| anything on `gbp` | `google-v2` | |

The reviewer fails `case-card`, `testimonial` and `big-number` without their
backing as `high` (new points 26 to 33), and `whatsapp`, `ref`, `slide` or
`total` written by the model.

## Expected scores

| # | Criterion | Weight | social-post v2 / v3 | from-article v2 / v3 | weekly-batch v2 / v3 |
|---|---|---|---|---|---|
| 1 | Conversion path | 20 | 2.5 / 3 | 2.5 / 3 | 2.5 / 3 |
| 2 | Hook | 15 | 3 / 3 | 3 / 3 | 2.5 / 2.5 |
| 3 | Specificity, Panama | 15 | 2.5 / 2.5 (3 once keywords flow) | 2.5 / 2.5 | 2.5 / 2.5 (3 once keywords flow) |
| 4 | Proof | 15 | 3 / 3 | 2.5 / 2.5 | 3 / 3 |
| 5 | Network fit | 10 | 2.5 / 3 | 2.5 / 3 | 2.5 / 3 |
| 6 | Voice | 10 | 3 / 3 | 3 / 3 | 2.5 / 2.5 |
| 7 | Reviewer burden | 10 | 2.5 / 2.5 | 2.5 / 2.5 | 2.5 / 2.5 |
| 8 | Cost | 5 | 2 / 2 | 2 / 2 | 2.5 / 2.5 |
| | **Total** | | **89 / 94** | **87 / 92** | **86 / 91** |

Why each moves:

- **Criterion 1 to 3 in all three.** Instagram, the one network v2 could not
  attribute, now carries the number and the ref in the caption and in the
  image footer. Every image shows the WhatsApp number, which is the action on
  a picture nobody can tap.
- **Criterion 5 to 3.** The v1 templates were one composition at sizes that
  read at 6 to 8 px on a phone (pass 1, 3.1). The v2 family is legible and
  varies by type, and the prompts now tie the type to proof, so the feed shows
  a case card, a number, a question, a carousel instead of the same card.
- **Criterion 3 stays at 2.5** until Metricool's metric ids are verified:
  `gbpSearchKeywords` and clicks come back empty for now, so the GBP piece
  still depends on the form field. It moves to 3 for `social-post` and
  `weekly-batch` the day the keywords arrive, with no new version.
- **Criterion 4 in `from-article` stays at 2.5**: the case card needs the case
  in `facts`, and the article's own content still comes from the form.
- **Criterion 7 does not move**: v3 prompts are longer and ask more of the
  model (exact field names per template), so expect more `word-limits`
  failures on the first runs; the checks catch them before a person sees
  them. Watch the failure rate.

## Risks to watch in the first runs

1. **Field-name errors.** Nine templates with different fields is the most
   likely failure of a cheaper model. `word-limits` reports a missing or
   unknown field; if it fails often, a v4 can narrow the choice per network.
2. **`postType` vocabulary.** The README's "Sirve a `postType`" column uses
   other names (`dato`, `numero`, `pregunta`, `objecion`,
   `detras-de-camaras`) than the prompts (`cifra`, `pregunta-real`,
   `antes-despues`...). The prompts are self-consistent and `postType` is a
   free string, so nothing breaks, but results grouped by `postType` will mix
   vocabularies if both are ever used. Align the README to the prompt list
   (designer's file, not changed here).
3. **Empty Metricool block.** Until the metric ids are verified, the "lo que
   ya funcionó" rules are inert by design (null clicks means no
   conclusions). That is correct; just do not read v3's first month as a
   test of that rule.

## Needs code (what is left)

1. **Verify Metricool metric ids** for clicks and GBP keywords. Until then
   criterion 3 and the learning rules run on form fields.
2. **`site-list` with article content** (`excerpt`, `service`, `opening`,
   `faq`, `case`), so `from-article` needs only the URL and its proof can come
   from the article's case card.
3. **Saves and shares** in `pieces`, if Metricool exposes them, to judge
   carousels on what carousels are for.

## Numbers that decide v2 vs v3

Per pass 1 4.2, with at least 12 pieces per version over 4 weeks, split by
`utm_campaign` (`<workflow>-v2` vs `-v3`) and by ref in `GET /results`:

- Contacts per 1,000 impressions, overall and Instagram alone.
- Clicks per piece on LinkedIn, Facebook and GBP; LinkedIn impressions per
  piece (4:5 against the old 1200x627).
- Contacts and clicks per template: proof templates (`case-card`,
  `big-number`, `testimonial`) against `linkedin-v2` and `instagram-v2`.
- Approval without edits, rejection rate and `word-limits` failures per piece.
