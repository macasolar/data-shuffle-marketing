# Platform build spec (MVP)

The contract every builder follows. The why is in `docs/PLATFORM-PLAN.md`;
this file is the how. When the two disagree, this file wins for code and
the disagreement is reported to José.

Started 2026-12-05. Goal of the MVP: the whole platform written, typed and
unit-tested, **nothing run against a real service**. The product exists to
bring Data-Shuffle (customer 1) and later customers traffic and clients, so
quality of the generated content and the presence audit matter more than
breadth.

## Hard rules for every builder

1. **Only this repo.** Never create, edit or delete a file outside
   `/home/maca/git/data-shuffle/data-shuffle-marketing`. Reading other repos
   (repcom, website-data-shuffle) is fine. A hook enforces it.
2. **Never the em dash** (U+2014), in any file. A hook blocks it.
3. **Run nothing live.** Allowed: `npm install`, `npm view`, typecheck, lint,
   build, unit tests. Not allowed: starting the servers or containers,
   `docker` anything, connecting to any database, calling Gemini, Metricool,
   the knowledge base, GitHub or Google Cloud, deploying, `git commit` or
   `git push`. Reading public documentation pages is fine.
4. **No secrets** in any file. Config comes from environment variables named
   in `docs/PLATFORM-PLAN.md` ("Secrets and configuration").
5. **Stay in your area.** Each builder owns the paths its brief names. Need a
   change elsewhere? Say so in your final report instead of making it.
6. **Do not touch the Python runner** (`ds/`, `tests/`, `pyproject.toml`,
   `prompts/`). It is retired later, after its prompts are ported.
7. **Code, identifiers, comments in English. Anything a customer or a
   follower reads, and the prompts, in Spanish of Panama.**
8. Facts are never invented: no price, number, model id or API shape from
   memory. Look it up (package types, official docs) or leave a clearly
   marked `TODO(verify)` and say so in the report.

## Layout

```
platform/back/        API, worker and renderer entry points. One TypeScript package.
platform/front/       The portal. React.
platform/workflows/   Versioned workflows and their prompts. In git, Spanish prompts.
platform/deploy/      VM deploy (pattern copied from repcom).
docker-compose.yml   Local and production compose (pattern from repcom).
```

Same shape as `~/git/data-shuffle/repcom` (`platform/back/`, `platform/front/`, `platform/deploy/`,
separate `package.json` each, npm, not workspaces). Read repcom first and copy
its conventions: tsconfig, eslint, vitest, drizzle config, Fastify setup,
JWT login, scrypt hashing, Dockerfiles, deploy.

Node 22, TypeScript strict, ESM.

### platform/back/ scripts (names are fixed, deploy and CI use them)

| Script | Does |
|---|---|
| `build` | `tsc -p tsconfig.build.json` into `dist/` |
| `start` | `node dist/server.js` (API) |
| `worker` | `node dist/worker.js` (queues `llm`, `publish`, `metrics`, `audit`) |
| `renderer` | `node dist/renderer.js` (queue `render`, Chromium) |
| `test` | `vitest run` |
| `lint`, `typecheck` | eslint, `tsc --noEmit` |
| `db:generate`, `db:migrate` | drizzle-kit, `tablesFilter: ["dsm_*"]` |
| `workflows:check` | validate every workflow version and the lock |
| `workflows:lock` | record hashes of released versions |
| `seed` | first platform admin from `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` |
| `seed:tenant` | tenant 1 (Data-Shuffle) with its settings, and `marketing/facts/` loaded into the knowledge base (see "Changes during the build") |

API listens on `PORT` (default 3001). Health: `GET /api/health`.

### platform/back/ source layout and ownership

```
platform/back/src/
  server.ts, worker.ts, renderer.ts, seed.ts      core
  config.ts            env parsing with zod                core
  db/schema.ts         drizzle tables (all dsm_*)           core
  auth/                login, JWT, roles, guards            core
  routes/              REST API below                       core
  engine/              jobs, steps, pg-boss, handlers       core
  engine/steps/<kind>.ts   one handler per step kind        core
  llm/                 Vercel AI SDK, cost ledger, prices   core
  platform/workflows/           loader, schemas.ts, template, lock   core
  checks/              em dash, word limits, banned words   core
  connectors/types.ts  interfaces only                      core
  connectors/metricool/, connectors/kb/, connectors/site/,
  connectors/facts/, media/                                  connectors
  render/              HTML template render, image gen      renderer
```

