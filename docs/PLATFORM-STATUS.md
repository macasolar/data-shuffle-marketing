# Platform status

Written 2026-12-06, at the end of the MVP build. Nothing has run against a real service: every
statement below is "written, typed and unit-tested", not "works in production". The spec is
`docs/PLATFORM-BUILD.md` (its last section lists what changed during the build); the why is in
`docs/PLATFORM-PLAN.md`.

## Built

| Area | Where | State |
|---|---|---|
| API (Fastify, JWT login, roles, tenant filter, every route of the spec plus `PATCH /tenants/:id`) | `platform/back/src/app.ts`, `platform/back/src/routes/` | unit-tested without a database; `tests/contract.test.ts` checks the portal's types against the real handlers |
| Database (all `dsm_*`), migrations at API start | `platform/back/src/db/`, `platform/back/drizzle/` | DB tests run only with the `*DEV` variables (skipped so far) |
| Job engine, pg-boss queues, worker heartbeats, retries, budget gate, over-budget stop, kill switch | `platform/back/src/engine/` | unit-tested with in-memory fakes |
| Step handlers (all 13 kinds) | `platform/back/src/engine/steps/` | unit-tested |
| Refs, code-built links (UTM, WhatsApp), leads, results | `platform/back/src/engine/links.ts`, `routes/leads.routes.ts` | unit-tested |
| Checks: em dash, word limits (v1 and v2 templates), banned phrases, citations, link consistency | `platform/back/src/checks/` | unit-tested |
| LLM calls with cost ledger and dated prices | `platform/back/src/llm/` | unit-tested with mocks |
| Workflows: 5 workflows, 12 versions, all released in `platform/workflows/LOCK.json` | `platform/workflows/` | `workflows:check` green |
| Metricool OAuth (PKCE, dynamic registration, encrypted tokens, refresh) and MCP client | `platform/back/src/connectors/metricool/` | unit-tested against a fake MCP server; result shapes unverified |
| Knowledge base over MCP, tenant filter in code | `platform/back/src/connectors/kb/` | unit-tested; tool names are guesses |
| GitHub site connector (`post/*` and `site/*` PRs, `.platform/site.json` or built-in contract) | `platform/back/src/connectors/site/` | unit-tested with a fake Octokit |
| Presence audit sources (site, TLS, robots, sitemap, PageSpeed, SPF, DMARC, MX, Business Profile via Metricool) | `platform/back/src/connectors/audit/`, `safe-fetch.ts` | unit-tested; SSRF guard checked at connect time |
| Renderer (HTML templates to PNG with Chromium), Gemini images | `platform/back/src/render/` | pure parts unit-tested; Chromium never launched |
| GCS media store | `platform/back/src/media/` | unit-tested with a fake bucket |
| Portal (every screen of the spec) | `platform/front/` | typecheck, lint, tests, build green |
| Deploy (images on GHCR, `deploy.sh` with lock, health check, rollback) | `platform/deploy/`, `.github/workflows/platform*.yml` | never run |
| Tenant 1 seed | `platform/back/src/seed-tenant.ts`, `platform/back/src/seed/` | settings unit-tested; never run |

## Stubbed until configured

`platform/back/src/engine/deps.ts` builds each connector only when its configuration exists; otherwise the
throwing stub from `platform/back/src/connectors/stubs.ts` is used and only the step that needs it fails.

| Missing | Effect |
|---|---|
| `GEMINI_API_KEY` | every `llm`, `llm-review`, `image-generate` step and image posts fail |
| `TOKEN_KEY` | Metricool cannot be connected; every Metricool step fails |
| `KB_MCP_URL` or `KB_API_KEY` | `kb-retrieve`, the citations check and confirmed-proposal sync fail |
| `GCS_BUCKET` | `render` and `image-generate` cannot upload |
| tenant `settings.site` or its `GITHUB_TOKEN_*` | `site-list` and `site-propose` fail with a message naming what is missing |
| `PAGESPEED_API_KEY` | nothing breaks: PageSpeed answers with a lower quota |

Not implemented on purpose (returning empty, logged): `getPostMetrics` and `getGbpSearchKeywords`
in the Metricool client, until the metric ids are read from a real `getAnalyticsAvailableMetrics`.
So `metrics-fetch` brings no clicks yet and `/results` ranks by leads only.

## TODO(verify)

Every assumption that needs a real service to confirm. File and line as of this commit.

| Where | What |
|---|---|
| `platform/back/src/connectors/metricool/client.ts:9` | every Metricool result shape is parsed leniently until checked on the VM (M1) |
| `platform/back/src/connectors/metricool/client.ts:50` | `createScheduledPost` result: the id field name |
| `platform/back/src/connectors/metricool/client.ts:60` | which `getBrandSettings` keys mean a connected network |
| `platform/back/src/connectors/metricool/client.ts:120` | `createScheduledPostForReview` needs a Metricool plan with team management |
| `platform/back/src/connectors/metricool/client.ts:128` | the post id field in the schedule response |
| `platform/back/src/connectors/metricool/client.ts:145` | per-post metric ids (clicks, impressions, interactions) |
| `platform/back/src/connectors/metricool/client.ts:153` | Business Profile search keyword metric ids |
| `platform/back/src/connectors/metricool/client.ts:167` | best-time result: which field holds the time |
| `platform/back/src/connectors/metricool/oauth.ts:18` | whether a token with only `mcp:write` can schedule |
| `platform/back/src/connectors/kb/index.ts:8` | the knowledge base adapter is a guess |
| `platform/back/src/connectors/kb/index.ts:37` | every KB tool name and argument; tenant and status as tags or metadata |
| `platform/back/src/render/image-generator.ts:35` | Gemini returns PNG (stored as `image/png`) |
| `platform/back/src/connectors/audit/sources.ts:110` | PageSpeed `locale=es` gives Spanish audit titles |
| `platform/back/src/connectors/audit/signals.ts:182` | PageSpeed response field names |
| `marketing/brand/templates/README.md:127` | how Google crops a 1200x900 Business Profile post in Maps and Search |

