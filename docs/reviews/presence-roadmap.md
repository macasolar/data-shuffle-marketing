# Presence tool: combined plan (2026-12-12)

Built from three reviews in this folder: `presence-marketing-review.md` (marketing and local presence
expert), `presence-business-plan.md` (digital business and pricing), `presence-customer-feedback.md`
(simulated customer: a 5-person beauty salon in Panama City). All three are model output from the code and
the copy, not from real users or live data; every price and number in them is an estimate to validate.

## Where the three agree

1. **The tool must bring people back every month.** Today it is a one-time list. Expert: a monthly "Este mes"
   routine with re-scan and alerts. Business: re-scan is the best retention feature. Customer: "I only come
   back if WhatsApp reminds me, and I only stay if I see numbers."
2. **Show results, not tasks.** A presence score on day one (baseline), then the monthly change; 3 numbers
   the owner cares about (views, calls and messages, reviews). "150 tareas" reads as homework.
3. **Done-for-you is the money.** Subscriptions at USD 6 to 15 do not pay much; the profit is the funnel to the
   cooperativa's fixed-price services. The customer asks for it unprompted ("que lo haga Data-Shuffle")
   but needs to see a price.
4. **Trust.** The "Ejemplo" testimonials look fake; replace them with real ones or remove them. Do not sell
   features that are not built (monthly re-scan, alerts, branded reports are on the landing today).
5. **Less, simpler, by business type.** 99 of 177 items are "essential". Starter packs per business type
   (food, health, beauty, tourism, services) of 10 to 35 items, developer items behind "Para tu
   desarrollador", owner language instead of DNS/SPF/Core Web Vitals.
6. **API and MCP do not sell to a small owner.** Keep them, but move them to a developer/agency row in the
   pricing, not a headline of the USD 6 plan.

## Where they differ (José decides)

- **Esencial price:** business suggests testing USD 9 (merchant fees eat about 13% at USD 6); the customer would
  pay USD 6 only with WhatsApp reminders and a monthly report.
- **Who to sell to first:** business says agencies and freelancers (Agencia, Pro); the customer and the expert
  are about the single owner. Suggestion: build for the owner (value), sell through agencies and accountants
  (channel).
- **Pro to Agencia gap** (3 to 10 companies): add a middle plan or raise Pro; Agencia at USD 59 to 79 once branded
  reports exist.

## Positioning idea (José, 2026-12-12)

Sell it also as **the knowledge base of the company's online presence**: every fact (name, address, hours,
descriptions, categories, brand kit, documents, site pages) saved once, reused on every profile, and readable
by the owner's own AI assistant through the MCP connector. This turns "a checklist you finish" into "the
memory of your business you keep using", which is the retention the three reviews ask for. First use on the
landing (hero and "La memoria de tu negocio" feature); next: an export/"ficha maestra" page and MCP tools
that return the business facts.

## Plan

### Next 30 days (make it honest and sticky)
1. Landing: remove or replace the placeholder testimonials; mark unbuilt paid features as "pronto"; fix the
   counts (177 items, 24 sections, not "about 150" and "six groups"); move API/MCP to a developer row. (S)
2. Onboarding question "¿Qué tipo de negocio tienes?" and starter packs (10 to 35 items) per type; developer
   items hidden behind "Para tu desarrollador"; rename technical items in owner language. (S/M)
3. "Que lo haga Data-Shuffle" with fixed prices per task pack (prices from José and `marketing/facts/offers.md`
   only), logged as a lead. (S)
4. Bill the first payers by hand (transfer or a local link); no payment provider yet. (S)
5. Talk to 5 to 8 real owners (salon, restaurant, clinic) to check the prices and the wish list. (José)

### Next 90 days (show results)
6. Baseline snapshot and presence score 0 to 100 with 5 sub-scores at sign-up; free gets the baseline, paid
   gets the monthly tracking. (M)
7. The scan ticks items itself: SPF/DKIM/DMARC, HTTPS, meta tags, robots/sitemap, JSON-LD, analytics,
   wa.me/tel links, name/address/phone consistency; PageSpeed and Google Places rating and review counts. (M)
8. Monthly routine: scheduled re-scan, "Este mes" list of 8 to 10 tasks, alerts (domain or SSL expiry, site
   down, review drop, unanswered reviews), monthly report. Reminders by email first, WhatsApp next. (M)
9. AI copy from the brand data: Google Business description, Instagram bio, WhatsApp greeting and away
   messages, review replies (this fits the "generate prompt" idea for Gratis). (S/M)
10. Review kit: QR and short link to leave a review, tagged wa.me links, with click counts. (M)

### 12 months (scale)
11. Read-only connections: Search Console, GA4, Google Business Performance, Meta Insights; manual entry as
    fallback. (L)
12. Competitor benchmark (3 nearby), shareable audit PDF, branded reports for agencies; then Agencia price
    up. (M)
13. Channel: accountants, agencies, chambers of commerce, with a recurring referral share; white label
    only after 3 agencies ask and pay. (José)
14. Payment provider (Polar or Paddle, confirm Panama payouts) once there are about 10 payers. (M)
15. MCP OAuth so it works in Claude on the web; write tools (mark done, fill fields). (M)

## Numbers to watch
Sign-ups, onboarding completed, share with a baseline score, weekly active owners, free to paid conversion,
done-for-you requests and their close rate, monthly churn, AI cost per active company. Break-even sketch in
`presence-business-plan.md`: about 8 to 15 payers cover cash costs (estimate).

## Not verified
Provider fees, Panama programmes (AMPYME, banks, APEDE), Ley 81 de 2019 details, current Meta, Apple and
Google product names. Check each before it goes into copy or into `marketing/facts/`.