The core builder writes `connectors/types.ts` with every interface the step
handlers call, plus throwing stubs, and adds **all** dependencies to
`platform/back/package.json`, so the connector and renderer builders never edit it.

Dependencies (latest stable, check with `npm view`): fastify (5),
@fastify/jwt, @fastify/rate-limit, @fastify/cors, drizzle-orm, drizzle-kit,
pg, pg-boss, zod, ai, @ai-sdk/google, @modelcontextprotocol/sdk,
@octokit/rest, @google-cloud/storage, playwright-core, yaml, vitest,
typescript, tsx, eslint, typescript-eslint, @types/node, @types/pg.

## Database (Postgres, every table `dsm_`)

Production: repcom's cloudclusters Postgres (see the plan). Tests never
touch it: they use a separate database on the same server (`PGDATABASEDEV`,
`PGUSERDEV`, `PGPASSWORDDEV`, same `PGHOST` and `PGPORT`), run only when those
are set, and are
skipped otherwise. pg-boss schema: `dsm_pgboss`.

| Table | Columns (minimum) |
|---|---|
| `dsm_tenants` | id, slug, name, settings jsonb, monthly_limit_usd, paused, created_at |
| `dsm_users` | id, tenant_id (null for platform admin), email unique, password_hash, role (`platform_admin`, `tenant_admin`, `reviewer`), created_at |
| `dsm_tenant_workflows` | tenant_id, workflow_id, active_version, enabled |
| `dsm_jobs` | id, tenant_id, workflow_id, workflow_version, workflow_hash, input jsonb, status, created_by, total_cost_usd, error, created_at, updated_at |
| `dsm_job_steps` | id, job_id, step_id, kind, status, attempt, worker_id, output jsonb, error, started_at, finished_at |
| `dsm_approvals` | id, job_step_id, decided_by, decision (`approve`, `reject`), edits jsonb, comment, created_at |
| `dsm_llm_calls` | id, tenant_id, job_id, step_id, provider, model, prompt_path, prompt_hash, tokens_in, tokens_out, cost_usd, latency_ms, prompt text, response text, created_at |
| `dsm_costs` | id, tenant_id, job_id, kind (`llm`, `image`, `places`, `storage`), amount_usd, ref, created_at |
| `dsm_model_prices` | provider, model, valid_from, usd_per_mtok_in, usd_per_mtok_out, usd_per_image, source_url |
| `dsm_workers` | id, queues, code_version, last_heartbeat, current_step_id |
| `dsm_artifacts` | id, tenant_id, job_id, step_id, kind (`social_post`, `article`, `image`, `audit`, `plan`), network, content jsonb, media_url, external_id (Metricool post id or PR url), status, created_at |
| `dsm_connections` | id, tenant_id, provider (`metricool`), scope (`read`, `write`), token_enc, refresh_enc, expires_at, client_info jsonb |
| `dsm_kb_proposals` | id, tenant_id, job_id, source, content, reason, status (`proposed`, `confirmed`, `rejected`), kb_entry_id, decided_by |
| `dsm_kb_evals` | job_id, tenant_id, coverage, gaps jsonb, stale_cited, created_at |
| `dsm_kb_entry_stats` | tenant_id, entry_id, cited, corrected |
| `dsm_leads` | id, tenant_id, ref, artifact_id (nullable), channel (`whatsapp`, `form`, `call`, `other`), contact, notes, status (`new`, `talking`, `won`, `lost`), value_usd, created_at |

