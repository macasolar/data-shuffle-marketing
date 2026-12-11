# data-shuffle-marketing

Content and social media automation for **Data-Shuffle**, a cooperativa of 7+
professionals in Panama: custom software, APIs and integrations, data and
analytics, AI automation, and Linux and Windows server infrastructure.

The repo has two parts:

- **`marketing/`**: the facts, the brand, the strategy, the pieces, ads and
  reports. People and the platform both read it.
- **`platform/`**: the marketing platform. A portal (`front/`), an API and a
  worker (`back/`) that run versioned workflows (`workflows/`) with Gemini, and
  deploy files (`deploy/`). Status and next steps: [docs/PLATFORM-STATUS.md](docs/PLATFORM-STATUS.md).

| Connector | What for |
|---|---|
| Metricool | Schedules and publishes to LinkedIn, Facebook, Instagram and Google Business Profile; analytics, including Meta and Google Ads |
| Canva | Video pieces (reels). Still images are rendered from HTML, see below |
| Meta Ads | Phase 2. The account exists, nothing is running yet |

The permanent rules are in [CLAUDE.md](CLAUDE.md). The two that matter most:
**every claim comes from `marketing/facts/`**, and **a blog post stops at a pushed
branch** so nothing reaches the live site without José merging it.

## The flow

A job is started in the portal: pick a workflow and give it a small input (for a
blog article, a free-text context and optional links). The worker runs the
workflow's steps and stops at an approval; once approved, social pieces go to
Metricool as drafts and blog posts go to the website repo as a `post/<slug>`
pull request. You merge, which deploys the site.

Social does not need a blog post. A piece can come from a published article, or
straight from `marketing/facts/` and `marketing/strategy/pillars.md` when there is nothing to link
to. That is the normal case for a Google Business Profile post or an offer.

## Run it locally

```
cd platform/back && npm run dev     # API on :3001, against the dev database
cd platform/back && npm run dev:worker   # runs the jobs (Gemini drafts included), same database
cd platform/front && npm run dev    # portal on http://localhost:5173
```

**Whenever**
- Paste anything José says about the business, in text or as a voice note
  transcript, and the `add-fact` skill files it into `marketing/facts/` and closes the
  matching open question.

## Images

Still images are rendered from the HTML templates in `marketing/brand/templates/` with
headless Chrome by the platform's renderer. This is the method the website repo already
uses for its brand pieces, and the reason is in
`website-data-shuffle/brand/README.md`: rendering from the real logo SVG and
the real font files gives the actual brand, where an image model gives
something that resembles it.

Video (reels) goes through Canva, from the templates specified in
`marketing/brand/canva-templates.md`.

## Start here

1. Do [docs/SETUP.md](docs/SETUP.md): connectors and the one-time accounts.
2. Read [marketing/facts/OPEN-QUESTIONS.md](marketing/facts/OPEN-QUESTIONS.md). Most of `marketing/facts/` is
   already filled in from the website, so the list is short. Answer it with the
   `add-fact` skill.
3. The phases are in [docs/ROLLOUT.md](docs/ROLLOUT.md).
4. Production deploy: [platform/deploy/README.md](platform/deploy/README.md).
