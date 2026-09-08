# Idea Committer — Complete Project Handoff

> **Purpose of this document.** Everything needed to work on this codebase without prior context. Written to be pasted into an LLM as a single briefing. Nothing here assumes you have seen the repo before.
>
> **Last updated:** 2026-09-04 · **Live:** https://idea-committer.vercel.app · **Repo:** `shivamsharma-3/idea-committer` · **Branch:** `main`

---

## Table of contents

1. [What the product is](#1-what-the-product-is)
2. [Stack and versions](#2-stack-and-versions)
3. [Running it locally](#3-running-it-locally)
4. [Environment variables](#4-environment-variables)
5. [The constraint that shapes every decision](#5-the-constraint-that-shapes-every-decision)
6. [Architecture overview](#6-architecture-overview)
7. [Product A — the Sprint flow](#7-product-a--the-sprint-flow)
8. [Product B — the Get Users flow](#8-product-b--the-get-users-flow)
9. [Proof verification](#9-proof-verification)
10. [Database schema](#10-database-schema)
11. [Route inventory](#11-route-inventory)
12. [Library modules](#12-library-modules)
13. [Components](#13-components)
14. [Design system](#14-design-system)
15. [Analytics](#15-analytics)
16. [Admin dashboard](#16-admin-dashboard)
17. [Email](#17-email)
18. [Cron jobs](#18-cron-jobs)
19. [Deployment](#19-deployment)
20. [Code conventions](#20-code-conventions)
21. [Known issues and gotchas](#21-known-issues-and-gotchas)
22. [How to make common changes](#22-how-to-make-common-changes)
23. [Glossary](#23-glossary)

---

## 1. What the product is

**Idea Committer is a commitment device for people who keep abandoning projects.**

The core mechanic, in one sentence: *you get a day-by-day plan where every day ends in a deliverable, and tomorrow does not unlock until you prove today.*

### The three things that make it different

1. **Proof is required and mostly machine-checked.** You do not tick a box. You submit a URL, a repo, a video, or text, and the system runs assertions against it — the page resolves, the repo has commits since the sprint started, the video is over 90 seconds, the text is over 300 words. Only what a machine cannot check goes to a model, and what a model cannot check honestly is said to be uncheckable rather than faked.

2. **The plan does not move until you do.** Days are `LOCKED` until the previous one is `COMPLETED`. Missing days has escalating consequences that differ by phase.

3. **Failure is a product feature.** Quitting is allowed, visible, and recorded — there is a public "Wall of Quitters", a lockout period, and an undo window. The product does not pretend everyone succeeds.

### What it deliberately does NOT do

- No engagement metrics. No streaks-for-streaks-sake, no daily actives, no time-on-page. A commitment device that optimised for engagement would be optimising for the exact behaviour it exists to end.
- No auto-generated personalised outreach messages (see [§8](#8-product-b--the-get-users-flow) — this is an anti-spam design stance, not an oversight).
- No fake verification. Where proof cannot be checked, the UI says so.

### The two halves

| | Sprint flow | Get Users flow |
|---|---|---|
| **Assumes** | You know what to build | You built it and nobody knows |
| **Entry** | `/begin` → `/setup` | `/get-users` |
| **Output** | 7–45 day build plan | Diagnosis + 2 channels + 7-day distribution plan |
| **Models** | `Sprint`, `ExecutionPlan`, `ExecutionTask` | `Campaign`, `CampaignTask`, `Prospect`, `Experiment` |
| **Status** | Mature | Built Sep 2026, phases 1 and 2 complete |

They are **deliberately separate**. No shared runtime state, no shared sweeper. What they share is libraries (`verify.ts`, `openai.ts`, `moderation.ts`) and design language.

---

## 2. Stack and versions

| Layer | Choice | Version |
|---|---|---|
| Framework | Next.js App Router | `^15.1.3` (running 15.5.24) |
| React | React | `^19.0.0` |
| Language | TypeScript | `^5.7.2`, strict |
| ORM | Prisma | `^6.1.0` (running 6.19.3) |
| Database | Neon Postgres (serverless) | — |
| Styling | Tailwind CSS | `^3.4.17` |
| UI primitives | Radix (`select`, `checkbox`, `label`, `radio-group`, `slot`) | — |
| Icons | `lucide-react` | `^0.469.0` |
| Animation | `framer-motion` | `^11.15.0` |
| Validation | `zod` | `^3.24.1` |
| LLM client | `openai` SDK pointed at **Groq** | `^4.77.0` |
| Email | Resend | `^4.0.1` |
| PDF | `pdf-lib` | `^1.17.1` |
| Hosting | Vercel (Hobby tier) | — |
| Cron | GitHub Actions | — |

### npm scripts

```bash
npm run dev         # next dev
npm run build       # prisma generate && next build
npm run start       # next start
npm run lint        # next lint (deprecated in Next 16; use npx eslint)
npm run typecheck   # tsc --noEmit
npm run db:generate # prisma generate
npm run db:push     # prisma db push
npm run db:migrate  # prisma migrate dev
npm run db:seed     # tsx prisma/seed.ts
npm run db:studio   # prisma studio
```

---

## 3. Running it locally

```bash
npm install
npx prisma generate
npm run dev
```

### Critical local gotchas

**`.env` vs `.env.local`.** Both are gitignored and untracked.
- `.env` points `DATABASE_URL` at `localhost:5433` (a local Postgres that may not be running).
- `.env.local` overrides it to the **Neon production database**. Next.js loads `.env.local` with higher precedence, so **the dev server talks to production data**.
- **The Prisma CLI does NOT read `.env.local`** — it only reads `.env`. So `npx prisma db push` will hit localhost unless you pass the URL explicitly:

```bash
DATABASE_URL="<neon-url>" DIRECT_URL="<neon-url>" npx prisma db push
```

**Windows file lock.** `npm run build` runs `prisma generate`, which cannot rewrite `query_engine-windows.dll.node` while the dev server holds it. You get `EPERM: operation not permitted, rename ...`. **Stop the dev server before building.**

**A corrupted Prisma client looks like a webpack bug.** If `prisma generate` half-completes against a locked DLL, the browser throws `__webpack_modules__[moduleId] is not a function` and pages hang on "Loading". Fix: stop the dev server, `rm -rf node_modules/.prisma .next`, rebuild.

**Stale browser tabs.** A tab attached to a killed dev server keeps throwing hydration/module errors forever. Always retest in a **fresh tab** before believing an error is real.

---

## 4. Environment variables

Full list from `.env.example`, with what each does. Read through `src/lib/env.ts`, which exposes them as typed getters and throws on missing required values in production.

### Core

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | ✅ | Postgres connection (pooled) |
| `DIRECT_URL` | ✅ | Direct connection, used by `schema.prisma`. **⚠️ Missing from `.env.example`** — a real gap; add it when you next touch that file |
| `APP_URL` | ✅ | Absolute base URL. Used in emails, OG tags, magic links |
| `APP_SECRET` | ✅ | HMAC key for signed session cookies and tokens |

### Email (Resend)

| Variable | Purpose |
|---|---|
| `RESEND_API_KEY` | Resend API key |
| `EMAIL_FROM` | Sender address |
| `EMAIL_REPLY_TO_DOMAIN` | Domain for per-sprint reply addresses (inbound parsing) |
| `RESEND_WEBHOOK_SECRET` | Verifies inbound webhook signatures |

### LLM (Groq via OpenAI-compatible endpoint)

| Variable | Purpose |
|---|---|
| `OPENAI_API_KEY` | Groq API key |
| `OPENAI_BASE_URL` | `https://api.groq.com/openai/v1` |
| `OPENAI_SCORING_MODEL` | Idea scoring. Code default `gpt-4o-mini` |
| `OPENAI_COACH_MODEL` | Coaching / proof review. Code default `gpt-4o-mini` |
| `OPENAI_SUMMARY_MODEL` | Planning, research, acquisition. Code default `gpt-4o`; **production overrides this to `openai/gpt-oss-120b` on Groq** |

> The `gpt-4o*` defaults in `src/lib/env.ts` are OpenAI names and are only reached if the env vars are unset. Production sets all three explicitly to Groq models. If you see `gpt-4o` being called, the env is misconfigured.
| `OPENAI_MODERATION_KEY` | **OpenAI** key (not Groq) — `/moderations` has no Groq equivalent and is free on OpenAI |

### Guard (secondary safety model)

| Variable | Purpose |
|---|---|
| `GUARD_API_KEY` / `GUARD_BASE_URL` / `GUARD_MODEL` | Secondary safety classifier |
| `GUARD_ENABLED` | Toggle |

### Ops

| Variable | Purpose |
|---|---|
| `CRON_SECRET` | Bearer token required by `/api/cron/*` |
| `ADMIN_TOKEN` | Shared secret exchanged for a 12-hour admin cookie |
| `SAFETY_ALERT_EMAILS` | Comma-separated recipients for safety incidents |
| `NEXT_PUBLIC_L3_ENABLED` | Feature flag for the deposit/witness tier |
| `NEXT_PUBLIC_GA_MEASUREMENT_ID` | Google Analytics |
| `GOOGLE_SITE_VERIFICATION` | Search Console |
| `NEXT_PUBLIC_SENTRY_DSN` | Error reporting |

---

## 5. The constraint that shapes every decision

**Groq free tier: 8,000 tokens per minute, 200,000 tokens per day — shared across the entire product.**

This is the single most important fact about the codebase. It explains design choices that would otherwise look strange.

### What this forces

| Job | Approach | Cost |
|---|---|---|
| Idea scoring | Model | ~2k |
| Sprint plan | Model, **two-stage batched** | ~12–25k |
| Proof review | Model, **only when machine checks are inconclusive** | ~1k |
| Daily research | Model, batched, paced | ~20k |
| Campaign diagnosis | Model, one call | ~2k |
| Positioning (7 formats) | Model, one call | ~2k |
| Campaign week plan | Model, one call | ~3k |
| **Channel scoring** | **Deterministic arithmetic** | **0** |
| **Search queries** | **Templated strings** | **0** |
| **Channel playbooks** | **Static hand-written content** | **0** |
| **Funnel diagnosis** | **Arithmetic, runs in browser** | **0** |
| **Experiment suggestions** | **Keyed on bottleneck, templated** | **0** |

### Rules that follow from it

- **`pacePlanBatch()`** (`src/lib/plan.ts`) sleeps between batches to stay under 8k/min. Any new multi-call flow must use it or be split across requests.
- **The sprint planner is two-stage** (`planOutline` → `expandRange`) because a 30-day plan does not fit in one 300-second Vercel invocation.
- **The campaign planner is ONE stage** because 7 days is ~2,500 tokens and does fit. Do not copy the batching machinery there.
- **Never fire three model calls in parallel.** Diagnosis + positioning run together (~4k, fine). The campaign plan is a separate route specifically to avoid a third.
- **Deterministic beats generated when the answer is stable.** A hand-written Reddit playbook beats a model improvising subreddit rules, every time — and costs nothing.

---

## 6. Architecture overview

```
src/
├── app/
│   ├── (pages)/           25 page routes
│   ├── api/               39 API routes
│   ├── globals.css        Design tokens, utility classes
│   └── layout.tsx         Root layout: header, footer, fonts, theme script
├── components/
│   ├── ui/                Primitives (button, input, select, badge, …)
│   ├── admin/             Admin dashboard views
│   ├── get-users/         Acquisition flow UI
│   ├── home/ marketing/   Landing page
│   └── brand/             Seal/logo
└── lib/
    ├── acquire/           Get Users domain logic (7 files)
    ├── email/             Resend client, templates, webhook verification
    └── *.ts               40 domain modules
```

### Request patterns

- **Pages** are React Server Components by default. Data is fetched directly with Prisma in the page body. `export const dynamic = 'force-dynamic'` on anything user-specific.
- **API routes** are wrapped in `handler()` from `src/lib/api.ts`, which catches `UnauthorizedError` → 401 and reports everything else.
- **Responses** use `ok(data)` (returns the object **unwrapped** — there is no `{ data: … }` envelope) and `fail(status, error, message, fields?)`.
- **Auth** is `requireUser()` (throws) in API routes, `getCurrentUser()` (returns null) in pages.

### Auth model

- **Magic links only.** No passwords.
- `createMagicLink(email, redirect?)` creates a `MagicLinkToken` storing **SHA-256 of the token**, never the raw value. The raw token goes in the email only.
- `consumeMagicLink(token)` validates: exists → not used → not expired (60 min) → user not banned.
- Session is a **signed cookie** `ic_session` (HMAC via `APP_SECRET`), TTL 60 days. There is **no `Session` table** — do not look for one.

---

## 7. Product A — the Sprint flow

### Journey

```
/           landing
/begin      onboarding (4 questions)
/ideas      browse AI-researched idea library (optional)
/score      score an idea before committing (optional)
/setup      wizard: idea → commitment → intensity → schedule → launch
/sprint/plan       review the generated plan
/dashboard         today's task
/sprint/day/[day]  one day, submit proof
/sprint/pace       adjust
/sprint/summary/[id]  after completion
/wall       the Wall of Quitters
```

### Onboarding (4 questions)

Defined in `src/lib/onboarding.ts` + `src/lib/phases.ts`.

**Q1 — Seriousness** (`SERIOUSNESS` in `phases.ts`). A self-report that sets defaults; **never used to judge or gate**.

| Value | Default days | Default intensity | Quitting causes ban? |
|---|---|---|---|
| `EXPLORING` | 7 | `PRIVATE` | ❌ no |
| `WANT_IT` | 14 | `PRIVATE` | ✅ yes |
| `COMMITTED` | 30 | `ACCOUNTABLE` | ✅ yes |

**Q2 — Daily time budget** (`TIME_BUDGETS`): 22 / 45 / 90 / 150 minutes. The planner is **held to this** — a day it cannot fit inside the budget is a bad day.

**Q3 — Duration** (`DURATION_CHOICES`): 7, 14 or 30 days. This is the deadline **they** chose, before any plan existed. The planner fits work to it rather than picking its own number.

**Q4 — Intensity** (`IntensityLevel`): `PRIVATE` / `ACCOUNTABLE` / `PUBLIC`.

### Constants (`src/lib/phases.ts`)

```ts
MIN_SPRINT_DAYS = 7      MAX_SPRINT_DAYS = 45
MIN_TASKS       = 5      MAX_TASKS       = 50
MAX_SKIPS       = 3      MAX_PAUSES      = 1
MAX_PAUSE_DAYS  = 14     MAX_RESUBMISSIONS = 2
BAN_DAYS        = 15     EXTENSION_DAYS  = 7
REVIEW_WINDOW_HOURS = 48 SUSPICION_WINDOW_HOURS = 1
```

### Phases

Every sprint moves through four phases, sized as fractions of total tasks. `phaseCounts()` guarantees **at least one task per phase**, so even a 7-day sprint has a Honeymoon.

| Phase | Purpose |
|---|---|
| `HONEYMOON` | Small, finishable days while the habit forms. Momentum is the only thing being built. |
| `BUILDING` | Real work. Multi-step days that leave something behind. |
| `GRIND` | Longest and hardest. Proof checked most strictly. Where nearly everyone who quits, quits. |
| `FINISH_LINE` | **No building.** Every day puts it in front of people who could pay. |

### Plan generation (two-stage)

1. `planOutline(input)` → `{ totalDays, rationale, titles[] }`. One call. Overshoot is **truncated** to the chosen deadline (models routinely return 32 titles for "exactly 30"). Undershoot is accepted — inventing missing days produces exactly the filler the two-stage design exists to avoid.
2. `expandRange(input, outline, startIndex, count, sprintStart)` → writes one batch of full tasks. Called repeatedly across invocations, with `pacePlanBatch()` between. A failed batch **degrades those days to stubs**, never the whole plan.

### Task lifecycle

`LOCKED` → `UNLOCKED` → `IN_PROGRESS` → `COMPLETED` | `MISSED` | `DISPUTED` | `OVERRIDDEN`

Each `ExecutionTask` carries:
- `whyThisTask` — why this day exists, what it unblocks, what breaks if dropped. *Someone following a plan they cannot interrogate is following orders.*
- `dependsOn: Int[]` — real ordering. Deferring drags dependents; a day with unmet dependencies cannot be pulled forward.
- `deferCount` — deferring is allowed, hiding is not.
- `proofKind` — which verification family applies.
- `checks: Json` — machine-runnable assertions.

### Adaptation features

| Feature | Route | Library |
|---|---|---|
| Defer a task | `/api/l2/task/[id]/defer` | `src/lib/defer.ts` |
| Question a task | `/api/l2/task/[id]/question` | — |
| Mark stuck | `/api/l2/task/[id]/stuck` | — |
| Skip | `/api/l2/task/[id]/skip` | — |
| Dispute a verdict | `/api/l2/task/[id]/dispute` | `src/lib/adjudicate.ts` |
| Stall diagnosis + rebuild | `/api/l2/sprint/stall` | `src/lib/stall.ts` |
| Pause / resume | `/api/l2/sprint/pause`, `/resume` | `src/lib/pause.ts` |
| Quit (with undo) | `/api/l2/sprint/quit`, `/quit/undo/[token]` | — |
| Accountability partner | — | `src/lib/partner.ts` |
| Dormancy nudges | — | `src/lib/dormancy.ts` |

---

## 8. Product B — the Get Users flow

Built September 2026. **Both phases complete.** Kept entirely separate from the sprint flow.

### Why it exists

Two Reddit commenters independently said shipping is no longer the hard part — distribution is. The sprint's `FINISH_LINE` phase is acquisition-only, but that is four days bolted onto a build plan and assumes you already know who to talk to. This is the standalone system for when you do not.

### Journey

```
/get-users              entry: two CTAs
/get-users?start=1      7-question intake  →  readout
/get-users/plan         the 7-day distribution plan
/get-users/dashboard    THE HUB: bottleneck → experiment → playbook
/get-users/people       prospects as named rows
/get-users/funnel       manual number entry
```

### The 7 intake questions (`src/components/get-users/intake.tsx`)

The order **is** the argument. A marketing tool asks "which channels?" first, which assumes the answer to every question that matters. Nothing here mentions a channel until the system knows what was built, who for, and what those people do instead.

1. **What did you build?** (min 10 chars)
2. **Who is it for?** (min 3) — "Be narrower than feels comfortable. *Freelancers* is a category, not a group."
3. **What problem does it solve?** (min 10) — in the words the person with the problem would use
4. **What are people doing instead?** (min 3) — **the most useful answer.** Names the real competitor, which is almost never another product
5. **How much does it cost?** — `CampaignPricing`: `FREE` / `ONE_TIME` / `SUBSCRIPTION` / `CUSTOM`
6. **Where are you right now?** — `CampaignStage`: `NOT_LAUNCHED` / `NO_USERS` / `SOME_USERS` / `PAYING` / `GROWING`, plus a user count
7. **Who are your first ten ideal users?** (min 3) — "If you cannot name ten, that is the finding."

### Channel scoring — `src/lib/acquire/channels.ts` (zero model cost)

Nine channels: `reddit`, `linkedin`, `communities`, `cold_email`, `product_hunt`, `x`, `seo`, `youtube`, `partners`.

Scored on five weighted axes:

```ts
{ fit: 0.30, reach: 0.25, speed: 0.25, effort: 0.12, cost: 0.08 }
```

- `fit` — how well the channel's population matches the stated audience
- `reach` — can you reach them **without already having an audience**
- `speed` — how fast a first real conversation is plausible
- `effort` / `cost` — scored so higher is always better, like the rest

`recommend(scores)` returns `{ primary: scores[0], backup: scores[1] }`. **Two channels, not ten** — a list of ten is how you do a bad job of nine.

> ⚠️ **Signature gotcha:** `recommend()` takes `ChannelScore[]`, **not** the intake. Call `recommend(scoreChannels(input))`.

**`searchQueries(input)`** builds six pasteable search strings from the problem and alternative. `clip()` truncates to a word budget then **walks back off hanging function words** — an earlier version produced `"complaints pile up in slack and" support leads at`, which matches nothing. Leading articles are kept deliberately (`"still using a shared spreadsheet"` needs its "a").

### Diagnosis — `src/lib/acquire/diagnose.ts` (~2k tokens)

Names **one** bottleneck. Explicitly allowed to say *"you do not have a traffic problem"* or *"stop trying to reach freelancers and pick one kind of freelancer"*.

Schema constraints:
```ts
diagnosis:   z.string().min(80).max(700)
biggestRisk: z.string().min(30).max(400)
firstGoal:   z.string().min(15).max(140)   // rendered as an h1 — AT MOST 12 WORDS
```

Falls back to `rulesDiagnosis()` keyed on `stage` + `userCount` when the model is unavailable. The UI says so when it does.

### Positioning — `writePositioning()` (~2k tokens)

Returns **seven formats**: `oneLiner`, `explanation`, `headline`, `dm`, `email`, `redditReply`, `linkedinPost`.

**The anti-spam gate — this is a design constraint, not a disclaimer.** The `dm` and `email` contain the literal string `[what they said]`, which the model is instructed **not** to fill. The UI states plainly:

> Do not send these yet. The messages contain `[what they said]` on purpose — that part is yours to write, from the actual post or profile in front of you.

Rationale: personal detail the sender wrote is what makes outreach land; personal detail a model invented is what makes cold outreach hated. A system that auto-writes twenty personalised DMs to people scraped off a forum is a spam tool however it is framed, and would get its users banned from the exact communities they need.

### The week plan — `src/lib/acquire/plan.ts` (~3k tokens, ONE call)

Seven days, `CAMPAIGN_DAYS = 7`. Not two-stage — a week fits in one call.

**Two rules do most of the work, and both were written after reading what the model actually returned:**

1. **Every deliverable is a NUMBER + a THING.** "20 profile URLs", not "reach out to potential users". The prompt bans `engage`, `explore`, `research`, `network`, `build awareness`.

2. **The deliverable must be theirs alone.** Early drafts asked for *"5 screenshots of reply threads"* — which fails whenever a stranger was busy. A gate that punishes you for someone else's inbox teaches you the gate is arbitrary. Days 6–7 now **record what came back, whatever came back**; silence is a result.

**Proof vocabulary is deliberately narrower than `verify.ts` offers** — only `min_urls`, `urls_on_host`, `url_resolves`, `min_words`. `text_present` was **removed entirely** because the model must invent its value and did: it asked a landing page to contain `"Key insights"`.

**`SCREENSHOT` days keep no checks even if the model writes some.** A screenshot of a sent DM proves nothing a machine can read.

Proof kind mapping: `URL → ProofKind.URL`, `TEXT → ProofKind.DOCUMENT`, `SCREENSHOT → ProofKind.HUMAN`.

Parsing is **per task** via `parseEach()`, never all-or-nothing. Missing days fall back to `fallbackDays()` — a real hand-written week, not filler. Day 1 is `UNLOCKED`, days 2–7 `LOCKED`.

`POST /api/acquire/plan` is **idempotent**: a campaign that already has tasks returns them rather than regenerating.

### The funnel — `src/lib/acquire/funnel.ts` (zero model, runs in the browser)

Seven counts → a named bottleneck. `MIN_SAMPLE = 8`.

**The product check runs BEFORE the acquisition checks**, so it can say the thing no marketing tool will:

> **Your acquisition is working. Your product is not keeping people.**
> *More outreach now just pours more people through the same gap.*

Below 8 contacts it refuses to diagnose at all: *"every ratio here is one or two individuals having a busy week."*

### Prospects — `src/lib/acquire/prospects.ts`

Named rows instead of typed numbers. Two subtleties:

1. **Counts are cumulative.** One `PAYING` row increments all seven stages. Counting each row only at its current stage would make every successful customer vanish off the top of the funnel.
2. **`DEAD` prospects still count for what they reached.** That is why `contactedAt` / `repliedAt` are stored — drop them and the funnel *improves* every time somebody says no.

`resolveFunnel(typed, rows)` picks whichever describes more people. **Typed counts are not deprecated** — somebody who emailed 200 people will not enter 200 rows to learn their reply rate, and a tool that demands it is one nobody opens twice.

Stage ladder: `FOUND → CONTACTED → REPLIED → CONVERSATION → TRIAL → ACTIVE → PAYING`, plus `DEAD`.

The `PATCH` route **backfills timestamps on a stage jump** — moving straight from `FOUND` to `PAYING` sets both `contactedAt` and `repliedAt`.

### Experiments — `src/lib/acquire/experiments.ts`

**One at a time**, enforced with a 409. Two simultaneous changes to one funnel cannot be told apart afterwards.

- `suggestExperiment(bottleneck, funnel, channel)` targets the step **above** the bottleneck — the one you can act on. If nobody replies, change the message, not the reply count.
- When the bottleneck is `active` (retention), it says: *"This is not an acquisition experiment, because you do not have an acquisition problem."*
- **The target is set before the week runs.** The only version of a target that can turn out to be wrong; one filled in afterwards always matches.
- **The verdict is computed, not chosen** (`readExperiment`). Letting somebody pick their own verdict turns the exercise into a diary.
- `nextChange` is **required** to close. A result nobody acts on was not worth the week.

Three verdicts, and **`INCONCLUSIVE` matters most**:

| Condition | Verdict |
|---|---|
| `sample < 8` | `INCONCLUSIVE` — "Too small to read." Explicitly refuses to record it as a failure. |
| `actual >= target` | `WORKED` — next test is the same one at twice the volume |
| `actual >= target * 0.6` | `FAILED` — "Under target, but not by much. Change one thing, not everything." |
| below that | `FAILED` — "the assumption was wrong, rather than the execution" |

Calling an underpowered test a failure is how a channel that would have worked gets abandoned on four data points.

### Playbooks — `src/lib/acquire/playbooks.ts` (static, zero cost)

Hand-written content for **all nine channels**. Each has:

```ts
{ premise, banRule, firstMoves[3], goodWeek, commonFailure, wrongWhen }
```

**Why static and not generated:** a model asked about Reddit's self-promotion norms improvises them confidently and wrongly, and the cost of being wrong is a permanent ban from the one community your buyers are in. `banRule` gets its own visual treatment because it is the only item with a consequence you cannot undo.

Being static also makes it affordable to give everyone all nine rather than the two they scored into — the person whose primary channel stalls needs the next one without starting over.

---

## 9. Proof verification

`src/lib/verify.ts` — the heart of the product.

### Three outcomes, not two

```ts
type CheckOutcome = 'pass' | 'fail' | 'inconclusive';
```

`inconclusive` **fails open to model review**. A private Google Doc that will not load is not evidence of cheating.

### The check vocabulary

| Check | Meaning |
|---|---|
| `url_resolves` | URL answers with a success status |
| `text_present` | Visible text contains this, case-insensitively |
| `html_contains` | Raw HTML matches this substring (markup, not prose) |
| `form_present` | A form or email input exists |
| `link_present` | A link whose href contains this fragment exists |
| `image_present` | An `<img>` exists, optionally with this in `src` |
| `github_repo` | A public repo exists at `owner/repo` |
| `github_pushed_since` | That repo was pushed to since the sprint started |
| `github_file` | A file exists at this path on the default branch |
| `github_commits_since` | At least `count` commits on/after an ISO date |
| `video_public` | A video URL resolves to a real, publicly viewable video |
| `video_min_seconds` | That video runs at least this long |
| `published_since` | Page/video declares a publication date on or after this |
| `section_present` | A heading with this text exists |
| `min_words` | Written proof of at least this many words — **needs no network** |
| `min_urls` | At least this many **distinct** URLs in the submission |
| `urls_on_host` | At least this many of those on the named host |

`OFFLINE_CHECKS = { min_words, min_urls, urls_on_host }` — these never touch the network.

### SSRF defence

Every submitted URL is resolved through DNS first. Private ranges, loopback, and cloud metadata endpoints are blocked. Redirects are followed **manually**, re-checking each hop. This is non-negotiable — users submit arbitrary URLs.

### Proof families (`ProofKind`)

`REPO` · `URL` · `VIDEO` · `DOCUMENT` · `HUMAN`

Families decide **which question is asked**, not how strictly it is marked. A repo day is not held to a higher standard than a video day.

### The honest limit, stated in the UI

A public comment or post is verifiable. A prospect list is verifiable. **A DM or cold email is not**, and the page says so rather than pretending — falling back to a screenshot and model review.

---

## 10. Database schema

`prisma/schema.prisma`, ~1,400 lines. Grouped by area.

### Core

| Model | Purpose |
|---|---|
| `User` | Account. Email, ban status, timezone, preferences |
| `MagicLinkToken` | SHA-256 hashed one-time login tokens |
| `IdeaLibrary` | AI-researched ideas, refreshed daily by cron |
| `UserIdeaPreference` | What a user has hidden/saved |
| `QuitReason` | Structured quit taxonomy |

### Sprint

| Model | Purpose |
|---|---|
| `Sprint` | The commitment. ~60 fields — see below |
| `ExecutionPlan` | The generated plan wrapper |
| `ExecutionTask` | One day. Proof columns, checks, deps, `whyThisTask` |
| `ProofSubmission` | History of submissions per task |
| `SkipRequest`, `StuckDay` | Adaptation records |
| `QuitUndo` | Token + window for undoing a quit |
| `AccountabilityPartner` | Someone who can watch |
| `Badge` | Earned markers |

**`Sprint` key fields:** `tier`, `status`, `intensityLevel`, `scheduleType`, `timezone`, `checkinMinute` (minutes after local midnight, 540 = 09:00), `customDays: Int[]`, `setupStep`, `seriousness`, `dailyMinutes`, `targetDays`, `restructuredAt`, `restructureCount`, `stallReason`, `stallNote`, `totalDuration`, `currentDay`, `currentPhase`, `startDate`, `endDate`, `completedAt`, `extended`, `extensionDays`, `quitReason`, `quitDay`, `quitAt`, `quitCount`, `consecutiveMisses`, `totalMisses`, `skipsUsed`, `stuckDayCount`, `approachOverrides`, `reviewOpenedAt`, `failedAt`, `publicSlug`, `cohortId`, `deadlineExtensionMinutes`, plus L3-only deposit/witness/appeal fields.

### Failure & social

| Model | Purpose |
|---|---|
| `WallOfQuitters` | Public record of quits |
| `WallOffer` | Offer to return, sent to quitters |
| `UserBan` | Lockout after quitting (15 days) |
| `Cohort`, `CohortMember`, `CohortReaction` | Group runs |

### L3 (deposit tier, flag-gated)

`AntiCharity`, `Witness`, `WitnessJudgment`, `WitnessHistory`

### Safety & ops

`ModerationFlag`, `SafetyIncident`, `Report`, `RateLimit`, `EmailEvent`, `AnalyticsEvent`, `DowntimeWindow`, `PageVisit`, `SmokeTestResponse`, `ToolSuggestion`

### Get Users (added Sep 2026)

| Model | Key fields |
|---|---|
| `Campaign` | 7 intake answers · `diagnosis`, `biggestRisk`, `firstGoal` · `positioning: Json` · `primaryChannel`, `backupChannel`, `channelScores: Json` · 7 funnel counts · `status` |
| `CampaignTask` | `dayNumber`, `week`, `title`, `description`, `deliverable`, `whyThisTask`, `channel`, `proofKind`, `checks: Json`, `estimatedHours`, `status`, proof columns, `dueAt` |
| `Prospect` | `name`, `url`, `channel`, `note`, `stage`, `contactedAt`, `repliedAt` |
| `Experiment` | `channel`, `hypothesis`, `metric`, `target`, `actual`, `verdict`, `nextChange`, `startedAt`, `endsAt`, `closedAt` |

**Enums:** `CampaignPricing`, `CampaignStage`, `CampaignStatus` (`DRAFT`/`ACTIVE`/`DONE`/`ABANDONED`), `ProspectStage`, `ExperimentVerdict` (`RUNNING`/`WORKED`/`FAILED`/`INCONCLUSIVE`)

### Full enum list

`SprintTier` `SprintStatus` `IntensityLevel` `Seriousness` `ProofKind` `StallReason` `PartnerStatus` `ScheduleType` `Phase` `Pace` `Budget` `Difficulty` `IdeaCategory` `TimeToFirstDollar` `UpfrontCost` `TaskStatus` `ProofType` `ProofStatus` `ProofVerdict` `ToolChoice` `ApproachDecision` `SkipDecision` `BanStatus` `BanReason` `BadgeType` `Reaction` `ToolPricing` `SuggestedBy` `AntiCharityCategory` `DepositStatus` `JudgmentValue` `AppealStatus` `SmokeTestAnswer` `ModerationState` `CampaignPricing` `CampaignStage` `CampaignStatus` `ProspectStage` `ExperimentVerdict`

---

## 11. Route inventory

### Pages (25)

```
/                      landing
/begin                 onboarding
/setup                 sprint wizard
/dashboard             today's task
/sprint/plan           review plan
/sprint/day/[day]      one day + proof
/sprint/pace           adjust pace
/sprint/summary/[id]   completion
/ideas                 idea library
/score  /score/[id]    idea scoring
/wall                  Wall of Quitters
/watch/[token]         partner view
/register              magic link request
/link-expired          expired token
/unsubscribe           email opt-out
/admin                 admin dashboard
/get-users             acquisition entry
/get-users/plan        7-day distribution plan
/get-users/dashboard   weekly read (hub)
/get-users/people      prospects
/get-users/funnel      manual funnel
/privacy  /terms       legal
/start                 redirect
```

### API (39)

**Get Users:** `/api/acquire` · `/api/acquire/plan` · `/api/acquire/prospects` (POST/PATCH/DELETE) · `/api/acquire/experiments` (POST/PATCH)

**Sprint:** `/api/l2/register` · `/api/l2/verify/[token]` · `/api/l2/sprint/{draft,setup,pause,resume,quit,stall}` · `/api/l2/sprint/quit/undo/[token]` · `/api/l2/plan` · `/api/l2/plan/expand` · `/api/l2/commitment/rewrite` · `/api/l2/task/[id]/{proof,defer,skip,stuck,dispute,question}`

**Ideas & scoring:** `/api/ideas` · `/api/ideas/ai-generate` · `/api/l1/score`

**Admin:** `/api/admin/{session,metrics,users,flagged,anti-charity}`

**Cron:** `/api/cron/{checkins,lifecycle,research}`

**Other:** `/api/stats` · `/api/report` · `/api/track/view` · `/api/unsubscribe` · `/api/wall/offer` · `/api/account/{delete,export}`

---

## 12. Library modules

### `src/lib/acquire/` — Get Users

| File | Exports | Model cost |
|---|---|---|
| `channels.ts` | `scoreChannels`, `recommend`, `searchQueries`, `ChannelId`, `ChannelScore`, `Intake` | 0 |
| `diagnose.ts` | `diagnose`, `writePositioning`, `Positioning` | ~4k |
| `plan.ts` | `campaignPlan`, `fallbackDays`, `CampaignDay`, `CAMPAIGN_DAYS` | ~3k |
| `funnel.ts` | `diagnoseFunnel`, `Funnel`, `Diagnosis` | 0 |
| `prospects.ts` | `funnelFromProspects`, `resolveFunnel`, `nextStage`, `STAGE_LABEL`, `STAGE_ORDER` | 0 |
| `experiments.ts` | `suggestExperiment`, `readExperiment`, `Suggestion`, `MIN_SAMPLE` | 0 |
| `playbooks.ts` | `PLAYBOOKS`, `playbookFor`, `Playbook` | 0 |

### Core

| File | Purpose |
|---|---|
| `env.ts` | Typed env getters; throws on missing required in prod |
| `prisma.ts` | Singleton client |
| `api.ts` | `handler()`, `ok()`, `fail()`, `parseBody()`, `enforceRateLimit()` |
| `auth.ts` | Magic links, sessions, `requireUser()`, `getCurrentUser()` |
| `crypto.ts` | `randomToken`, `sha256`, `signPayload`, `verifyPayload` |
| `openai.ts` | `chat()`, `chatJson()`, moderation client |
| `llm-parse.ts` | **`parseEach()`** — per-item array parsing. Use this. |
| `moderation.ts` | `moderateText()` |
| `verify.ts` | The check engine + SSRF defence |

### Sprint domain

`plan.ts` (generation) · `plan-runner.ts` · `phases.ts` (constants, phase maths) · `sprint.ts` · `scoring.ts` · `onboarding.ts` · `defer.ts` · `stall.ts` · `pause.ts` · `partner.ts` · `dormancy.ts` · `adjudicate.ts` · `experience.ts` · `cohort.ts` · `crisis.ts`

### Support

`analytics.ts` · `admin.ts` · `stats.ts` · `range.ts` · `time.ts` (timezone maths) · `ideas.ts` · `research.ts` · `sources.ts` · `prose.ts` · `tone.ts` · `utils.ts` (`cn`) · `validation.ts` · `ratelimit.ts` · `observability.ts` · `session-id.ts`

---

## 13. Components

### `ui/` primitives

`button` `input` `textarea` `select` (Radix) `checkbox` `radio-group` `label` `badge` `card` `loader` (`Hourglass`) `option-card` `reveal` `tilt`

### `get-users/`

| Component | Role |
|---|---|
| `intake.tsx` | 7-step form. Client. Imports `CampaignPricing`/`CampaignStage` as **values** from `@prisma/client` |
| `readout.tsx` | Diagnosis → channels → queries → positioning |
| `week-view.tsx` | The 7-day plan. Locked days shown, not hidden |
| `funnel-view.tsx` | Seven inputs, diagnosis updates as you type |
| `people-list.tsx` | Prospect rows, add/advance/delete, optimistic updates |
| `experiment-panel.tsx` | Start / close, prefilled from bottleneck |
| `playbook-panel.tsx` | Nine channel tabs |

### `admin/`

`admin-login` `metrics-view` `people-view` `event-log` `range-picker` `trend` `moderation-queue`

### Other notable

`begin-flow.tsx` (onboarding — the scroll-and-focus pattern others copy) · `setup-wizard.tsx` · `sprint-board.tsx` · `task-console.tsx` · `stall-panel.tsx` · `score-view.tsx` · `radar-pentagon.tsx` · `wall-offer.tsx` · `page-beacon.tsx` (anonymous visit tracking)

---

## 14. Design system

### Typography — three faces

| Face | Font | Role |
|---|---|---|
| Display | **Newsreader** (serif) | Headings, the product's voice. Class `display` / `display-lower` |
| Body | **Inter** | Running text |
| Data | **JetBrains Mono** | Every figure, label, deadline. Class `stat`, `font-mono` |

Setting numbers in tabular mono is what stops them reading as marketing copy.

### Colour

Base is warm off-white / near-black with a **sage primary**.

```css
--background: 40 30% 98%    --foreground: 30 8% 12%
--primary:    166 24% 30%   /* deep sage */
--muted:      38 18% 94%    --border: 34 14% 88%
--radius:     0.75rem
```

Three supporting hues, **used for meaning, never decoration**:

| Token | HSL (light) | Meaning |
|---|---|---|
| `--ochre` | `32 74% 46%` | Acquisition phase, time pressure |
| `--clay` | `12 54% 48%` | Cost, risk, failure |
| `--moss` | `156 38% 34%` | Success, completion |

Dark mode redefines all tokens under `.dark`. Theme is resolved **before paint** by an inline script in `layout.tsx` reading `localStorage['ic-theme']`, so dark-mode visitors never see a white flash.

### Layout

- `max-w-measure` = `72rem`
- Utility classes in `globals.css`: `.surface` (card), `.eyebrow` (uppercase mono label), `.link`, `.link-reveal`, `.cta`, `.cta-fill`, `.block-ink`, `.stat`, `.display`, `.display-lower`
- Easings: `--ease-out-expo: cubic-bezier(0.16, 1, 0.3, 1)` is the house curve

### Data visualisation rules

- **One hue across all charts.** A previous two-hue attempt (sage `#3a5f56` vs moss `#36785d`) had ΔE 7.7 — below the 15 floor, indistinguishable even with full colour vision.
- Single series → area chart, **no legend** (the title names it)
- **Never dual-axis.** Use small multiples.
- Validate any categorical palette with a ΔE checker before shipping.

---

## 15. Analytics

`src/lib/analytics.ts` — `track(event, { userId, props })`.

### The six that matter, in order

```
idea_committed → sprint_started → deliverable_completed
→ deliverable_verified → sprint_completed → outcome_achieved
```

**North star:** `idea_committed → sprint_completed`. Behind it, `sprint_completed → outcome_achieved`. *Ideas in, things that exist out.*

**Deliberately NOT tracked:** sessions, opens, time on page, daily actives.

### Other events

`stall_diagnosed` `plan_restructured` `task_deferred` `task_questioned` `partner_invited` `partner_viewed` `wall_offer_sent` · `l1_score_created` `l1_followup_submitted` `l1_cta_clicked` `l2_register_requested` `l2_magic_link_used` `l2_setup_started` `l2_setup_step_completed` `l2_sprint_launched` `plan_requested` `plan_generated`

Campaign events reuse `idea_committed` and `sprint_started` with `props.kind = 'campaign'`.

`PageVisit` records anonymous traffic (path, referrer, hour) via `page-beacon.tsx` → `/api/track/view`.

---

## 16. Admin dashboard

`/admin`, gated by a shared secret.

**Auth:** POST `ADMIN_TOKEN` to `/api/admin/session` → 12-hour cookie. Rate limited hard.

**Views:** metrics with a range picker (24h / 7d / 30d / all), signups with emails, per-user progress, an event log, a moderation queue, anti-charity management.

`src/lib/admin.ts` exposes `loadPeople()`, `loadAcquisition(range)`, `loadEvents(range)`, `loadSeries(range)`, `computeMetrics(range)`.

Distinguishes **flow** metrics (events in a window) from **stock** metrics (current totals) — mixing them is the classic dashboard lie.

---

## 17. Email

Resend. `src/lib/email/`.

- `client.ts` — send wrapper
- `templates.ts` — all email bodies
- `reply-address.ts` — per-sprint reply addresses for inbound parsing
- `verify-webhook.ts` — signature verification for delivery events

`EmailEvent` records sends and outcomes. Unsubscribe at `/unsubscribe` and `/api/unsubscribe`.

Contact address throughout: **ideacommitter@gmail.com**

---

## 18. Cron jobs

`.github/workflows/cron.yml` — GitHub Actions, because Vercel Hobby cron is limited and Actions schedules are free. All endpoints require `Authorization: Bearer $CRON_SECRET`.

| Schedule | Endpoint | Purpose |
|---|---|---|
| `*/15 * * * *` | `/api/cron/checkins` | Send due daily task emails |
| `0 * * * *` | `/api/cron/lifecycle` | Sweep sprints: misses, phase transitions, failures |
| `30 1 * * *` and `30 13 * * *` | `/api/cron/research` | Refresh the idea library (07:00 IST) |

> ⚠️ GitHub's scheduler is **best-effort and routinely fires late** under load. Do not rely on exact timing.

Vercel Hobby caps `maxDuration` at **300s**. Routes set their own: `/api/acquire` uses 90, `/api/acquire/plan` uses 120.

---

## 19. Deployment

- **Vercel**, auto-deploys from `main`.
- Build: `prisma generate && next build`
- Database: **Neon**. Schema changes go via `prisma db push` (no migration history in use).
- Env vars set in the Vercel dashboard.

### Pre-push checklist

```bash
npx tsc --noEmit                    # must be clean
npx eslint src/…                    # must be clean
# stop the dev server first!
npm run build                       # must succeed with no warnings
```

Then verify the change **in a browser**, in a **fresh tab**, before claiming it works.

---

## 20. Code conventions

### Comments

The codebase uses **unusually long explanatory comments**, and this is intentional house style. They explain *why*, especially when the code encodes a decision that would otherwise look arbitrary or get "fixed" back. Match this. Examples of the register:

```ts
/*
 * A dead prospect still counts for everything they actually reached.
 *
 * Dropping them would make the funnel improve every time somebody says no,
 * which is precisely backwards: a channel that produces fifty rejections
 * has a contact rate of fifty, and hiding that turns the one honest signal
 * into a flattering one.
 */
```

### Prose voice

- British-leaning, plain, declarative. Contractions sparingly.
- **Never exclamation marks.**
- Say the uncomfortable thing plainly: *"It will tell you to stop marketing."*
- Errors explain what went wrong and what to do: *"The network dropped. Nothing was lost — try again."*
- Em-dashes and `·` separators are used liberally in UI copy.

### TypeScript

- `strict: true`. No `any` in new code.
- Prefer `Record<Enum, T>` over `switch` with a `default` when you want a rename to **break the build** rather than silently return null. (`CHANNEL_HOST` in `acquire/plan.ts` is the reference example.)
- Non-null assertions (`!`) are used where an index is provably in range.

### API

- Validate with `zod` in the route, not in the lib.
- Moderate all free text that reaches a model.
- Rate limit anything that costs money or writes.
- `ok()` returns the payload **unwrapped**. Clients read `body.field`, not `body.data.field`.

### Model calls

- Always `chatJson(opts, validate)` with a zod validator.
- **Always parse arrays with `parseEach()`**, never all-or-nothing.
- Always provide a deterministic fallback.
- Always set `maxTokens` and `timeoutMs` explicitly.

---

## 21. Known issues and gotchas

### Open

| Issue | Detail |
|---|---|
| **Day-6 reply dependency** | The campaign plan generator occasionally drifts toward reply-dependent wording on day 6 ("collect 3 replies"). Rare after the day-6/7 reframing, bounded because those days carry `min_words` rather than a hard-failing check. Not fully deterministic. |
| **Prisma DLL lock on Windows** | Must stop the dev server before `npm run build` or `npx prisma generate`. If `generate` is interrupted by a lock, it leaves `.tmp*` files (~20 MB each) in `node_modules/.prisma/client/`. **Recurring fix:** stop the dev server → `Remove-Item node_modules/.prisma/client/*.tmp* -Force` → `npx prisma generate`. If pages hang after this, also clear `node_modules/.prisma` and `.next` and rebuild. |
| **`next lint` deprecated** | Warns on every run. Migrate to the ESLint CLI eventually. |
| **No migration history** | Using `db push`, not `migrate`. Fine now; will matter if the team grows. |
| **`DIRECT_URL` undocumented** | Required by `schema.prisma` but absent from `.env.example`. A fresh clone will not know it is needed. |

### Traps that have already cost time

1. **`__webpack_modules__[moduleId] is not a function`** — almost always a stale browser tab attached to a dead dev server, OR a Prisma client corrupted by a locked DLL. **Not** a code bug. Retest in a fresh tab; if it persists, clear `.next` and `node_modules/.prisma`.

2. **`toLocaleDateString()` / `toLocaleString()` in SSR'd components** — renders in Node's locale on the server and the browser's on the client. React discards and re-renders the whole subtree. Format deterministically (fixed month names from UTC parts, or an explicit locale argument).

3. **`recommend()` takes scores, not the intake.** `recommend(scoreChannels(input))`.

4. **Regex stems with a trailing `\b`.** `/\b(freelanc|agenc)\b/i` is permanently false — a word boundary cannot follow a stem. This made B2B and B2C score identically for a while.

5. **All-or-nothing array validation.** One malformed element threw away eighteen good ones and silently published nothing from the research cron for three days. Always `parseEach()`.

6. **Dead computed variables.** `describeInput` once built a whole BUILDER PROFILE block and never returned it. Typecheck will not catch this — read what you write.

7. **`aria-disabled` on `<li>`** is invalid for the implicit `listitem` role. Use an `sr-only` span.

8. **The database has real users.** There was exactly one real account as of this writing. Never log in as a real user's account to test — create a throwaway (`*@example.invalid`) and delete it afterwards.

### Things that look like bugs but are decisions

- Typed funnel counts still exist alongside prospect rows — **deliberate**, see §8.
- Locked days are visible rather than hidden — **deliberate**.
- `SCREENSHOT` days have zero checks — **deliberate**.
- `[what they said]` is left unfilled in generated messages — **deliberate**, it is the anti-spam gate.
- Rules-based fallbacks everywhere — **deliberate**, the token budget is small and the model is not always available.

---

## 22. How to make common changes

### Add a new verification check

1. Add the variant to the `Check` union in `src/lib/verify.ts`.
2. Add its runner in the main `switch`.
3. Add it to `OFFLINE_CHECKS` if it needs no network.
4. Add a human-readable reason string in the reason `switch`.
5. If a **planner** should be able to emit it, add it to that planner's zod schema and prompt — the sprint planner and the campaign planner have deliberately different vocabularies.

### Add a channel to Get Users

1. Add the id to `ChannelId` in `acquire/channels.ts`.
2. Add its scoring entry (all five axes + a `why` line).
3. Add its `CHANNEL_HOST` entry in `acquire/plan.ts` — **the build will break until you do**, by design.
4. Write its `Playbook` in `acquire/playbooks.ts` (all six fields).
5. Add its label to `LABELS` in `playbook-panel.tsx` and `labelOf()` in `get-users/dashboard/page.tsx`.

### Change what a campaign day may ask for

Edit `taskSchema` and the `SYSTEM` prompt in `src/lib/acquire/plan.ts`. Keep the two invariants: deliverables are a number + a thing, and they are producible by the person alone. Then **actually run it** (see below) and read the seven days it produces.

### Test a generator without the UI

```bash
# scratch file at repo root so module resolution works; .mts for top-level await
cat > t.mts <<'EOF'
import fs from 'node:fs';
for (const f of ['.env', '.env.local']) {
  if (!fs.existsSync(f)) continue;
  for (const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=\s*"?([^"]*)"?\s*$/);
    if (m) process.env[m[1]] = m[2];
  }
}
const { campaignPlan } = await import('./src/lib/acquire/plan');
// … call it, print the result, audit it
EOF
npx tsx t.mts
rm t.mts
```

### Add a page

1. `src/app/<route>/page.tsx`, server component.
2. `export const dynamic = 'force-dynamic'` if user-specific.
3. `export const metadata` with a title; add `robots: { index: false }` for private pages.
4. Fetch with Prisma directly in the body.
5. Add nav links in `src/app/layout.tsx` (header **and** footer) if it is a top-level destination.

### Change the schema

```bash
# edit prisma/schema.prisma, then (dev server stopped):
DATABASE_URL="<neon>" DIRECT_URL="<neon>" npx prisma db push
npx prisma generate
npx tsc --noEmit
```

---

## 23. Glossary

| Term | Meaning |
|---|---|
| **Sprint** | One commitment: an idea, a deadline, a plan, proof on every day |
| **Campaign** | The Get Users equivalent: intake, diagnosis, channels, a week of distribution work |
| **Deliverable** | What must exist at the end of a day. Always a number and a thing |
| **Check** | A machine-runnable assertion about submitted proof |
| **Proof kind / family** | Which *question* is asked of a deliverable — repo, URL, video, document, human |
| **Inconclusive** | A check that could not be run. Fails **open**, to model review |
| **Phase** | One of four stages a sprint moves through |
| **The wall** | Public record of quits |
| **Bottleneck** | The funnel stage where people stop |
| **Prospect** | One named person being tracked through the funnel |
| **Experiment** | One change, one number, one week, target set in advance |
| **L1 / L2 / L3** | Tiers: scoring only / full sprint / deposit + witness (flag-gated) |
| **Degraded day** | A plan day the model failed to write, filled from a deterministic fallback |

---

## Appendix — recent commit history

```
e16774b  Get users: playbooks, named people, and one test at a time
5f90fff  Get users: the week, where every day leaves something behind
665eb7f  Get users: find out what is actually stopping you, then two channels
b429e90  Research: two bugs that between them published nothing for days
7263d7e  Admin: show everything that was already being recorded, in any window
b5c12e4  Admin: make it an instrument panel
3160a5e  North star: say "completed", because that is what it counts
3ced4fc  Admin: where traffic came from, who signed up, and how far they got
fc0be5b  Say something to the people who go quiet, and stop rewarding it
652bc77  Point every contact address at ideacommitter@gmail.com
```

Commit messages are written as prose explaining the *reasoning*, not a changelog. Match that style.