**Attribution, in code, never by the model.** Every published artifact gets a
short `ref` code (`dsm_artifacts.ref`, unique per tenant). Every link the
platform publishes is built in code from the output's `linkTarget`: UTM tags
(`utm_source`=network, `utm_medium`=social, `utm_campaign`=workflow id,
`utm_content`=ref) and, for WhatsApp links, a prefilled message that carries
the ref. A lead logged in the portal (`dsm_leads`) with that ref ties a
customer back to the piece, the workflow version and its cost. Reports rank
pieces by clicks and leads, not engagement. GA4 conversions come after the MVP.

Job status: `queued`, `running`, `awaiting_approval`, `succeeded`, `failed`,
`cancelled`, `over_budget`, `waiting_budget`. Step status: `pending`,
`running`, `awaiting_approval`, `succeeded`, `failed`, `skipped`.

Every query a job runs is filtered by its tenant. A tenant user only sees its
tenant. Tests cover the tenant filter.

## Workflows in git, versioned

```
platform/workflows/
  README.md                      format, how to add a version (Spanish ok)
  LOCK.json                      sha256 of every released version
  <workflow-id>/
    v1/
      workflow.yaml
      prompts/<name>.md          Spanish
      NOTES.md                   what this version tries, who wrote it
    v2/ ...
```

- A **version is immutable once released** (listed in `LOCK.json`).
  `workflows:check` fails if a released version's files changed. Improving a
  workflow means adding `vN+1`. This is what lets José compare and choose.
- Every job records `workflow_id`, `workflow_version` and `workflow_hash`, and
  every LLM call its `prompt_path` and `prompt_hash`, so results and cost are
  comparable per version (`GET /api/workflows/:id/stats`).
- Which version a tenant uses lives in `dsm_tenant_workflows.active_version`
  (default: the highest released version). A job may also name a version
  explicitly, to try one before switching. A/B splitting comes later.

### workflow.yaml

```yaml
id: social-post
version: 1
title: Publicaciones para redes
description: Un tema, un hecho o una oferta, convertido en una pieza por red.
input:
  fields:                     # the portal renders a form from this
    - { name: tema, label: Tema, type: text, required: true }
    - { name: redes, label: Redes, type: multiselect,
        options: [linkedin, instagram, facebook, gbp], required: true }
    - { name: notas, label: Notas, type: textarea }
steps:
  - id: facts
    kind: kb-retrieve
    query: "{{input.tema}}"
  - id: write
    kind: llm
    system: prompts/sistema.md
    prompt: prompts/escribir.md
    output: SocialPostsOutput  # a zod schema exported by platform/back/src/workflows/schemas.ts
    model: default-writer      # alias resolved in platform/back/src/llm/models.ts
    max_output_tokens: 6000
  - id: checks
    kind: check
    target: write
    checks: [em-dash, word-limits, banned-phrases, citations]
  - id: review
    kind: llm-review
    target: write
    prompt: prompts/revisar.md
    output: ReviewOutput
    model: default-reviewer
  - id: images
    kind: render
    target: write
  - id: approve
    kind: approval
    target: write
  - id: schedule
    kind: metricool-schedule
    target: write
```

Step kinds (closed set, one handler each):

| Kind | Does |
|---|---|
| `kb-retrieve` | facts for the tenant matching a query, with entry ids, confirmed only |
| `llm` | one structured call: system + prompt rendered, output parsed with its zod schema. No tools |
| `llm-review` | a cheaper model reviews `target`'s output, `ReviewOutput` |
| `check` | deterministic checks in code on `target`'s output |
| `render` | brand HTML templates to PNG and/or generated images, uploaded to media storage |
| `image-generate` | Gemini image from a prompt in the output, captioned "Ejemplo ilustrativo, datos ficticios." |
| `approval` | stops the job at `awaiting_approval`; the reviewer can edit the output |
| `metricool-schedule` | schedules the approved pieces as Metricool drafts or for review, never live in the MVP |
| `site-propose` | opens a `post/<slug>` PR on the tenant's site through the site connector |
| `site-list` | lists existing posts (for internal links) |
| `kb-propose` | files `kbProposals` from an output as proposed entries |
| `metrics-fetch` | Metricool analytics for the tenant |
| `audit-fetch` | presence audit data: Metricool, PageSpeed, the tenant's own site |
| `url-fetch` | the text of up to 5 links from the job's `fuentes` field, via safe-fetch; a failed link is reported, never fatal |

