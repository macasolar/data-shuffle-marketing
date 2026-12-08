<!--
Saved 2026-12-05 from the Claude Doc "Marketing Platform Plan":
https://claude.ai/artifact/Mo21uRe5p3SyvSPyo8LkZw (doc revision 22).
The doc is the live version; this file is a snapshot of it. Nothing in this
plan is being executed until José gives instructions. The architecture
diagram is not reproduced here; see the doc.
-->

# Marketing Platform Plan

Dec 5, 2026 · @Jose Vieyra

## Summary

A multi-tenant platform that turns a topic into a blog post and social posts for each network, gets them approved, publishes them, and shows the results. It runs at marketing.data-shuffle.com on the existing Google Compute Engine VM.

Customer 1 is Data-Shuffle, the company building it. Customer 2 is STB, then others. Data-Shuffle gets no special treatment in the code.

Status: designed, not built, and nothing runs yet. The marketing repo holds a tested Python runner (`ds`) from November whose prompts and checks get ported; the runner itself is retired. The knowledge base service at knowledgebase.1-q.io is being connected.

## Decisions made

| Decision | Reason |
| --- | --- |
| A product for other companies, multi-tenant | Data-Shuffle is customer 1, STB customer 2 |
| Lives in `data-shuffle-marketing`, as a TypeScript monorepo like repcom | Same domain; repcom's stack and deploy already run on the same VM |
| The website stays its own repo | It has its own deploy and CI; the platform reaches it through a site connector |
| Postgres plus the knowledge base are the source of truth | Other customers have no git repo of facts; git stays only where a customer's site is git |
| Own job queue (pg-boss), not n8n, LangChain or LangGraph | n8n's license likely requires a paid Embed license for a product; job state in one place; testable code; an approval is just a status |
| n8n only at the edges | Alerts and webhooks, and customers can plug in their own n8n, Make or Zapier |
| Multi-LLM through the Vercel AI SDK, Gemini key for now | Structured output checked by zod; switching provider is one line |
| Each generation step is one structured call, no agent with tools | Works with any model, and the model cannot act on text injected into a fact |
| Metricool sits beside the platform, connected through its MCP with OAuth | No paid API needed; Metricool keeps publishing and its phone app |
| Email and password login, users per customer | Same as repcom |
| Cost is measured from day one, not budgeted by guess | Token usage is recorded on every call |
| Nothing runs yet | José's call: more to explore first |
| The database is repcom's cloudclusters Postgres, tables prefixed dsm\_ | No database to run or back up on the VM, and the pattern repcom already uses. A separate user comes before the first paying customer. |

## Repos

