# Presence tool: plan to make a profit

Date: 2026-12-12. Author: business review (monetisation). Every number marked (est.) is an assumption to
be replaced with measured data. Nothing here is a market statistic. Items marked (UNSURE) need checking
before anyone relies on them.

## 0. The short version

1. The subscription alone will not make this tool rich. At USD 6 to 15 a month, a Panama SMB audience and
   a one-person-at-a-time sales effort, subscriptions cover costs and a little more. The real profit is
   the funnel: the tool finds businesses with real, visible problems and hands the cooperativa qualified
   leads for fixed-price services (the "Que lo haga Data-Shuffle" button already exists).
2. Treat the tool as a **lead engine that pays for itself**, with agencies and freelancers as the
   subscription revenue that scales without José's time.
3. Do not charge until the prerequisites in PRODUCT-PLANS section 7 are done (email verification, terms,
   bot protection). Charge first by hand (the `manual` provider, bank transfer, Yappy (UNSURE)), before
   any payment integration.
4. The USD 6 plan is the weak point: a merchant of record fee can take 12 to 15% of it (see section 6).
   Test USD 9 and an annual price.

## 1. Who pays (segments, ranked)

| Rank | Segment | Why they pay | Plan | Confidence |
|---|---|---|---|---|
| 1 | Web freelancers, small web and marketing agencies in Panama and Spanish-speaking LatAm | The checklist is their delivery process and onboarding form for each client. One tool replaces a spreadsheet. They pay from business budget, price-insensitive at USD 40. | Agencia (and Pro) | High |
| 2 | Owners of small businesses with a site and an employee or agency who "does the web" (clinics, restaurants, law and accounting firms, retail, tourism) | They want to know what is missing and to check on whoever works for them. The shared team and the developer brief are the value. | Pro | Medium |
| 3 | Solo owners who do it themselves | Need a guide, but the guide is mostly free content. Willing to pay little, churn fast. | Esencial | Low to medium |
| 4 | Developers and power users who want API and MCP | Small, but cheap to serve and vocal. Good for word of mouth, not revenue. | Esencial | Low |
| (not a payer) | Free users | They are the lead pool for services, and the pool that upgrades. | Gratis | n/a |

Segment 1 is the one to build around: one agency account is worth 4 to 7 Esencial accounts, brings its own
clients into the tool, and acts as a channel (section 5).

## 2. Are prices and limits right?

Reasoning, not statistics.

- **Esencial USD 6 (company count 1, owner + 1)**: the price anchors correctly for a solo owner, but after
  merchant-of-record fees (about 5% plus a fixed fee of roughly USD 0.50 per transaction, est., confirm
  with Paddle/Polar) net is about USD 5.2, and support time per payer can wipe it out. Recommendation:
  keep USD 6 as a headline test but A/B USD 9; sell annual at 10 months price (USD 60 or 90) to cut
  fixed fees and churn. If USD 9 does not reduce sign-ups much, keep it.
- **Pro USD 15 (3 companies, 6 people)**: sensible. This is the "business with team" tier. Make it the
  highlighted plan (already is). Value hook: team plus 3 companies plus priority help.
- **Agencia USD 40 (10 companies, unlimited team)**: cheap for what it gives an agency (USD 4 per client
  company). Agencies charge their clients far more for the same checklist work. Test USD 59 to 79 once
  branded reports exist, or keep USD 40 for 10 and add "extra 10 companies +USD 25". Per-company pricing
  scales with agency growth and avoids a jump from 10 clients to nothing.
- **Gap between Pro (3) and Agencia (10)**: a freelancer with 4 to 6 clients has no good fit. Either
  raise Pro to 5 companies or add a "Agencia Lite" at USD 25 for 5. Decide with data: if many accounts hit
  the 3-company wall, fix it.
- **Gratis (1 company, owner only, no AI)**: right idea. Because the AI costs only about USD 0.02 per
  plan, a single AI plan run on Gratis is a better conversion tool than none: let them see the AI plan
  once, then ask for payment to refresh or edit it (see section 3). The "generate a prompt" fallback is
  weaker as a hook; consider limiting rather than removing AI.