## Known gaps

- **GCS credentials inside the containers.** Fixed in `platform/deploy/cloud/compose.yml`: worker and
  renderer mount `/opt/dsm/gcs-writer.json` read-only (see platform/deploy/README.md for the file mode).
  Untested; copy `compose.yml` to the VM by hand (deploy README, step 2.3).
- **Monthly limit for tenant 1** is empty after `seed:tenant` (no number exists in `marketing/facts/`): set it
  in the portal (Clientes y usuarios, field per tenant) before the first job, or the budget gate does
  nothing. Inicio shows a warning while a tenant has none.
- **Renderer env file**: the renderer now reads `/opt/dsm/renderer.env` (local: `platform/back/renderer.env`),
  not `back.env`. Create it before the next deploy (deploy README step 2.4) and copy `compose.yml` to the VM.
- **Base branch for post PRs** is set to `master` in the seed (the plan's recommendation); the
  decision is still open in `PLATFORM-PLAN.md`.
- **Only v3 uses the v2 templates.** social-post, from-article and weekly-batch v3 (released
  2026-12-06) use them; blog-article and presence-audit stay on v1 and v2. New tenants default to
  the highest released version, so v3 is what runs unless a tenant pins another.
- `seed:tenant` runs from a checkout (it reads `marketing/facts/`), not from the production image.

## Open from code review 1 (docs/reviews/code-review-1.md)

Deferred, not fixed yet:

- **9** Token in localStorage for 12 h, no revocation, no CSP or security headers in `platform/front/nginx.conf`.
- **10** Per-tenant cap and approve/reject are check-then-act, not atomic (`engine.ts` `advance`, `decide`).
- **11** LLM calls that throw (schema failure) are never costed (`llm/call.ts`).
- **14** OAuth callback not bound to the browser that started it (`oauth.ts`, `tenants.routes.ts`).
- **16** A hung step is never swept (heartbeat keeps beating); a graceful stop fails in-flight steps.
- **19** Deploy health check covers only the API, not worker and renderer (`platform/deploy/cloud/deploy.sh`).
- **22** `kbSync`: one failing proposal blocks later ones; two sweeping workers could add entries twice.
- **25** Generated images always stored as `image/png` under a model-chosen file name.
- **24 (part)** Front container still runs the nginx master as root: `nginxinc/nginx-unprivileged`
  (port 8080) not adopted because its tag could not be verified offline.

## Before the first real run (M1), in order

1. **Secrets file** `/opt/dsm/back.env` on the VM (deploy README step 4): `PG*` from
   `/opt/repcom/back.env`, `JWT_SECRET`, `TOKEN_KEY`, `GEMINI_API_KEY` (paid billing on),
   `KB_MCP_URL`, `KB_API_KEY`, `GCS_BUCKET`, `GOOGLE_APPLICATION_CREDENTIALS`, `PUBLIC_URL`,
   `GITHUB_TOKEN_DATA_SHUFFLE`, `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`; `PAGESPEED_API_KEY` optional.
2. **Check the database user may create the `dsm_pgboss` schema** (pg-boss needs it; open in the plan).
3. **DNS** A record for `marketing.data-shuffle.com`, host nginx and certbot, deploy secrets in the
   `production` environment (deploy README).
4. **GCS bucket** and a write-only service account, and fix the credentials mount above.
5. **Create the platform's knowledge base and its `kb_` key**, then read its real MCP tool list and
   fix `defaultKbAdapter` in `platform/back/src/connectors/kb/index.ts` (tool names, tenant tag, status).
6. **Deploy** (manual workflow). Migrations run at API start. Then `npm run seed` (first admin) and
   `npm run seed:tenant` (Data-Shuffle and its facts) from a checkout with the production values.
   Set the tenant's monthly limit in the portal.
7. **M1 test 1, Metricool OAuth from the server:** Conexiones, connect read and write; check
   `listBrands` shows brand 7655806. Fix the result parsers marked TODO(verify) in
   `client.ts` against the real answers, and the metric ids for `getPostMetrics`.
8. **M1 test 2, Gemini writes a post José would approve:** run `social-post` v2 for one topic and
   review it in the portal.
9. **M1 test 3, the renderer outputs a PNG with the real fonts:** the same job's `render` step;
   open the image from the job page.
10. **M1 test 4, Metricool accepts a GCS media link in a draft:** approve the job; the post must
    appear as a draft in Metricool with its image.
11. **Website repo** (its own session): commit the pending files, add `.platform/site.json`, and
    branch protection on `master` before the first `post/*` PR.