| Repo or service | Role | What changes |
| --- | --- | --- |
| `data-shuffle-marketing` | **The platform**: portal, API, workers, renderer, deploy | Restructured into a TypeScript monorepo like repcom. Its Data-Shuffle content (`marketing/facts/`, `marketing/brand/`, `marketing/strategy/`) becomes customer 1's starting data, imported once. The Python `ds` is retired after its prompts and checks are ported. Its rules stay: rule 0 (only touch this repo), no em dashes. |
| `website-data-shuffle` | Still the public website. For the platform it is customer 1's site, reached through the GitHub site connector: it receives pull requests and its CI checks them. | Small changes, listed under Website repo changes. No platform code goes here. |
| `repcom` | Reference only: stack, login and deploy pattern to copy | Untouched |
| n8n (José's instance) | Edges only: receives alerts and job events | Not a repo |
| knowledgebase.1-q.io | The knowledge base service, over MCP | External service, details to come |

Each repo has its own Claude session, and each session may only write to its own repo. The marketing session builds the platform; the website session makes the website-side changes.

## Architecture

[Diagram in the doc: architecture, 4 containers on the VM, 6 outside services]

The portal only reads and writes Postgres. Every call to an AI model, Metricool, the website repo or the knowledge base goes through a worker, so a slow or costly call never blocks the portal.

## Stack

| Layer | Choice | Why |
| --- | --- | --- |
| Language | TypeScript, Node 22, everywhere | One toolchain; zod schemas shared from database to UI |
| API | Fastify 5, Drizzle, zod, JWT, rate limiting | Same as repcom |
| Portal | React 19, Vite, Tailwind, TanStack Query, react-router | Same as repcom |
| Database | Postgres, repcom's cloudclusters database, tables prefixed dsm\_, pgvector later | One store for everything, including the queue |
| Queue | pg-boss | Retries, delays and scheduled jobs inside Postgres, no Redis |
| AI | Vercel AI SDK; Gemini by default, model chosen per step | Structured output checked by zod; token usage on every call |
| Metricool | `@modelcontextprotocol/sdk` client, OAuth with self-registration, separate read and write tokens, encrypted at rest | Verified possible without the paid API |
| Images | Playwright and Chromium in their own container, using the existing HTML templates | Real brand fonts and logo |
| Media | Google Cloud Storage bucket, public links with random paths | Metricool only accepts public URLs |
| Login | Email and password (scrypt), JWT | Same as repcom |
| Deploy | Copied from repcom: images on GHCR tagged by commit, a restricted SSH key, `deploy.sh` with lock, health check and rollback, host nginx and certbot | Already proven on the same VM |

## Workflows

Every workflow is created from the portal and stops for a human approval before anything goes out.

| Workflow | Steps |
| --- | --- |
| Article plus social | topic → article and images → approve → proposed to the website → merged → posts for each network → approve → Metricool |
| Social only | topic, fact or offer → posts for each network → approve → Metricool |
| From an existing article | URL → posts for each network → approve → Metricool |
| Weekly batch | weekly plan → a week of posts → approve → Metricool |
| Page edit | change request → proposed edit to the website → reviewed and merged |
| Presence audit | Metricool and public sources → findings and setup guide → reviewed |
| Results | Metricool numbers (GA4 later), per post, per article and per month |

Target cadence for Data-Shuffle: 3 LinkedIn, 2 Instagram plus Facebook, 1 Google Business Profile post a week, and one to two articles a month.

## Job engine, visibility and cost

A job is a row in `jobs`; each of its steps is a row in `job_steps` and a task on the pg-boss queue. A finished step queues the next one, or stops at `awaiting_approval` until someone approves in the portal.

### Workers

- The `worker` container runs the same image as the API, started as `node dist/worker.js`, on the queues `llm`, `publish`, `metrics` and `audit`. The `renderer` container runs Chromium on the `render` queue.
- Each queue has its own concurrency limit: `llm` stays under Gemini's per-minute limit, `render` runs one or two at a time.
- At most N running jobs per customer, so one customer cannot block the rest.
- Only temporary failures retry (timeout, rate limit, 5xx). A validation failure stops the job for a person.
- No double posting: the send step marks itself `sending` before calling Metricool and saves the post ID right after. After a crash it checks `getScheduledPosts` before sending again.
- Each customer's weekly batch is a scheduled job in the same queue, not a separate cron.
- More load: `docker compose up --scale worker=2`.
- The queue never starts containers itself: that needs the Docker socket, which on a shared VM is root.

### Visibility

| Table | Records |
| --- | --- |
| `jobs` | Customer, type, input, status, who created it, timestamps, total cost |
| `job_steps` | Step, status, attempt, which worker, duration, error |
| `llm_calls` | Provider, model, prompt version, tokens in and out, cost, latency, prompt and response |
| `workers` | Worker ID, queue, code version, last heartbeat, current step |

Workers update their heartbeat every few seconds; a silent worker or an overdue step is marked stuck. Portal screens: **Live** (workers, queue depth, jobs in progress), **Runs** (every job with a step timeline, each AI call with its prompt, response and cost, and a retry button), **Costs** (per customer per day and month, per workflow, per model, and the average cost per job type). Data-Shuffle as platform admin sees everything; a customer sees only its own jobs. Prompts and responses are kept N days, then only the numbers.

### Cost control

1. A dated price table per model; each call's cost comes from the token usage the SDK reports. Other costs (Places API, storage) go in the same ledger with a different `kind`.
2. Before a job starts: this month's spend plus the average for this job type must stay under the customer's limit, or the job waits and says why.
3. `maxOutputTokens` on every call and a maximum number of retries.
4. A running job that passes a few times its type's average cost stops as `over_budget`.
5. Kill switches: pause one customer, or all queues.
6. Daily spend over a threshold sends a webhook alert (n8n picks it up).
7. Backstop on Google's side: a budget alert and a request quota on the Gemini project. Budget alerts only notify; the quota is what caps.

## AI and guardrails

Each generation step is one structured call: the customer's facts and brand go in as context, and JSON checked against a zod schema comes out. The prompts come over from `ds`; its agent design does not, because it only works with Claude. Gemini is the default for now; its key needs paid billing before any customer data goes through it, since the free tier may let Google use what is sent.

Guardrails, strongest first:

1. **No tools during writing.** The model returns JSON and nothing else, so text injected into a fact cannot make it act.
2. **Every claim cites knowledge base entries.** Each post returns the IDs of the entries it used; code rejects an ID that does not exist, is not confirmed, or belongs to another customer.
3. **Customer text is marked as data** in the prompt, delimited, with instructions that it is never an instruction.
4. **Output checks in code**: schema, word limits per template, banned phrases, em dashes.
5. **A second, cheaper model reviews** the output for unsupported claims and voice.
6. **A human approves** before anything is published.
7. **Isolation**: a job sees only its own customer's data and credentials; the step holding Metricool's write token never sees unvalidated model output.
8. **Reading websites** (onboarding, audit) is a separate step: only the customer's own domains, pages stripped to text, results treated as untrusted and sent to the knowledge base for review.
9. **A usage limit per customer.**

## Metricool and analytics

The platform can connect to Metricool's MCP (`https://ai.metricool.com/mcp`) from the server without the paid API. Verified on 2026-12-05 from Metricool's public OAuth metadata, it supports:

- **Self-registration** of clients, so the server registers itself and needs no Claude Code.
- **PKCE and refresh tokens**: one login per customer, then it renews itself.
- **Separate `mcp:read` and `mcp:write` scopes**: analytics holds a read-only token, and only the scheduling step uses write.

Each customer presses "Connect Metricool" once. Later customers either connect their own Metricool account or become a brand under Data-Shuffle's, agency-style.

Constraints: media must be public URLs (hence the GCS bucket); there is no delete tool; "send for review" may need a Metricool team plan (not verified).

Data-Shuffle's brand (7655806) has Facebook, Instagram, LinkedIn, Google Business Profile, the website, Meta Ads and Google Ads connected. What its analytics already give, so GA4 can wait:

| Source | Data |
| --- | --- |
| Google Business Profile | Reviews with text, rating and whether they were answered; the search keywords that found the profile; posts and photos with dates and views; reach in Maps and Search; website, call and directions clicks; messages and bookings |
| All networks | Impressions, interactions and engagement per post |
| Ads | Spend, CPC and CPM per campaign |
| Website | Visits, traffic sources, top pages, views per blog post (from the Metricool tracker) |

## Site connector

One interface with one implementation per kind of website: GitHub-hosted sites first (Data-Shuffle's), WordPress later. Which comes second depends on what STB's site runs on.

```ts
interface SiteConnector {
  capabilities: { pages: boolean; posts: boolean; media: boolean; checks: boolean };
  describe(): Promise<SiteModel>;              // content types, their fields, where they live
  list(type: string): Promise<ContentRef[]>;   // existing posts and pages, with their URLs
  get(ref: ContentRef): Promise<ContentItem>;
  propose(changes: ContentChange[]): Promise<ChangeRequest>;
  status(id: string): Promise<"open" | "checks_failed" | "merged" | "rejected">;
}
```

**A connector only proposes, never publishes.** On GitHub a proposal is a pull request that CI checks and a person merges. On WordPress it is a post in "pending review" that a person publishes.

On Data-Shuffle's site there are two kinds of proposal:

| Kind | Branch | May touch | Checks |
| --- | --- | --- | --- |
| New post | `post/<slug>` | Only new files: the article and its images | Full CI plus `Post PR shape`, which rejects any edit to an existing file |
| Page edit | `site/<change>` | Existing content: a pillar page, the FAQ, the cases | Full CI, and a person reviews the diff |

The connector edits content only: markdown under `src/content/` and the data in config files such as `faq.config.ts`. Never `.astro` components or layout code. Content has a strict schema, so `astro check` rejects a bad edit; code has no such net.

Each git-based site declares its structure in `.platform/site.json`: content types, where they live, where images go, and the branch prefixes. That keeps the GitHub connector generic.

One read is needed from the start: `list("post")`, because a new post must link to two existing posts. Filling the knowledge base from the website comes later.

## Knowledge base

The knowledge base is where every claim comes from. The platform has its own knowledge base on knowledgebase.1-q.io, separate from the one Claude Code signs into for hand work. The worker reaches it over MCP, the same way it reaches Metricool.

- **One knowledge base, owned by the platform.** All tenants share it, and every entry is tagged with its `tenant_id`. The worker filters every query by the job's tenant, and guardrail 2 rejects a post that cites an entry from another tenant, so one customer's facts never reach another's post even though they sit in the same place.
- **Its own API key, not a person's login.** One `kb_` key for the platform, in the VM's secrets file next to the Gemini key. Only the worker reads it, and it never reaches the browser or a prompt. Since that key can read every tenant, the tenant filter is enforced in code and tested, never left to the prompt.
- **Claude Code is a second door, not the main one.** José's OAuth login is for setting up and bulk loading by hand. The platform never depends on it.
- **Starting data:** filled once from the marketing repo's `marketing/facts/`, which already hold what Data-Shuffle's website says. Bringing in content from the website and other sources comes later.
- **Each entry is `proposed` or `confirmed`.** Only confirmed entries can be cited. Onboarding is the screen where a person turns proposed entries into confirmed ones.
- **Freshness carries over from `marketing/facts/`:** prices older than 90 days and legal facts older than 180 days need reconfirming before use.
- **Every generated post lists the entry IDs it used**, and code checks them (guardrail 2).

### It grows on every run

Every job may propose new entries, and none of them confirms itself. A proposal carries the job that made it and where it came from, and waits in the onboarding review screen like any other proposed entry.

- **What a run can propose:** a fact the reviewer added or corrected while approving a post, a gap the draft hit (a claim it wanted to make with no entry behind it), a finding from the presence audit, and a result from Metricool worth keeping ("posts about PAC billing get three times the clicks").
- **What it never does:** confirm an entry, or edit or delete a confirmed one. Text read from a crawled page or a social network is untrusted, so the most it can become is a proposal a person reads. This is the guardrail against prompt injection reaching the knowledge base.

### Its performance is measured

Each run records how the knowledge base served it, in Postgres (`kb_evals` per job, `kb_entry_stats` per entry), so the knowledge base has a score per tenant, over time, on the same dashboard as runs and cost.

| Measure | What it says | How it is counted |
| --- | --- | --- |
| Coverage | Could the draft back its claims? | Claims with a confirmed entry / claims the draft wanted to make |
| Gaps | What is missing | Lookups that found nothing, grouped by topic: the to-do list for the next review |
| Correction rate | Are the entries right? | Claims a reviewer changed or removed, traced to the entry they cited. An entry corrected twice is flagged for review |
| Freshness | Is it out of date? | Cited entries past their 90 or 180 day review date |
| Retrieval quality | Does the search find the right thing? | A fixed question set per tenant with known answers, run after every load and every night. A drop is a regression |
| Proposal acceptance | Is the enrichment useful? | Proposals confirmed / proposals made, per source |
| Outcome (later) | Do better facts make better posts? | Metricool results of posts, by the entries they used. A weak signal, read only with enough posts |

**First the numbers, then the score.** The first runs record the raw measures and set the baseline. A single combined score comes once there is data to weigh them with, the same rule as cost: build it, measure it, then set the targets.

## Presence audit

A scored checklist of a business's online presence, with specific recommendations and a step-by-step setup guide for each gap. It is step 1 of onboarding, and its public half works for prospects as a free audit that wins customers.

**From Metricool** (see Metricool and analytics), findings such as: reviews without a reply, no Business Profile post in 40 days, search keywords that no post mentions, one network getting three times the engagement of another for the same post.

**Direct checks** for what Metricool does not cover:

- Site health, with Google's free PageSpeed API.
- The customer's own website: SEO tags, pixel, sitemap, and name, address and phone matching the Business Profile.
- Business Profile fields (hours, categories, description) through Google's Places API, which is paid with a free monthly credit.

**Not done:** scraping LinkedIn or Meta profiles. It breaks their terms and gets accounts banned; use Metricool or their official APIs.

The findings and guide are generated as structured output and reviewed by a person before the customer sees them.

## Build order

Seven milestones, each ending in something a person can see. M1 comes before the engine on purpose: if a test there fails, the plan after it changes.

| # | Milestone | Done when |
| --- | --- | --- |
| M0 | Skeleton: monorepo, login, customers, users, CI, deploy | José logs in at https://marketing.data-shuffle.com and sees an empty dashboard |
| M1 | Small tests of the four risks, on the real VM | (1) Metricool OAuth from the server lists the brands; (2) Gemini writes a post in Panamanian Spanish that José would approve; (3) the renderer container outputs a PNG with the real fonts; (4) Metricool accepts a GCS media link in a draft |
| M2 | Job engine: queue, steps, worker heartbeats, AI calls with cost, limits, kill switch | Live, Runs and Costs screens show a test job with its steps and cost |
| M3 | Social-only workflow, end to end, for Data-Shuffle | Knowledge base seeded from `marketing/facts/` → 6 posts generated, validated, rendered, approved in the portal → in Metricool as drafts |
| M4 | GitHub site connector | A `post/<slug>` PR and a `site/<change>` PR both pass the website's CI; José merges them; social posts are generated from the new article |
| M5 | Presence audit and onboarding | An audit of Data-Shuffle with findings, and a screen to confirm proposed knowledge base entries |
| M6 | Analytics screens, weekly schedule per customer, customer 2 | STB runs its first batch |

## Website repo changes

Three changes in `website-data-shuffle`, made by its own session. None has started.

1. **Commit the 16 files waiting in its working tree** (related posts built at compile time, the `Post PR shape` CI job, strict content schemas, the team section showing profiles only). `Post PR shape` must be on `master` before the platform opens its first PR.
2. **Add `.platform/site.json`**, the connector's contract for this site.
3. **Document the `site/*` branch** for page edits in `CLAUDE.md` and `claude/validaciones-ci.md`.

CI already runs on every pull request whatever its base branch. The hidden `/m/` media folder planned in November is dropped, replaced by GCS; it was never built.

**Branch protection on `master` is still not set.** `deploy.yml` deploys on any push to `master` with no dependency on CI, so a red PR merged by mistake goes live. Once the platform can propose edits to existing pages, this matters more.

## Secrets and configuration

Every secret lives in one root-only file on the VM, `/opt/dsm/back.env`, read by `back` and `worker` through compose's `env_file`, the same way repcom uses `/opt/repcom/back.env`. This section lists the names; the values go only in that file. Never in this doc, in chat, in a repo or in an image.

```sh
sudo install -d -m 700 /opt/dsm
sudo install -m 600 /dev/null /opt/dsm/back.env && sudo nano /opt/dsm/back.env
```

| Variable | What it is | Where the value comes from |
| --- | --- | --- |
| `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD` | The database | Copied from `/opt/repcom/back.env` on the VM (repcom's `platform/back/.env` on a laptop): the same cloudclusters database |
| `KB_MCP_URL` | The knowledge base's MCP endpoint | `https://knowledgebase.1-q.io/mcp` |
| `KB_API_KEY` | The platform's own knowledge base key (`kb_…`) | Created in the knowledge base for the platform. The worker sends it as `Authorization: Bearer`, so no browser login is involved |
| `GEMINI_API_KEY` | AI calls | The existing Gemini key, with paid billing on |
| `JWT_SECRET` | Portal login sessions | New: `openssl rand -base64 32` |
| `TOKEN_KEY` | Encrypts the Metricool tokens the platform stores in the database | New: `openssl rand -base64 32` |
| `GCS_BUCKET`, `GOOGLE_APPLICATION_CREDENTIALS` | Media uploads | The bucket name, and the path to its write-only service account file, kept in `/opt/dsm/` |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | The first portal user | New values, used once by the seed command |

To change a value: edit the file, then redeploy the current tag, as repcom does.

### Database: shared with repcom

Decided 2026-12-05. The platform uses repcom's cloudclusters Postgres with the same credentials, and stays inside its own tables.

- **Every table starts with `dsm_`** (`dsm_jobs`, `dsm_job_steps`, `dsm_llm_calls`, `dsm_kb_evals`…), like repcom's `repcom_`. drizzle-kit gets `tablesFilter: ["dsm_*"]`, so a migration can never see or touch repcom's or the scraper's tables.
- **The queue too.** pg-boss keeps its tables in a schema of its own, configured as `dsm_pgboss` instead of its default name.
- **The platform works from both stores.** Postgres holds what the platform does: tenants, users, jobs, runs, costs, proposals, knowledge base scores. The knowledge base holds what a tenant is: its facts. Postgres refers to an entry by its ID and never copies it.
- **What sharing costs.** One database user reaches repcom's tables, the scraper's and ours, so the prefix and `tablesFilter` are the only fence. One heavy query or a full disk hits all three. Repcom's README already notes that laptops and tests write to that same database. Before a paying customer: ask the cloudclusters admin for a separate user or database for the platform, the step repcom also has pending. Only the `PG*` values change.
- **pgvector is not needed now**, because search lives in the knowledge base.

## Open items

### Decisions still open

- [ ] **Base branch for post PRs:** `master` (recommended: merging is the publish button) or `develop` (two merges per post).
- [ ] **Who builds the platform:** the marketing session in its own repo (recommended), or a fresh session.

### Only José can do

- [ ] Log in to the knowledge base in Claude Code: `/mcp` → knowledgebase.
- [ ] Create the platform's knowledge base and its API key, and fill `/opt/dsm/back.env` as in Secrets and configuration: `KB_API_KEY`, and the `PG*` values copied from `/opt/repcom/back.env`.
- [ ] DNS: an A record for `marketing.data-shuffle.com` pointing at the VM.
- [ ] Deploy secrets in a `production` environment, following repcom's README steps 2 and 3 with names starting `marketing-`.
- [ ] Branch protection on the website's `master`, requiring Validate, Lighthouse and Post PR shape.
- [ ] A GCS bucket, and a service account that can only write to it.
- [ ] The Gemini key in the VM's secrets file, with paid billing on.

### Not checked yet

- Metricool's terms for using its MCP inside a product.
- Gemini's current data-use terms, its per-minute limits for this key, and its Spanish writing quality (test 2 in M1).
- n8n's current license text and Embed terms.
- Whether repcom's database user may create a schema, which pg-boss needs for `dsm_pgboss`.
- Whether cloudclusters supports pgvector, only if search ever moves out of the knowledge base.
- What STB's website runs on, which decides connector number two.
- What knowledgebase.1-q.io supports: a tag or namespace on entries to filter by tenant, and a status field. If it has no status field, `proposed` and `confirmed` live in Postgres keyed by entry ID.