- **Limits that must be real before selling**: monthly re-scan and alerts, branded reports. Selling a
  feature that does not exist destroys trust; the landing already lists them. Either build them (re-scan is
  also the best retention feature) or drop them from copy until done.
- **API and MCP in the cheapest paid tier**: fine as a differentiator and costs little, but do not
  invest more here until a paying customer asks.

## 3. Free-to-paid conversion levers

The product's value is "what to do next and keep track". The free tier already gives the full guide. So
conversion must come from things that are *recurring* or *team-shaped*, not from locking the guide.

1. **Monthly re-scan and alerts** (HTTPS expired, SPF/DKIM broken, site slow, Google listing changed). The
   most natural reason to pay, since it is a service that keeps happening. Build it first.
2. **Team invite**: Gratis is owner-only. The moment a user wants to share with their developer or partner,
   offer Esencial or Pro. This is the strongest natural trigger in the tool.
3. **One free AI plan, then paywall refresh** (cost about USD 0.02, est.; trivial against a USD 6 plan).
4. **Developer brief and exports**: free for copy, paid for sending it to the developer with tracking
   and for PDF export with own logo.
5. **Progress milestones** ("you finished Base, 12 of 25 left in Maps"): a gentle upgrade prompt at 30 to
   40% progress, when the user is engaged, not at sign-up.
6. **Email sequence** (needs email verification first): day 0 welcome, day 2 "your first three tasks",
   day 7 "your site check changed", day 14 "invite your developer". Measure each step.
7. **14-day Pro trial without card** (later, once monthly billing works). With the 10-user cap, run it by
   hand as a pilot first.
8. **Social proof**: the three landing testimonials are placeholders. Replace with real quotes from the
   first 5 pilot users; this is likely the single cheapest conversion lift.

## 4. Upsell to done-for-you services, and the lead flow

The cooperativa sells custom software, websites, data and AI automation at fixed price after a free
diagnostic (facts/offers.md). The tool should feed that.

- **Lead signal 1: the "Que lo haga Data-Shuffle" button.** Highest intent. Route each click to a
  WhatsApp message or a task in a lead list with company, task, plan, website and scan results. Reply within
  one business day. Track every click to outcome.
- **Lead signal 2: scan findings José's team can fix.** A site failing HTTPS, speed, email authentication
  or with no site at all is a ready service lead ("we found 6 issues; we fix them for a fixed price").
- **Lead signal 3: the automation section** (email marketing, CRM, reservations, auto-reply, connectors).
  Users who reach those tasks are mature enough to buy AI automation work, which is the cooperativa's
  higher-margin offer.
- **Lead signal 4: heavy usage by a free user** (3+ visits, 40%+ progress, uploaded documents) with no
  developer invited: "need a hand?" prompt.
- **Pricing of services stays out of the tool** (facts rule: no published price list). Use "diagnóstico
  gratis" as the call to action, then a fixed quote.
- **Productised micro-services** (each with a fixed price decided by José, so no number here): "Setup
  pack: Google Business, Apple Maps, email authentication, HTTPS in one week". They sell the tool's own
  top tasks and are easier to buy than a custom project.
- **Math that matters**: if the average first service job is worth even USD 300 to 1,500 (est., José to
  replace with real figures), one closed job per quarter from the tool is worth more than 30 Esencial
  subscribers for the same period. Optimise the funnel to leads first, subscriptions second.
- **Conflict to manage**: the tool must stay useful on its own, or users sense a sales trap. Rule: the
  button never blocks the free path; the guide always shows how to do it yourself.

## 5. Agency, white label and reseller channel

- **Agencia plan as the base**: each client company is a workspace; the agency invites its client as an
  editor. Reports with their logo (to build) turn the tool into the agency's deliverable.
- **White label (phase 2, not now)**: a custom domain and brand for the portal costs real engineering
  (multi-tenant theming, email sender, support). Only build after 3 agencies ask and agree to pay a setup
  fee. Until then "reports with your brand" is the safe step.