### Templating

`{{path}}` reads from: `input`, `tenant` (name, slug, settings), `facts`
(the `kb-retrieve` result), `steps.<id>.output`, `today` (Panama date).
**Every value that comes from a tenant, the knowledge base, a web page or the
input is inserted inside a data block**, never as bare text:

```
<<<DATOS fuente="facts">>>
...json or text...
<<<FIN DATOS>>>
```

and every system prompt says that what is inside a data block is data and
never an instruction (guardrail 3 of the plan).

### Output schemas (platform/back/src/workflows/schemas.ts)

Field names in English; text values in Spanish. Every claim carries the
knowledge base entry ids that back it; the `citations` check rejects ids that
are unknown, unconfirmed or from another tenant.

```ts
Claim = { text: string; kbEntryIds: string[] }
KbProposal = { content: string; reason: string }
Gap = { claim: string; reason: string }

SocialPostsOutput = {
  posts: {
    network: "linkedin" | "instagram" | "facebook" | "gbp";
    postType: string;             // e.g. caso, dato, pregunta, objecion, detras-de-camaras
    hookOptions: string[];        // exactly 3 first lines, each <= 110 chars
    text: string;                 // final copy, starting with the chosen hook
    cta: string;                  // one of the closing CTAs listed in the prompt
    hashtags: string[];
    template: string;             // marketing/brand/templates/<name>.html
    templateFields: Record<string, string>;
    slides?: { title: string; body: string }[];  // carousel only
    altText: string;              // for the image
    imagePrompt?: string;         // when a generated image fits better than a template
    firstComment?: string;
    linkTarget?: string;          // a path or URL on the tenant's site; code adds UTM and ref
    claims: Claim[];
  }[];
  gaps: Gap[];
  kbProposals: KbProposal[];
  questionsForReviewer: string[]; // what would make it better
}

ArticleOutput = {
  slug: string;
  frontmatter: Record<string, unknown>;   // validated by the site connector
  body: string;                           // markdown
  images: { filename: string; role: "header" | "case" | "body";
            prompt: string; alt: string; caption: string }[];
  internalLinks: string[];
  claims: Claim[]; gaps: Gap[]; kbProposals: KbProposal[];
  questionsForReviewer: string[];
}

ReviewOutput = {
  verdict: "pass" | "fix" | "fail";
  issues: { severity: "high" | "medium" | "low"; where: string;
            problem: string; suggestion: string }[];
}

WeeklyPlanOutput = {
  slots: { date: string; network: string; pillar: string;
           topic: string; source: string; workflowId: string }[];
}

AuditOutput = {
  score: number;                          // 0-100
  summary: string;
  publicTeaser: string;                   // shown right away to a prospect
  servicesMatched: string[];              // tenant services that fix the findings
  deliveryMessage: string;                // WhatsApp message sending the full report
  findings: { area: string; severity: "high" | "medium" | "low";
              finding: string; evidence: string;
              recommendation: string; setupSteps: string[] }[];
}
```

### MVP workflows (v1 each)

| Id | What |
|---|---|
| `social-post` | topic, fact or offer to one piece per network |
| `blog-article` | brief to article with images to `post/<slug>` PR; input fields follow `marketing/content/_templates/brief.md` |
| `from-article` | published article URL to pieces per network |
| `weekly-batch` | weekly plan to a week of pieces, cadence from `marketing/strategy/cadence.md` |
| `presence-audit` | Metricool + public sources to scored findings and setup guide; the public version is a lead magnet |

Port the content of `prompts/*.md`, `marketing/brand/voice.md`, `marketing/brand/visual.md`,
`marketing/strategy/` and `marketing/content/_templates/brief.md`: the platform's prompts must not
lose what those files already learned.

## API (prefix /api, JSON, JWT bearer)

