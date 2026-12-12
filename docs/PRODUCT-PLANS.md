# Presence product: plans, subscriptions, API keys and MCP

Status: plan, 2026-12-12. Nothing here is built yet except what "Today" says. Decisions marked **(José)** are
open. Prices are provisional (`marketing/facts/offers.md`, `platform/front/src/landing/content.ts`).

## 1. The plans

| | Gratis | Esencial | Pro | Agencia |
|---|---|---|---|---|
| Price (USD/month) | 0 | 6 | 15 | 40 |
| Companies the account owns | 1 | 1 | 3 | 10 |
| API and MCP | no | yes | yes | yes |
| People per company (owner included) | 1 (owner only) | 2 (owner + 1) | 6 (owner + 5) | unlimited |
| AI run by us (Gemini) | none: "generate a prompt" instead (to come, José) | yes, within the cap | yes | yes |
| AI cap per account per month | - | to decide after measuring (today 1 USD for everyone) | same | same |
| Monthly re-scan + alerts | no | yes | yes | yes |
| Reports with own brand | no | no | no | yes |
| API requests per day | none | 1,000 | 5,000 | 20,000 |

- **The plan belongs to the account that owns the companies** (the user who created them), not to each
  company. Editors invited into a company need no plan of their own: they use the owner's.
- **Gratis runs no AI on our side.** Instead of the AI plan and drafts, it will offer a "generate a prompt"
  feature: the portal builds a prompt with the business context for the user to paste into their own AI. José
  will specify it. Until then the AI plan stays available to everyone under today's 1 USD cap.
- **AI caps per paid plan: to-do.** Measure real spending first (cost per plan, per draft, per active company
  per month from `dsm_costs`), then set the caps. Meanwhile the single `MEMBER_MONTHLY_LIMIT_USD` (1 USD)
  and the company caps (`monthlyLimitUsd`, 5 USD for new companies) stay.
- Features listed on the landing that do not exist yet (monthly re-scan and alerts, branded reports, AI drafts
  from the paid list) must be built before a paid plan is sold, or removed from the landing.

## 2. Data model (Postgres, Drizzle)

```
dsm_plans            id text pk ('free','esencial','pro','agencia'), name, price_usd, limits jsonb
                     (max_companies, max_editors, ai_monthly_usd, api, mcp, api_daily_requests, rescan,
                     branded_reports). Seeded from code, editable by the platform admin.
dsm_subscriptions    user_id pk -> users, plan_id -> plans, status ('active','trialing','past_due',
                     'canceled'), current_period_end, provider ('manual','paddle','polar',...),
                     provider_customer_id, provider_subscription_id, updated_at.
                     No row = Gratis.
dsm_api_keys         id uuid, user_id -> users, name, prefix (first 8 chars, shown in lists),
                     key_hash (sha256), scopes text[] ('read','write'), company_ids uuid[] null (null = all
                     companies the user can reach), last_used_at, expires_at null, revoked_at null, created_at.
dsm_api_usage        key_id, day date, requests int (pk key_id+day): daily counter for the plan quota.
dsm_billing_events   provider, event_id unique, type, payload jsonb, received_at: webhook log, idempotency.
```

One function decides everything: `entitlements(userId)` returns the plan's limits, using the subscription
when its status is active or trialing, or past_due within a 7-day grace period, else Gratis.

## 3. Where limits are enforced (API)

- `POST /companies`: count companies the user owns (memberships role owner, tenant not paused) against
  `max_companies`. 402 with a Spanish message and the plan that allows more.
- `POST /companies/:id/invites` and invite accept/sign-up: editors in that company against the owner's
  `max_editors`.
- Engine budget gate: the per-member cap comes from the creator's plan (`ai_monthly_usd`).
- `POST /checklist/plan` and AI drafts: refused on Gratis once the prompt generator exists (402, pointing to
  the prompt generator and to Esencial).
- API keys: creating one requires `api`; every API request checks the key's owner still has `api` (a
  downgrade disables keys without deleting them) and the daily quota.
- **Downgrade:** nothing is deleted. Companies above the new limit become read-only (oldest stay editable),
  extra editors keep read access, API keys stop working. Upgrading again restores everything.

## 4. Public API (`/api/v1`)