- **Referral share for resellers**: 20 to 30% recurring (est., typical for SaaS) for any agency or freelancer
  who brings a paying customer; paid by bank transfer monthly. Tracked by a referral code at sign-up. Cheap,
  needs no new product.
- **Agency as a service channel too**: agencies that find a client needing custom software or AI
  automation can refer to the cooperativa (finder's fee on first project, to be agreed by José). This turns
  competitors for web work into suppliers of bigger work.
- **First 10 agencies**: hand-pick from the cooperativa's own network and past contacts, give 3 months of
  Agencia free in exchange for feedback, a testimonial and 2 client companies each.
- **Risk**: agencies may resell the output as their own service. That is the point; just ensure the terms
  allow it and branded reports carry a small "powered by".

## 6. Partnerships in Panama

I cannot verify programme details offline; each line says how sure I am. José should confirm by calling.

| Partner type | Idea | Confidence |
|---|---|---|
| Chambers of commerce (for example the Cámara de Comercio, Industrias y Agricultura de Panamá, sectoral and regional chambers) | Free workshop "Tu presencia en línea en 60 minutos" and a member code (extra month of Esencial). Chambers want member benefits that cost them nothing. | Idea sound; specific chamber programmes UNSURE |
| AMPYME (the government small business authority) and similar entrepreneur programmes | Training sessions and listing as a digital tool for their entrepreneurs. Public programmes can be slow and bureaucratic. | UNSURE (existence of an exact programme and procurement rules) |
| Banks with SME programmes | A banking SME offer could include the tool as a benefit for business accounts. Long sales cycle, probably after the first 100 users. | UNSURE, long shot |
| Accountants and bookkeeping firms | They see every small business, many need a site and a Google listing. A referral link and Pro-for-free for the firm in exchange for recommending it. Good fit and short cycle. | Medium; best of this list |
| Web hosts and domain sellers | Embedded "check your presence after you buy a domain" or an email to their customers; affiliate fee. Also helps with the dominio/DNS section. | Medium; depends on local hosts' willingness (UNSURE) |
| APEDE (business association of Panama) | A talk or a member benefit. | UNSURE (not verified what APEDE offers here) |
| Co-working spaces, startup incubators, Spanish-language business communities | Workshop plus codes; cheap and fast. | Medium |
| Local tourism and restaurant associations | Sector-specific templates (restaurants and tourism have clear Google Maps needs). | Medium |

Practical order: accountants, agencies, then chambers. Each partner gets a short link with a code, so
sign-ups can be attributed. One workshop per month is enough to start, and it doubles as content for the
marketing side of this repo.

## 7. Costs to watch

- **AI (Gemini)**: about USD 0.02 per plan run (est., from the brief). Danger is not plans, it is drafts,
  re-runs and large document uploads. Keep the per-member cap (1 USD today) and the per-company cap, and
  measure cost per active company per month in `dsm_costs` before setting paid caps (already a to-do).
  Rule of thumb: AI cost under 5% of plan revenue.
- **Hosting**: one shared GCP VM. The marginal cost per user is near zero until the VM saturates; the risk
  is that a scan of a slow or large website, or a burst of sign-ups, starves other workloads on the same
  machine. Put scanning behind a queue with a concurrency limit and a timeout. Plan a move to a dedicated
  VM or small managed instance once the product has more than a few dozen active accounts (est.).
  Backups of Postgres and uploaded files: a must before charging anyone.
- **Support**: the largest hidden cost. Each paying user can generate questions about tasks the tool does
  not do for them. Mitigate with in-task help text, a short FAQ, and one support channel (WhatsApp or email,
  not both). Set a rule: more than 30 minutes of support a month per USD 6 user is a loss; steer them to the
  service button.
- **Payments**: merchant-of-record fees (est. about 5% plus a fixed fee per charge; confirm). Chargebacks
  and tax handling are the MoR's job, which is the reason to pay for it.
- **Email sending**: transactional email (verification, alerts) is cheap but needs a proper sender domain
  with SPF, DKIM and DMARC (the tool should eat its own food here).
- **Legal and accounting**: a Panamanian entity invoicing foreign MoR payouts, plus the privacy law
  (Ley 81 on personal data, UNSURE of current status; the checklist already treats it). Terms and privacy
  need a lawyer's read before charging.
- **Time**: the cooperativa's hours are the real cost. Track hours spent on the tool against revenue, per
  month, from day one.

## 8. Payment collection for a Panama business

1. **Manual first** (now): bank transfer or ACH to the cooperativa's account, Yappy or a local card link
   (UNSURE which local payment links the cooperativa's bank offers). The `manual` provider in the
   platform lets the admin switch a plan after payment. Good for the first 5 to 20 payers, and for
   agencies who prefer invoices.
2. **Merchant of record: Paddle or Polar** (candidates in PRODUCT-PLANS). They sell in their own name,
   collect and remit tax worldwide, and pay out to us. Confirm: payout to a Panamanian bank, payout
   currency, minimum payout, fees and monthly payout schedule, and onboarding requirements for a
   cooperativa as a legal entity. Polar lists Panama; Paddle is unconfirmed for Panama payouts.
3. **Alternatives to check**: a US or other-country entity (Stripe Atlas style) works but adds cost and
   tax complexity, so only if volume justifies it; PayPal works in Panama but has high fees and dispute
   risk; local processors and bank gateways for in-country card payments (UNSURE of names and fees).
4. **Currency**: price in USD (Panama uses it, so no FX pain locally). Foreign buyers pay in USD or their
   local currency via the MoR.
5. **Recommendation**: manual billing from day 1 of charging; integrate Polar or Paddle only when there are
   more than about 10 payers or when a card checkout becomes the stated blocker.

## 9. Metrics to track

Weekly, in one small admin view (data already in `dsm_costs`, users, tasks):

- **Acquisition**: sign-ups per week by source (partner code, social, direct).
- **Activation**: share of sign-ups that finish the first scan and see a plan within 24 hours. Target to
  aim for, est.: 40% or more.
- **Engagement**: tasks completed per active company per week; weekly active companies.
- **Conversion**: free to paid in 30 and 90 days. A reasonable range for a small SMB tool is a low
  single-digit percentage (est.); watch your own trend, not mine.
- **Revenue**: MRR, ARPU, plan mix, annual share, net revenue after fees.
- **Retention**: monthly churn by plan, and logo retention of agencies (the segment that matters).
- **Costs**: AI cost per active company, support minutes per payer, VM utilisation.
- **Services funnel**: "Que lo haga Data-Shuffle" clicks, leads contacted, quotes, closed jobs, revenue
  from tool-sourced jobs. This is the most important line.
- **Partner performance**: sign-ups and payers per partner code.

## 10. What NOT to build

- A native mobile app. The portal in a browser is enough.
- A full white-label portal (custom domains, theming) before 3 agencies pay for it.
- More AI features (new draft types, chatbots) before the cost per company is measured.
- Our own billing, invoicing or card handling. Use a merchant of record or manual transfer.
- Automatic posting to social networks or ads from the tool. That is the marketing platform's job and a
  support burden.
- Deep integrations with 20 tools. The API and MCP are the integration story.
- A marketplace of freelancers. The button to the cooperativa is the marketplace.
- Per-seat complicated pricing, usage meters shown to users, or coupons engines. Keep four plans.
- A bigger task catalogue (it already has about 150 tasks). Quality of the top 20 tasks and the
  re-scan beat quantity.
- Multi-language beyond Spanish and English.

## 11. Phased plan

### Next 30 days (to 2027-01-12): make it chargeable and learn

- Close the prerequisites: email verification, forgot password, terms and privacy reviewed by a lawyer,
  real bot protection. (blocking)
- Ship entitlements with the `manual` provider (PRODUCT-PLANS step 1) and the admin plan switch.
- Replace placeholder testimonials: get 3 real quotes from pilot users (the 10-user cap is fine).
- Add the lead flow: every "Que lo haga Data-Shuffle" click lands in a list with context and gets a reply
  in one business day.
- Measure AI cost per plan, per draft and per active company; set paid caps.
- Choose and verify the payment provider on paper (payout to Panama, fees); do not integrate yet.
- Talk to 10 people: 5 agencies or freelancers, 3 accountants, 2 business owners. Ask what they would pay
  and for what. Use this to settle the Pro/Agencia gap and USD 6 vs USD 9.
- **Milestones**: 10 pilot users active; 3 testimonials; 1 manually billed paying account (even at a
  discount); lead flow tested end to end; the first diagnosis lead from the tool.

### 90 days (to about 2027-03): first revenue and one channel

- Build monthly re-scan and alerts (retention feature), or remove them from the landing.
- Open sign-up beyond 10 users; start the onboarding email sequence and the upgrade prompts in section 3.
- Sign up 5 agencies or freelancers (3 months free Agencia for feedback); sign up 2 accountants as
  referrers; run 1 workshop (chamber or co-working).
- Integrate Polar or Paddle if there are 10 or more payers or card checkout is the blocker; offer annual.
- Productise 2 to 3 fixed-price service packs from the tool's top tasks.
- **Milestones**: 100 sign-ups; 15 to 20 paying accounts (est. target) or 8 to 10 paying plus 3 agencies;
  MRR of USD 200 to 300 (est.); 5 or more service leads; at least 1 service job closed from the tool;
  activation above 40%; first branded report for an agency.

### 12 months (to 2027-12): channel and decision point

- 5 to 10 paying agencies; referral programme live; 3 or more active partner channels (accountants,
  chamber, a host).
- Branded reports and (only if demanded) per-company add-on pricing; revisit white label.
- Move off the shared VM if needed; monitoring and backups proven.
- **Milestones**: 800 to 1,500 sign-ups (est.); 80 to 150 paying accounts (est.); MRR USD 1,000 to 2,000
  (est.); 8 to 12 service jobs sourced from the tool; churn under 5% a month on paid plans.
- **Decision gate at month 6 and 12**: if after 6 months fewer than 20 payers and fewer than 3 service
  jobs, stop investing in features and keep the tool as a lead generator only (free plus a diagnosis
  button), reduce its running cost, and reassess. That is a fine outcome.

## 12. Break-even sketch (all assumptions are estimates)

Assumptions: average revenue per paying account USD 12 (mix of Esencial, Pro and some Agencia, est.); net
of merchant fees about USD 10.5 (est.); AI and email cost per payer about USD 0.30 a month (est.); so
contribution about USD 10 per payer.

| Cost line | Monthly (est.) |
|---|---|
| Share of GCP VM, backups, domain, email | USD 40 to 80 |
| Gemini beyond free users (shared cap) | USD 15 to 30 |
| Tools (monitoring, analytics, email provider) | USD 20 to 40 |
| **Cash costs** | **about USD 75 to 150** |
| Support and sales time (about 10 to 15 hours a month at an internal rate of USD 20 to 25) | USD 200 to 375 |
| **Full costs including time** | **about USD 275 to 525** |

- **Cash break-even**: USD 75 to 150 divided by USD 10 contribution = **8 to 15 paying accounts**.
- **Break-even with time valued**: USD 275 to 525 divided by USD 10 = **28 to 53 paying accounts**.
- **With services**: one tool-sourced job of USD 500 (est.) in a month covers the cash cost on its own. Two
  jobs a quarter would make the tool profitable at 10 payers.
- **Sensitivity**: churn of 8% a month means 35 payers need about 3 new payers a month just to stay level; at
  3% churn they need one. Annual plans and re-scan alerts are therefore worth more than a new feature.
- **Reading**: the subscription line breaks even on cash in roughly the first 6 months if the plan above
  holds; it becomes meaningfully profitable only through agencies and services. If services are zero,
  it is a side business of a few hundred dollars a month, not a company.

## 13. Open decisions for José

1. USD 6 vs USD 9 for Esencial, and the Pro/Agencia gap (5 companies in Pro, or an intermediate plan)?
2. One free AI plan on Gratis, or the "generate a prompt" fallback only?
3. Real prices or ranges for 2 to 3 service packs (kept out of the tool copy).
4. Referral share and finder's fee level.
5. Who answers leads and support, and for how many hours a week?
6. Which bank account and local payment link to use for manual billing.