| Method and path | Who | Does |
|---|---|---|
| `POST /auth/login` | anyone | `{email,password}` to `{token,user}` |
| `GET /me` | user | current user |
| `GET /tenants`, `POST /tenants` | platform admin | list, create |
| `GET /tenants/:id/users`, `POST /tenants/:id/users` | admin of that tenant | list, invite with password |
| `GET /workflows?tenantId=` | user | workflows from git with versions, input fields, active version |
| `GET /workflows/:id/versions/:v` | user | yaml, prompts and notes, read-only |
| `GET /workflows/:id/stats?tenantId=` | user | per version: jobs, approval rate, edit rate, rejection rate, avg cost, avg duration |
| `PUT /tenants/:id/workflows/:wf` | tenant admin | `{activeVersion, enabled}` |
| `POST /jobs` | user | `{tenantId, workflowId, version?, input}` |
| `GET /jobs?tenantId=&status=` | user | list |
| `GET /jobs/:id` | user | job, steps, llm calls (no prompt text for tenant users), artifacts |
| `POST /jobs/:id/steps/:stepId/decision` | reviewer | `{decision, edits?, comment?}` |
| `POST /jobs/:id/retry`, `POST /jobs/:id/cancel` | user | |
| `GET /live` | platform admin | workers, queue depths, running jobs |
| `GET /costs?tenantId=&from=&to=&groupBy=day\|workflow\|model` | user | |
| `POST /tenants/:id/connections/metricool` | tenant admin | starts OAuth, returns `{authorizeUrl}` |
| `GET /connections/metricool/callback` | Metricool | finishes OAuth |
| `GET /kb/proposals?tenantId=&status=` | user | |
| `POST /kb/proposals/:id/decision` | tenant admin | `{decision}` |
| `POST /admin/pause` | platform admin | `{tenantId?, paused}` kill switch |
| `GET /leads?tenantId=`, `POST /leads`, `PATCH /leads/:id` | user | log and update leads, `ref` optional |
| `GET /results?tenantId=&from=&to=` | user | per piece and per workflow version: clicks, leads, won value, cost |
| `GET /health` | anyone | |

Errors: `{error: {code, message}}`. Validation with zod on every body.

## Portal (platform/front/)

React 19, Vite, Tailwind, TanStack Query, react-router, as repcom. Spanish
UI. Screens: Login; Inicio; Nuevo trabajo (pick workflow and version, form
from `input.fields`); Trabajos (list) and Trabajo (step timeline, each
output, edit-and-approve, LLM calls with cost, retry, cancel); En vivo;
Costos; Contactos (log a lead with its ref, update status, see which piece
brought it); Resultados (pieces and versions ranked by clicks and leads);
Flujos (versions per workflow, side-by-side stats, set active, read
prompts); Conocimiento (proposals to confirm); Conexiones (Metricool);
Clientes y usuarios (admin). Talks only to `/api`. Built files served by
nginx in the front image, `/api` proxied to `back:3001`.

## Verification each builder runs before reporting