- Separate from the portal's internal API, versioned, documented with OpenAPI generated from the zod schemas
  (`@fastify/swagger` with the zod type provider's transform), published at `/api/v1/docs`.
- Auth: `Authorization: Bearer dsk_live_<random>`; the key is shown once, stored as sha256 with an 8-char
  prefix for display. Scopes: `read`, `write`. Optional restriction to some companies.
- First endpoints (read): `GET /v1/companies`, `GET /v1/companies/:id` (profile), `GET /v1/companies/:id/plan`
  (latest AI plan), `GET /v1/companies/:id/tasks` (catalogue with status and fields), `GET /v1/usage`.
  Then write: `PATCH /v1/companies/:id/tasks/:taskId` (status, field values), `POST /v1/companies/:id/scan`,
  `POST /v1/companies/:id/plan` (counts against the AI cap), file upload.
- Rate limit per key (per minute) plus the daily plan quota (`dsm_api_usage`); 429 with `Retry-After`.
- Every write records who did it (`updated_by` = the key's user, plus the key id in an audit column).
- The task catalogue lives in the portal today (`platform/front/src/checklist/sections.json`); the API needs
  it server-side. Move the JSON to a shared place both read (for example `platform/catalogue/`) as step one.

## 5. MCP connector

- A remote MCP server in the API process at `/mcp` (Streamable HTTP, `@modelcontextprotocol/sdk`), calling the
  same functions as `/api/v1`, so permissions and quotas are identical.
- Auth v1: the same API key as a Bearer token (works with Claude Code, Cursor and other clients that accept
  headers). v2: OAuth 2.1 with dynamic client registration, which claude.ai custom connectors expect; the
  user signs in with their portal account and consents.
- Tools (read-only by default): `list_companies`, `get_plan` (what is next and why), `list_tasks` (filter by
  group or status), `get_task` (steps, fields, who/time), `get_usage`. Write tools behind the `write` scope:
  `update_task` (status, fields), `run_scan`, `create_plan`, `draft_field` (AI draft, counts against the cap).
- Each tool result is plain, small JSON; descriptions in English, task content in the user's language.

## 6. Payments and subscriptions

- **Provider: to-do, placeholders for now.** Stripe does not appear to support businesses based in Panama
  ([PayRequest guide](https://payrequest.io/guides/accept-international-payments-panama-without-stripe), not
  Stripe's own page; check [stripe.com/global](https://stripe.com/global)). A **merchant of record** fits
  better: it sells in its own name, collects tax worldwide, and pays out to us.
  [Polar](https://polar.sh/docs/merchant-of-record/supported-countries) lists Panama for payouts;
  [Paddle](https://www.paddle.com/help/start/account-verification/which-countries-are-supported-by-paddle)
  supports sellers almost everywhere but its Panama payout must be confirmed. Recommendation: Paddle or
  Polar, decided after confirming payouts to a Panamanian bank and fees.
- The code talks to a small `BillingProvider` interface (create checkout link, customer portal link, parse
  and verify webhook), so the provider can change. A `manual` provider lets the platform admin set any
  user's plan by hand in Administración: that ships first and covers pilots and invoiced customers.
- Flow: Mi cuenta > Plan shows the current plan, usage and limits; "Mejorar" opens the provider's hosted
  checkout; the provider's webhook (`POST /billing/webhook/:provider`, signature verified, stored in
  `dsm_billing_events`, idempotent) updates `dsm_subscriptions`; "Gestionar pago" opens the provider's
  customer portal (cards, invoices, cancel). No card data ever touches our servers.
- Annual plans (2 months free) and a 14-day Pro trial: later, once monthly works.

## 7. Build order

1. **Entitlements without payments**: plans table + seed, subscriptions with the `manual` provider, admin
   sets plans, `entitlements()`, enforcement in section 3, "Plan" card in Mi cuenta. Usable for pilots now.
2. **API keys + `/api/v1` read endpoints + OpenAPI docs**, catalogue moved server-side, keys page in Mi cuenta
   (create, name, scope, revoke, last used).
3. **MCP server** with API-key auth and the read tools; then write tools.
4. **Payments**: provider chosen, checkout, webhook, customer portal, past_due grace, emails.
5. API write endpoints, OAuth for MCP, annual plans and trial, branded reports for Agencia.

Prerequisites from `docs/PLATFORM-STATUS.md` before charging anyone: email verification, forgot password,
terms of use and privacy policy (including API terms), real bot protection.

## 8. Decisions (José, 2026-12-12)

1. **People per company:** Gratis owner only; Esencial owner + 1; Pro owner + 5; Agencia unlimited.
2. **AI caps per plan: to-do.** Measure spending first; keep the 1 USD member cap meanwhile.
3. **Payment provider: to-do.** Placeholders in the code (`BillingProvider` with only `manual` for now).
4. **Gratis: no AI on our side.** A "generate a prompt" feature replaces it; José will specify it. The help
   button ("Que lo haga Data-Shuffle") stays on every plan unless José says otherwise.
5. **Platform admin exempt from all limits.** The admin should not need to run AI the way it works now
   (the presence AI is for customers); no admin AI workflow is planned.

## 9. To-dos from these decisions

- [ ] Measure AI spending per plan run, per draft and per active company per month, then set the paid caps.
- [ ] Choose the payment provider (confirm payouts to a Panamanian bank and fees: Paddle, Polar, others).
- [ ] Spec and build the "generate a prompt" feature for Gratis (José to describe it).
