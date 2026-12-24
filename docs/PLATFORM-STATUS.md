# Platform status

Written 2026-12-06, at the end of the MVP build. Nothing has run against a real service: every
statement below is "written, typed and unit-tested", not "works in production". The spec is
`docs/PLATFORM-BUILD.md` (its last section lists what changed during the build); the why is in
`docs/PLATFORM-PLAN.md`.

## IMPORTANT: shared VM after the move to stenmur (2026-12-12)

stenmur (`/opt/stenmur`) now terminates TLS for every site on the VM from a container, so each app it
proxies is also published on the Docker bridge `172.17.0.1`. The VM was changed by hand; the sources below
must follow, or the next hand copy of a compose file drops the line and takes that site offline.

| Done | What | Where |
|---|---|---|
| [x] | dsm: `front` also on `172.17.0.1:8320` | this repo, `platform/deploy/cloud/compose.yml` (c650bde) |
| [ ] | repcom: add `- "172.17.0.1:${WEB_PORT:-8310}:80"` under the `127.0.0.1` line, update the "host nginx" comment and its deploy README | repo `repcom`, `deploy/cloud/compose.yml` line 31 (José or repcom's agent) |
| [ ] | STBPOS: add `- "172.17.0.1:${WEB_PORT:-8300}:80"` the same way, update its README | repo `NelosoftSTB`, `NelosoftPymesInstaller/cloud/compose.yml` line 19 (José or its agent) |
| [ ] | **Before 2027-01-13**: move every site to a stenmur managed certificate (the current ones are certbot copies stenmur does not renew; POS expires first, then doccano 01-18, n8n 01-19, repcom 03-01, dsm 03-11, stenmur 03-12), then `systemctl disable --now certbot.timer` | stenmur console, one site at a time |
| [ ] | `systemctl disable nginx` once stenmur has run cleanly for a few days (else host nginx grabs 80/443 after a reboot) | VM |
| [ ] | WAF to `detect` on every site, read the audit log for a week, then `block` with exclusions | stenmur console |
| [ ] | n8n (5678) and doccano (8000) listen on `0.0.0.0`: confirm the GCP firewall blocks them from the internet | GCP console |
| [ ] | dsm login limit behind stenmur: if every visitor looks like one IP, set `TRUST_PROXY` in `/opt/dsm/back.env` | VM |
| [ ] | redash (5000) and `apps.serviciostbernal.com` (3000) were dead before the move and were not migrated: decide whether they still exist | José |

**Moving the certificates to stenmur (do it before the first expiry, 2027-01-13).** Today every site uses
TLS source "Your own" with certbot copies in `/opt/stenmur/certs/<domain>/` (`fullchain.pem`, `privkey.pem`).
Nothing renews them: certbot's own renewal needs host nginx, which is stopped. For each site, one at a time,
on a quiet day (console through `ssh -N -L 9200:127.0.0.1:9200 maca@apps.serviciostbernal.com`, then
`http://localhost:9200`):

1. Certificates page: new certificate for the domain, HTTP-01 challenge. stenmur owns port 80 now, so it can
   answer the challenge. Wait until it shows issued. If it fails, read the error before retrying: Let's
   Encrypt allows only 5 failed attempts per domain per hour.
2. The site: TLS, source **Managed**, pick that certificate, keep "Redirect HTTP to HTTPS", Save, **Apply**
   (Save alone does not reach nginx).
3. Check: `echo | openssl s_client -connect <domain>:443 -servername <domain> 2>/dev/null | openssl x509 -noout -enddate -issuer`
   shows a new expiry date.
4. When all six are managed: `sudo systemctl disable --now certbot.timer`, and delete the copies in
   `/opt/stenmur/certs/`.

stenmur warns 14 days before a certificate expires (checked every 6 h), but the warning is not a renewal.

Fallback to host nginx: `cd /opt/stenmur && sudo docker compose stop nginx stenmur && sudo systemctl start nginx`.

## IMPORTANT: public sign-up is open (2026-12-12), with only light guards

The landing page (`/` for visitors) lets anyone create an account at `/registro` (`POST /auth/signup`).
Guards today: a "Soy una persona" checkbox plus a hidden honeypot field, the login rate limit (10/min per IP),
and a cap of `SIGNUP_MAX_USERS` member accounts (default 10, counted over all members; raise it in
`/opt/dsm/back.env`). AI spend is capped per user (1 USD/month) and per company (5 USD/month). The checkbox and
honeypot stop only naive bots. Before opening to the public:

| Done | What |
|---|---|
| [ ] | **Email verification**: a new account confirms its email before it can create a company or run AI (needs an email sender: SMTP or a transactional service, plus its key in back.env). |
| [ ] | **Real bot protection** on sign-up (and login): a CAPTCHA such as Cloudflare Turnstile or hCaptcha, verified server-side; the checkbox goes. |
| [ ] | **Forgot password**: reset link by email, single use, short expiry (same email sender). Also "change password" in Mi cuenta. |
| [ ] | **Terms of use and privacy policy**: the texts live on the homepage site (https://iapuru.com/terms/ and /privacy/, Spanish /es/terminos/ and /es/privacidad/, repo iapuru-website); the app links there from sign-up. Still to do: the real texts (Ley 81 de Panamá: what data, documents and site text are stored, the AI provider, retention, deletion on request; plus **API and MCP terms**: acceptable use, quotas, key security, no resale), store the accepted version and date at sign-up, and ask existing users to accept on their next login. |
| [x] | **Sign in with Google and Microsoft**: built 2026-12-24 (`back/src/routes/sign-in.routes.ts`, migration 0020); each button shows once its `GOOGLE_CLIENT_ID`/`_SECRET` or `MICROSOFT_CLIENT_ID`/`_SECRET` is in the VM env. Original plan: José registers a Google OAuth client (consent screen: homepage https://iapuru.com/, privacy https://iapuru.com/privacy/, verified domain; scopes openid, email, profile) and a Microsoft Entra app (`/common`; shows "unverified" until publisher verification). Redirect URIs `https://app.iapuru.com/api/auth/{google,microsoft}/callback`. Code: a `dsm_identities` table (user_id FK cascade, provider, subject, email, created_at, unique(provider, subject)), `password_hash` nullable; match by provider + subject, never by email alone; `GET /auth/:provider/start` (code flow, PKCE, state and nonce in a short-lived signed cookie) and `/callback` (verify the id_token; Microsoft `/common` means checking the issuer against the token's `tid`), find or create the user, `signFor`; auto-link to a password account only when the email is verified (Google `email_verified`, never Microsoft personal accounts); keep `SIGNUP_MAX_USERS`; the SPA gets its JWT through a one-time code exchanged by POST, never in the URL. Front: "Continue with Google / Microsoft" on /login, /registro (with `?lang`) and the OAuth consent page's login step; "set a password" in Mi cuenta for accounts without one. Client IDs and secrets in env and `config.ts`. The privacy policy on iapuru.com lists what is received (name, email) when it ships. Covers email verification for these users only. Apple only if an iOS app exists. |
| [ ] | Homepage (now iapuru-website): real testimonials instead of examples, paid-plan feature lists that match what is built, the FAQ answer on cancelling. |

## Public API and MCP connector (read-only v1 built 2026-12-12)

Plans and design in `docs/PRODUCT-PLANS.md`. Built: plans and subscriptions (manual provider), plan limits
(402 `plan_limit` on companies, invites, accept, sign-up), API keys (Mi cuenta > Plan), `/api/v1` read
endpoints (companies, profile, plan, tasks, usage) with OpenAPI at `/api/v1/docs`, and the MCP server at
`/api/mcp` (list_companies, get_plan, list_tasks, get_task, get_usage). Keys and connection instructions on
the portal page "API y MCP" (`/presencia/api`); since 2026-12-12 a key reaches one company (see the write-tools row below). Key auth checks revoked/expired,
the plan's `api`/`mcp` flag, a daily quota (`dsm_api_usage`) and 60 requests/min per key.

| | To-do |
|---|---|
| [x] | OAuth sign-in for the MCP server (claude.ai and ChatGPT custom connectors): discovery documents, dynamic client registration, authorization code + PKCE S256, refresh rotation, `/conectar` consent page, "Apps conectadas" on API y MCP (`back/src/routes/oauth.routes.ts`, migration 0012). Access tokens are 1 h `dsk_live_` rows in `dsm_api_keys`. Tested end to end locally with the MCP SDK; not yet against real claude.ai or ChatGPT, and nginx must be redeployed for the `/.well-known/oauth-*` proxy. |
| [x] | **API v2 writes (build steps 2 and 3, 2026-12-12, migration 0014)**: keys belong to one company (`POST/GET/DELETE /companies/:id/api-keys`, `dsm_api_keys.tenant_id`, revoked when their creator leaves or the company is archived; the old `/api-keys` routes are gone); `PATCH /v1/companies/{id}/tasks/{task}`, `PUT .../fields/{field}`, `PATCH .../sections/{section}` (all or nothing), `GET .../sections/{section}`; ETag + If-Match (412), Idempotency-Key (24 h, `dsm_idempotency`); history in `dsm_changes` with `GET /companies/:id/changes` and `POST .../changes/:id/undo`; OAuth approve takes `write` and no company list (a connection reaches all the person's memberships); MCP `set_fields`, `set_task_status`, `get_section`. Code: `back/src/api/write.ts`, `back/src/routes/company-api.routes.ts`. Tests: `tests/api-writes.test.ts` (queue-mocked DB) plus a local smoke on the dev DB (rollback, undo, replay checked). Not done: file upload, brand kit, profile, context, AI actions (step 4), If-Match on section PATCH, portal screens (front agent). |
| [x] | **API v2 steps 4 and 5 (2026-12-12, migration 0015)**: `POST/DELETE /v1/companies/{id}/tasks/{task}/fields/{field}/files` (multipart, same type/size rules, history kind `file`, listed in `GET .../tasks/{task}` as `files`), `GET/PATCH .../brand-kit`, `PATCH .../profile`, `GET/PUT .../context`, `POST .../tasks/{task}/ai`, `POST .../plan`, `GET /v1/jobs/{id}`, `POST /v1/jobs/{id}/apply`, `GET .../tasks/{task}/prompt`; MCP `set_profile`, `set_brand_kit`, `run_task_ai`, `get_job`, `apply_job`, `get_prompt`. Webhooks (`dsm_webhooks`; events `task.updated`, `plan.ready`, `job.finished`; HMAC `X-DSM-Signature`, pg-boss queue `webhook`, the worker must run it; 20 failures disable; SSRF guard in production): portal routes `/companies/:id/webhooks` (GET, POST, DELETE, `/test`). Undo works for kit and profile values, refuses file and context changes (`not_undoable`). Code: `back/src/api/{content,ai,kit-slots}.ts`, `back/src/webhooks/webhooks.ts`. Tests: `api-step4.test.ts`, `webhooks.test.ts`. Not done: Idempotency-Key on file upload, the portal webhook page and the `file`/`context` change kinds in the portal (front agent). |
| [x] | **Files through the API and MCP (2026-12-22)**: `POST /v1/companies/{id}/brand-kit/files/{slot}` and `DELETE .../brand-kit/files/{fileId}`; `GET .../brand-kit` lists the files per slot with `accept`. MCP `upload_file` (target `kit:<slot>` or a task field, base64, up to 11 MB decoded, 16 MB body on `/api/mcp` only), `list_files`, `delete_file`, `get_brand_kit` (not for wizard-only tokens). One path (`content.ts putFile`): type whitelist, slot `accept`, magic bytes (PNG, JPEG, WebP, GIF, PDF), strict SVG check (`media/svg.ts`, rejects scripts, on* handlers, foreignObject, external references: `unsafe_svg`; also on the portal upload). A single slot that has its file is 409 `file_exists` (same as the portal, which hides the drop zone). `get_task`/`get_section` fields carry `type` (text, file, kit) and `kit`/`kitSlot`; `get_task` adds `stepDetails`. Tests: `api-files.test.ts`, `kit-slots.test.ts` (back copy equals front kit.ts). |
| [x] | **Gratis wizard-only MCP and profile-aware task lists (2026-12-20)**: an OAuth token on a plan without `mcp` is accepted (`KeyCtx.wizardOnly`, 200 requests a day) and the MCP server then registers only `list_companies`, `create_company`, `get_profile_questions`, `set_profile`, `get_profile`, `get_usage`; company keys and `/api/v1` still answer 402; OAuth approve no longer checks the plan. `create_company` (write scope, OAuth only, same plan limit as the portal through `createCompany` in `companies.routes.ts`); `get_profile_questions` and `set_profile` with `done` (the portal does not reopen the wizard) use `back/src/api/profile-rules.ts`, a port of the portal's questions and hide rules (`tests/profile-rules.test.ts` fails if they drift). `list_tasks`, `get_section`, `get_task` now carry `applies` and `whyNot`, and a task the profile rules out is `na` unless done. Portal: `/presencia/api` and `/presencia/cuenta` open without a company; the free plan sees the connect guide, Apps conectadas and a note. Tests: `tests/wizard.test.ts`, `App.test.tsx`. Not done: priority lowering (the portal's "lower" rules) is not in the API. |
| [ ] | Check the real menu names for adding a custom connector in Claude and ChatGPT, and test both against production (the "API y MCP" page guesses ChatGPT's path). |
| [ ] | OAuth: dynamic client registration is only rate limited (no cap on stored clients); a connection's "last used" updates only on refresh; CORS is off, so browser MCP clients (Inspector) cannot connect. |
| [ ] | Roadmap items not built yet (docs/reviews/presence-roadmap.md): monthly re-scan with alerts and reminders (needs a scheduler and email/WhatsApp), read-only Google/Meta connections, competitor benchmark, review QR kit, write tools in the MCP. |
| [ ] | Presence score baseline is stored in the `perfil-negocio` values by Mi panel; a wizard save from a stale copy can drop it (it is re-taken on the next view). Move it to its own field if it matters. |
| [ ] | Plan limits are count-then-insert: two simultaneous requests can overshoot by one. Add a lock or constraint if it matters. |
| [ ] | Payment provider (placeholder `manual` provider; plans are set by the admin). See `docs/PRODUCT-PLANS.md`. |
| [ ] | AI caps per plan, after measuring real spend. |
| [ ] | Real 429s (quota, rate limit) not exercised against a live server; only mocked tests. |

## Company versions and history (2026-12-12, migration 0016)

Every change is recorded (portal saves, context, files, restore as actor `user`), versions are saved
(manual, monthly, before a plan, before applying AI to several fields, before a restore), compared and restored
(owners only), with a retention window by plan (`historyDays`). Design: docs/PRODUCT-PLANS.md section 11.
Verified on the dev database with an in-process smoke; the worker's two pg-boss jobs (purge 03:30, monthly
04:00 on the 1st) are written and typed but have not run in a real worker yet. The portal screens are pending.

## Public image links (2026-12-22, migration 0017)

- Images marked `public: true` (brand kit slots in `front/src/checklist/kit.ts` and `back/src/api/kit-slots.ts`, parity tested; catalogue file fields in `sections.json`) get login-free links, served by `back/src/routes/public-files.routes.ts` at the origin root (`/f/`, proxied by `front/nginx.conf` and the Vite dev proxy).
- Latest (newest file, single-file targets only, cache 5 min): `/f/<publicId>/<task>/<field>/<name>`; versioned (immutable): `/f/<publicId>/<task>/<field>/<fileId>/<name>`. Kit slots use task `media-kit`. `publicId` is `dsm_tenants.public_id` (random, not the internal id). The file name is not matched.
- 404 for private targets, deleted files and paused companies. SVG gets the sandbox CSP; CORS `*`; nosniff.
- REST and MCP return `publicUrl` and `latestUrl` (null when private); absolute when `PUBLIC_URL` is set, otherwise relative. The portal shows "Copy link" on public images.
- Public today: logos (primary, dark, symbol), favicon, app icon, profile picture, social image, all covers, highlight covers, photos (business, storefront, team), QR images, and the Apple Maps `cover-photo` field. Never: vector originals, videos, any document field.

## Uploads without base64, kit fields, server version (2026-12-22, migration 0018)

- `get_task` / `get_section`: a `kit` field now carries `files` (its slots' files with publicUrl/latestUrl) and, for a text slot, its text as `value`. Additive.
- `file_exists` names the user-facing target (`kit:favicon`) and the existing file id.
- MCP instructions (all tokens) state the server version and "reconnect if a tool is missing"; `get_usage` has `serverVersion`. Version: `APP_VERSION` env (back Dockerfile build arg, passed by the deploy workflow), else version.txt, else "dev".
- `create_upload_url` (MCP, `POST /v1/companies/{id}/upload-urls`): single-use 15 minute link, `PUT /api/uploads/:token` with the raw bytes (20 per minute per IP). Table `dsm_upload_tokens` keeps only the sha256 of the token. The PUT runs putFile as the key or connection that made the link; a refused file gives the link back. Not for wizard-only tokens.
- `upload_from_url` (MCP, `POST /v1/companies/{id}/files/from-url`): https only (http://localhost outside production), webhook URL check plus `safeLookup` at connect time, 3 redirects each re-checked, 10 s in total, 25 MB cap.

## Domain check, decisions log, file targets (2026-12-23, migration 0019)

- **Domain check** (`platform/back/src/api/domain-check.ts`): public RDAP through the IANA bootstrap (cached a day), https
  only, 8 s, `getOnce` with the address guard. 404 "Looks free", 200 "Registered" (registrar, expiry), else "Couldn't
  check"; never "available". 30 a minute per person or key (in memory). Portal `GET /checklist/domain-check?name=`,
  API `GET /v1/domain-check?name=`, MCP `check_domain` (also in the wizard-only set). UI: under `domain-options` (choose-name) and `main-domain` (own-domain).
  Only one label plus the TLD is accepted, so `.com.pa` names are refused until the 2-level case is wanted.
- **Decisions** (`dsm_decisions`, `src/api/decisions.ts`): portal `/companies/:id/decisions` (History page, tab
  "Decisiones"), API `/v1/companies/{id}/decisions` (+ PATCH/DELETE), MCP `list_decisions`, `add_decision`,
  `update_decision`; latest 20 in `get_business_facts` as `decisions`. Each write is a `dsm_changes` row of kind
  `decision` (not undoable), snapshots carry them, diff and restore handle them (a version saved before this has no list and is skipped).
- API and MCP file views now carry only `target` (`kit:<slot>` or `task/field`); the portal's own routes keep `fieldId`.
- `x-content-type-options` sent twice: the API sets it once and this repo's front nginx adds none, so the second copy comes from the TLS proxy (stenmur) in front. Not fixable here.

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

## TODO: Iapuru dogfooding leftovers (docs/reviews/dogfooding-notes.md, 2026-12-23)

- [ ] **12** Under the company name field: "You can change it later" (es and en).
- [ ] **20** The Gratis wizard-only note (`getUsage` in `back/src/api/service.ts`) names the plan that unlocks
  the guide, its price and the plans page link, instead of "other plans unlock the rest".
- [ ] **24** Tasks hidden because a network was not chosen (YouTube, X, Threads, Pinterest) say "reserve the
  handle anyway", so they agree with `other-reserve-handle`, which lists every network.
- [ ] **26** A date field type (repeatable per domain) so domain expiry can trigger a reminder. Do it with
  the monthly re-scan and alerts launch gap.
- [ ] **49** Move to app.iapuru.com (plan agreed with the dogfooding session 2026-12-23): DNS and stenmur host
  and PUBLIC_URL are José's; then update docs, landing copy and the deploy health URL; keep
  dsm.data-shuffle.com as a full alias (never redirect /api/* or /f/).
- [ ] **50-54** (not yet prioritised): a check_dns tool to prefill the DNS task; subdomain products in the
  DNS and hosting tasks; `list_tasks` with a bad section gives a clearer error and a smaller answer;
  `check_domain` on domains the company already owns; `set_fields` answers less than the whole task.
- [x] **Landing leaves** (built locally 2026-12-24, not pushed: `front/src/site.ts` holds the homepage URLs; `?lang` honoured; nginx robots and noindex) (José 2026-12-23: homepage moves to its own repo iapuru-website, Astro on Hostinger).
  After the site is live on iapuru.com and app.iapuru.com is set up: delete `front/src/landing/`, `/inicio` and
  the Legal routes; "/" without a token goes to /login; logout goes to https://iapuru.com; noindex and robots
  `Disallow: /` on the app host; legal links point to iapuru.com/terminos and /privacidad. The site reads
  prices from the public `GET /api/plans` at build time (finding 55, nothing to build).
- [ ] **56** Decisions: a `decidedBy` (free text, for example "José") separate from `createdBy` (the actor),
  optional `decided_by` in add_decision and update_decision, shown as "Decided by X, recorded by Y".
- [ ] **6** A guide group after presence (pricing, payments, support, first customers). José: after the
  launch gaps.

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
3. **DNS** A record for `dsm.data-shuffle.com`, host nginx and certbot, deploy secrets in the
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