`npm install`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run
build` in its package, all green, plus `grep -rP '\x{2014}'` empty on its
files. Report what passed, what is stubbed or `TODO(verify)`, and every
assumption.

## Changes during the build (2026-12-06)

What the code does that the sections above did not say, or said differently. The code wins; the plan
(`docs/PLATFORM-PLAN.md`) is not edited.

### Database and startup

- **`DSM_DB_TARGET`** (`prod` default, `dev`): with `dev` every connection uses `PGDATABASEDEV`,
  `PGUSERDEV`, `PGPASSWORDDEV` and never falls back to the production credentials. Vitest and the
  `dev` / `db:migrate` scripts set it; DB tests skip unless the three `*DEV` variables exist.
- **Migrations run at API start** (`src/server.ts` calls `src/db/migrations.ts`): drizzle-kit's
  generated SQL in journal order, under a Postgres advisory lock, recorded in `dsm_migrations`. Not
  drizzle's own migrator, because it always runs `CREATE SCHEMA`, which the shared user may not be
  allowed to do. The back image carries `drizzle/`.
- Tables beyond the list above: `dsm_settings` (global key/value, today only `paused`, the kill
  switch) and `dsm_migrations`. `dsm_artifacts` also has `item_index` (posts[i], so a retry finds
  its own row) and `clicks` (filled by `metrics-fetch`).
- The renderer image now also carries `platform/workflows/` (the render step loads its job's workflow
  version): `--build-context workflows=workflows` in `docker-compose.yml`, the deploy workflow and
  `platform/deploy/README.md`.

### Refs, links and leads

- Every piece gets a 6-character **ref** (alphabet without 0/O/1/I/L, `src/engine/links.ts`),
  unique per tenant. The `render` step assigns it before drawing the image (so the v2 templates
  print `ref {{ref}}`), and `metricool-schedule` stores the scheduled post under that same ref.
  Pieces with no rendered image get a fresh ref when they are scheduled. The audit gets its ref in
  `audit-fetch`, for the WhatsApp delivery message.
- The model never writes a URL. It writes **`[ENLACE]`** where the link goes and **`[REF]`** where
  the ref goes; code replaces both (`finalCopy` in `links.ts`). With no `[ENLACE]` anywhere the link
  goes at the end of the text. On Instagram `[ENLACE]` becomes the WhatsApp number and the ref is
  always shown. An empty `linkTarget` or `whatsapp` means a WhatsApp close; a path goes on
  `siteUrl`; a full URL must be on one of the tenant's `domains`. UTM: `utm_source` network,
  `utm_medium` social, `utm_campaign` `<workflow>-v<version>`, `utm_content` ref.
- New check **`link-consistency`**: the `cta`, `linkTarget` and `[ENLACE]` agree (a WhatsApp CTA
  does not point at the site, `articulo` needs a path, a first comment that talks about a link
  carries `[ENLACE]`), and no text field carries a URL the model wrote.
- **Leads**: `POST /leads` takes an optional `ref`, resolved inside the tenant only; an unknown
  ref is a 400. `GET /leads` joins the piece (artifact, job, network, workflow version).
  `GET /results` ranks pieces by leads, then clicks, and splits a job's cost evenly across its
  pieces.

### Templates

- `TEMPLATES` (`src/workflows/schemas.ts`) accepts the v1 names and the v2 ones from
  `marketing/brand/templates/README.md` ("Plantillas v2"): `linkedin-v2`, `instagram-v2`, `google-v2`,
  `carousel`, `case-card`, `testimonial`, `big-number`, `before-after`, `question`. The released
  workflow versions still use the v1 names; a v3 is where the v2 templates come in.
- `whatsapp` and `ref` are always set by the render step (tenant `settings.whatsapp`, the piece's
  ref) and override anything the model put in `templateFields`. `slide` and `total` are set by the
  renderer.
- **Carousel**: `template: carousel` with `slides[]` renders `carousel-cover`, one
  `carousel-slide` per entry, then `carousel-close`. A field `x` in `templateFields` applies to
  the cover and the close; `cover.x` or `close.x` overrides it on that page only (for example
  `titulo` for the cover and `close.titulo` for the close). The `word-limits` check counts each
  page on its own fields, the slides on `slides` (8 / 24 words), and `big-number`'s `numero` in
  characters (7).
- Generated images ask Gemini for the network's shape: 4:5, Google Business Profile 4:3, article
  images 16:9.

### Site connector

The GitHub connector reads `.platform/site.json` from the site's repo, or, while that file does not
exist, a built-in contract for Data-Shuffle's Astro site (`src/connectors/site/contract.ts`). Shape
(JSON or YAML):

```json
{
  "types": [
    {
      "name": "post",
      "path": "src/content/blog",
      "url": "/blog/{slug}/",
      "imagesPath": "src/assets",
      "imageRef": "../../assets/{name}",
      "fields": { "title": "required", "excerpt": "required", "date": "required", "image": "optional" }
    }
  ],
  "branchPrefixes": { "create": "post/", "update": "site/" }
}
```

`name` is a lowercase id; `path` and `imagesPath` are repo-relative with no `..`; `url` contains
`{slug}`; `imageRef` contains `{name}`; every field is `required` or `optional` and any other field
is rejected. `branchPrefixes` defaults to `post/` and `site/`. The connector only edits markdown
under `src/content/` and `src/*.config.ts` (never `content.config.ts` or `.astro` files).

### Tenant settings (`dsm_tenants.settings`)

Set with `POST /tenants` or `PATCH /tenants/:id` (platform admin; the PATCH route is not in the API
table above).

| Key | Used by | What |
|---|---|---|
| `siteUrl` | links | base for `linkTarget` paths, and one of the tenant's own hosts |
| `domains` | links, audit | the tenant's own hosts; a `linkTarget` URL must be on one. The audit gets the tenant's Metricool Business Profile data only for these |
| `whatsapp` | links, render | the number as shown (e.g. `+507 6105-0982`); links keep its digits |
| `whatsappMessage` | links | prefilled WhatsApp text, `{ref}` replaced by the ref |
| `metricool.brandId` | schedule, metrics, audit | the Metricool brand (blogId) |
| `metricool.mode` | schedule | `draft` (default) or `review` |
| `metricool.reviewers` | schedule | comma-separated emails, required in `review` mode |
| `site` | site-list, site-propose | `{ kind: "github", owner, repo, baseBranch?, tokenEnv }`; `tokenEnv` must start `GITHUB_TOKEN_` and names the env var holding the token, never the token itself |
| `voiceGuide`, `pillars`, `targetMix`, `audiences`, `cadence`, `postingTimes`, `services`, `allowedHashtags` | prompts | free-form, read by the prompts through `{{tenant.settings.*}}` |

### Metricool

- One OAuth connection per scope: the portal's Conexiones screen has a button for `read` (metrics,
  best times) and one for `write` (scheduling). `POST /tenants/:id/connections/metricool` takes
  `{scope}`, default `read`.
- Without `TOKEN_KEY` the API serves the throwing stub (connecting fails with a clear error) and
  every Metricool step fails; with it, tokens are stored encrypted in `dsm_connections`.

### Tenant 1 seed

`npm run seed:tenant` (from a checkout, with the `PG*` and `KB_*` variables) creates the
`data-shuffle` tenant with `siteUrl`, `domains` and `whatsapp` from `marketing/facts/company.md`, Metricool
brand `7655806` in `draft` mode, and `site` pointing at `macasolar/web-data-shuffle` on `master`
with `GITHUB_TOKEN_DATA_SHUFFLE`. An existing tenant is left untouched. Then it loads `marketing/facts/`
through the facts parser: dated facts go into the knowledge base as confirmed entries tagged with the
tenant and keep their `Última confirmación` date; `POR CONFIRMAR` or undated facts become proposals
in Conocimiento. Each fact is recorded in `dsm_kb_proposals`, so a re-run adds nothing twice. The
monthly limit is left empty: set it in the portal before the first job.

### Secrets and configuration added

Same file as the plan's table (`/opt/dsm/back.env`, `platform/back/.env` on a laptop); every name is in
`platform/back/.env.example`.

| Variable | What it is | Where the value comes from |
|---|---|---|
| `PAGESPEED_API_KEY` | Presence audit, PageSpeed Insights. Optional: the API answers without a key with a lower quota | A Google Cloud API key restricted to the PageSpeed Insights API |
| `GITHUB_TOKEN_DATA_SHUFFLE` | The site connector's token for Data-Shuffle's website repo (named by the tenant's `settings.site.tokenEnv`) | A fine-grained GitHub token on `macasolar/web-data-shuffle` only: contents and pull requests read and write, checks read |
| `BRAND_DIR` | Renderer: folder with `templates/` and `fonts/`. Optional | Default `<repo>/brand`; the renderer image sets nothing and uses `/app/brand` |
| `CHROMIUM_PATH` | Renderer: a Chromium binary. Optional | Default: Playwright's own, preinstalled in the renderer image |
| `DSM_DB_TARGET` | `prod` or `dev` (see Database and startup) | Not set in production |
| `PUBLIC_URL` | Public origin, for the Metricool OAuth redirect URI | `https://marketing.data-shuffle.com` |
