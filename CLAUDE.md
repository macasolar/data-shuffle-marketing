# CLAUDE.md, permanent rules for data-shuffle-marketing

This repo is the content brain for **Data-Shuffle**, a cooperativa of 7+
professionals in Panama doing custom software, data, AI automation and server
infrastructure. It has two parts:

- `marketing/`: the content brain (facts, brand, strategy, the pieces, ads,
  reports), written and read by people and by the platform.
- `platform/`: the marketing platform (API, worker, portal) that runs the
  versioned workflows in `platform/workflows/` with Gemini, and publishes
  through Metricool and pull requests to the website repo.

Talk to José in English unless he switches. Everything a visitor or a follower
reads goes in Spanish of Panama.

## Language split

Same rule as the website repo, by role rather than by file type:

- **English**: code, identifiers, code comments, commit messages, file and
  folder names, scripts, workflows, config, and this file. URLs are English
  too: routes, API paths and query parameter names. A renamed path keeps a
  redirect from the old one while live links use it.
- **Spanish**: anything that becomes copy. `marketing/facts/`, `marketing/brand/`, `marketing/strategy/`,
  `marketing/content/`, `marketing/reports/`, the workflow prompts in
  `platform/workflows/*/v*/prompts/`, and the portal's Spanish texts. The prompts are
  Spanish on purpose: they are the instructions for writing Spanish posts, and
  translating them makes them worse at their job. The website repo settled the
  same question the same way for `claude/`.

## Rules

0. **A development session here modifies only this repo. Hard rule.** It
   binds the interactive agent working on this repo (VS Code, terminal) and
   any agent it spawns: no file in another repo is created, edited, moved or
   deleted, and no git command that changes another repo (add, commit, push,
   switch...) is run on it. Changes another repo needs go to José or to that
   repo's own agent. The hook `.claude/hooks/only-this-repo.sh` enforces it.
   It does **not** bind what this repo ships: the platform may write to other
   repos through the path a workflow step defines (for example a `post/*`
   branch and PR in the website repo).
1. **Never use the em dash** (U+2014), in any language, anywhere: posts, copy,
   comments, commit messages. Use a plain hyphen with spaces, a comma,
   parentheses, or restructure. A hook blocks it on write.
2. **Facts only from `marketing/facts/`.** Every factual claim (a number, a year, a
   client name, a technology we claim to work with, a price, a deadline) must
   exist in `marketing/facts/`, or, for one blog post only, in that post's brief
   (`marketing/content/briefs/<slug>.md`, written by José). If it is not there, ask
   José or leave the claim out.
   Never fill a gap with general knowledge, and never invent a number.
3. **Fact freshness.** Each fact carries `Última confirmación: YYYY-MM-DD`. Do
   not use a price older than 90 days or a legal or regulatory fact older than
   180 days without asking José to reconfirm. A fact marked
   `> ⚠️ POR CONFIRMAR` is not used in anything published.
4. **The website is the other source.** Facts taken from
   `website-data-shuffle` (services, team, testimonials, the published posts)
   are already approved copy: they are published. They go into `marketing/facts/` with
   the file they came from as their source. What is **not** on the site and not
   in `marketing/facts/` does not exist.
5. **No file, no publishing.** Every piece is a file in `marketing/content/YYYY-MM/`
   (shape in `marketing/content/_templates/post.md`) before anything reaches Metricool.
6. **States:** `idea → draft → review → scheduled → published`, or `rejected`.
   `review` means it is sitting in Metricool's review queue waiting for José.
   Only José approves, in Metricool or by editing the file.
7. **The blog post stops at a pull request.** The blog workflow proposes the
   post as a `post/<slug>` branch and PR in the website repo, whose CI
   validates it. It never merges to `master` and never deploys. Publishing the site
   is José's merge, and the social pieces for that post are written only once
   its URL is live.
8. **Log every external action** with date, ID and reason: `metricool_id` and
   `canva_design_id` in the piece's own file, ad actions in `marketing/ads/log.md`.
9. **Every run ends with a short summary for José**: what was done, what needs
   him, what broke.
10. **Decide with data.** Use real Metricool numbers to choose what to do more
    of. Learnings go in `marketing/strategy/pillars.md` under "Aprendizajes".

## Repo map

- `marketing/facts/` the only allowed source for claims. Gaps in `marketing/facts/OPEN-QUESTIONS.md`.
- `marketing/brand/` voice (`voice.md`), visual (`visual.md`), the HTML render templates
  (`templates/`, used by the platform's renderer) and the Canva video templates (`canva-templates.md`).
- `marketing/strategy/` pillars, cadence and phases (`cadence.md`), audiences.
- `marketing/content/YYYY-MM/` the month plan and one file per piece.
- `marketing/content/briefs/` optional briefs for blog posts (shape in
  `marketing/content/_templates/brief.md`).
- `marketing/ads/` Meta Ads rules and log. Not automated yet, see `docs/ROLLOUT.md`.
- `marketing/reports/` monthly reports.
- `platform/back/` API and worker (TypeScript, Fastify, Drizzle, pg-boss). Tests in `platform/back/tests/`.
- `platform/front/` the portal (React, bilingual ES/EN).
- `platform/workflows/<id>/vN/` workflow versions; released ones are in `LOCK.json` and immutable.
- `platform/deploy/` VM deploy (compose, script, README).
- `docs/` plans, status, setup, reviews; `docs/legacy-prompts/` the retired runner's prompts, for reference.

## How the platform works

A person starts a job in the portal: a workflow, its active version and a small
input. The worker runs the version's steps (knowledge base, LLM, checks, render,
approval, Metricool, site PR) and records cost, outputs and the workflow hash.
Spec in `docs/PLATFORM-BUILD.md`, state and to-dos in `docs/PLATFORM-STATUS.md`.
Locally: `npm run dev` in `platform/back` (forces the dev database) and in
`platform/front`.

## Token discipline

- Ask the `metricool-lookup` agent for analytics instead of pulling raw numbers
  into the conversation.
- Review drafts with the `post-checker` agent rather than reading each file.
- Read only the `marketing/facts/` file a piece cites in `fuentes`, not the whole folder,
  except when planning a month.

## Session continuity

- `CURRENT_WORK.md` is gitignored, per machine, shown by the SessionStart hook.
  Check what it claims against `git log` before acting on it.
- It is rewritten only by the `handoff` skill: before any push, and when
  closing a session or switching tasks. Never mark work done unless verified.
- Push order: commit, handoff, push. `.claude/hooks/confirm-git-push.sh`
  refuses a push while `CURRENT_WORK.md` is missing or older than the last
  commit, and asks José to confirm otherwise.

## Other operating rules

- No secrets in the repo. Connectors are authorised per machine with `/mcp`,
  and `.env` holds the rest.
- Nothing is published outside a platform job. During the pilot, schedule at
  least 3 days ahead so José can cancel.
- Small commits with clear English messages.
