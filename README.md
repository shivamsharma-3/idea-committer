# Idea Committer — v2.1

Pick something real to build. Get a day-by-day execution plan with a deliverable
attached to every day. Prove each one before the next unlocks.

- **L1** — the idea library, AI idea generation, and five-dimension scoring. No account.
- **L2** — a 14-45 day sprint of 25-50 proof-required tasks across four phases.
- **L3** — Brutal Mode. **Not built**, gated behind the smoke test.

---

## Design versions

Two complete visual systems exist. Both build and run; they share the palette
and nothing else.

| Branch / tag | Style |
| --- | --- |
| `design/v1-editorial` | Warm editorial. Serif display, rounded, layered shadows, 3D hero lattice, pointer tilt, film grain. |
| `design/v2-structural` | **Current.** Swiss structural. Square, visible grid, hairline rules, Archivo display, monospace for every figure, mechanical motion. |

To go back to v1 wholesale:

```bash
git checkout design/v1-editorial -- src tailwind.config.ts
```

That restores the design files without touching the schema, the AI engine or
the research pipeline, all of which are shared. Commit or stash first.

---

## Status

This is a partial build of the v2.1 flow. It compiles, builds and lints clean.

**Done**

| Screen | State |
| --- | --- |
| Landing page | Built — what it is, how it works, a real sample task, the phase curve, what it costs you |
| 1. Browse (`/ideas`), three tabs | Built — library grid with filters/sort/search, AI finder, own-idea |
| 2. Scoring | Built — five v2.1 dimensions, library gate, warnings, heuristic fallback |
| 3. Registration | Built (`/register`; `/start` redirects) |
| 4. Magic link verify | Built |
| 5. Setup wizard | Carried over from v1, needs the v2.1 copy pass |
| 16. Wall of Quitters | Built |
| 18. Ban period | Built (dashboard state) |
| 21. Admin | Built — metrics, L3 gate verdict, moderation queue |

**The AI layer is complete and unit-testable** — all five prompt systems in
`src/lib/`: scoring, plan generation, proof review, skip evaluation, approach
disputes, plus stuck-help and pace recommendation.

**The schema is complete** — every v2.1 table including L3.

**Not built yet.** The task loop is the next chunk and the largest one:

- Screens 6-7: pace assessment, plan generation trigger, live dashboard
- Screens 8-11: proof submission, approach dispute, stuck help, skip request UI
- Screen 12-13: daily task emails, inbound reply parsing, the missed-day sweeper
- Screens 14-15: quit flow with undo window, completion/incomplete/failed
- Screens 17, 19: public profile, cohort feed
- Screen 20: L3, gated

The cron routes, email webhook and cohort reaction endpoint were **deleted**, not
left broken — they were written against the v1 check-in model and every line of
them changes. `vercel.json` and the GitHub Actions workflow still reference
`/api/cron/*`; those endpoints come back with the task loop.

---

## Running it

```bash
npm install
```

```bash
cp .env.example .env
```

Generate a secret:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

```bash
npm run db:push && npm run db:seed
```

```bash
npm run dev
```

Everything optional degrades rather than breaks. With no `OPENAI_API_KEY`,
scoring uses its heuristic path and the AI idea finder returns a clear 503;
with no `RESEND_API_KEY`, mail is logged rather than sent.

---

## Three decisions worth knowing about

### The self-harm protocol was kept

v2.1 does not mention it. v1 called it non-negotiable, and it is retained in
`src/lib/moderation.ts` unchanged in substance. Shame mechanics plus a user in
distress is precisely the combination where it earns its place.

`SAFE_CONTRACT` in `src/lib/tone.ts` is the override: a sprint with an open
safety incident gets warm, unhurried copy with no mention of deadlines, sunk
cost, quitting, bans or the wall, and the sprint moves to `PAUSED` rather than
failing. Do not route around this.

### Brutality is scaled, but bounded

`src/lib/tone.ts` implements the four-phase curve as specified — neutral in
HONEYMOON, blunt by FINISH_LINE. It also enforces a floor that no phase can go
below: criticise the work and the record, never the person. "Three days missed"
ships; "you are lazy" is rejected by the guard and replaced with a template.
That line is what separates a commitment device from a liability.

### Adjudication fails toward the user

Proof review, skip evaluation and approach disputes all call a model. When that
model is unreachable, every one of them takes the generous branch and says so:
proof auto-approves, skips are granted, disputes resolve in the user's favour.
An outage on our side must never cost somebody a missed day or a sprint.

Medical, family-emergency and mental-health skip reasons are matched in code
and approved **without** consulting the model at all, so a bad generation can
never refuse a real emergency.

---

## One flaw in the spec, implemented as written

Quitting triggers a 90-day ban. Going incomplete does not.

That pays people to ghost rather than quit honestly — stop submitting, let the
clock run out, take the no-penalty outcome. It also destroys the quit-reason
dataset, which v1 identified as the real long-term moat: the people with the
most informative reasons are exactly the ones the rule teaches to say nothing.

Worth considering: a short no-penalty window for an honest quit, or applying a
shorter ban to incompletes so the two paths are not so lopsided.

---

## Third-party services

All free tiers. All optional. Each is inert while its variable is blank.

| Service | Variable | Free tier | Without it |
| --- | --- | --- | --- |
| Postgres | `DATABASE_URL` | yes | everything |
| Resend | `RESEND_API_KEY` | 3k/month | mail is logged |
| Groq (or any OpenAI-compatible host) | `OPENAI_API_KEY` + `OPENAI_BASE_URL` | yes | heuristic scoring, no AI ideas, no plans |
| Google Analytics 4 | `NEXT_PUBLIC_GA_MEASUREMENT_ID` | yes | nothing |
| Google Search Console | `GOOGLE_SITE_VERIFICATION` | yes | nothing |
| Sentry | `NEXT_PUBLIC_SENTRY_DSN` | 5k/month | platform log only |

GA4 does not load until the visitor accepts. Consent Mode v2 starts denied, the
prompt appears once, declining is one click and never asked again. First-party
funnel events are recorded server-side regardless, so the metrics are complete
either way.

Only marketing pages are crawlable. `/wall`, `/dashboard`, `/score`, `/admin`
and the API are excluded — "anyone with the link" is the promise the intensity
dial makes; "indexed by Google" is a different one.

Sentry speaks the ingest protocol directly (`src/lib/observability.ts`) rather
than pulling in the SDK and its build plugin.

---

## The LLM provider

Any OpenAI-compatible endpoint works: set `OPENAI_BASE_URL` and the model
names. `.env.example` has ready-made blocks for Groq, Gemini and local Ollama.

**Groq is the default recommendation.** Free, no card, and it does not train on
your inputs — which matters because check-ins are personal writing and the
privacy policy promises exactly that. Gemini's free tier *does* train on
inputs outside the EU/UK/EEA, so it is fine for local development and wrong for
real users.

Verified working configuration:

```
OPENAI_BASE_URL="https://api.groq.com/openai/v1"
OPENAI_SCORING_MODEL="openai/gpt-oss-120b"
OPENAI_COACH_MODEL="openai/gpt-oss-120b"
OPENAI_SUMMARY_MODEL="openai/gpt-oss-120b"
GUARD_MODEL="openai/gpt-oss-safeguard-20b"
```

### Three things the free tier forced, all of which are improvements

**Reasoning headroom.** gpt-oss models spend the token budget on hidden
reasoning before emitting anything. A 700-token budget returns an *empty*
completion, which surfaces as a 400 `json_validate_failed` rather than a
truncation error. `lib/openai.ts` adds 2,000 tokens of headroom to every call
and defaults `reasoning_effort` to `low` — that cut moderation cost ~7x for
identical verdicts.

**Two-stage plan generation.** Groq's free tier allows 8,000 tokens per minute,
*including* the request. A 30-task plan is ~18,000 tokens of output, so one
call is physically impossible. `lib/plan.ts` now generates an outline, then
expands it in batches of five with pacing between them, then runs a repair pass
over any batch that got throttled. This is better on a paid tier too: one giant
call spreads a fixed attention budget across fifty tasks and the later ones
degrade into filler.

Measured: a 31-task plan takes about 3.5 minutes end to end. That is a
background job, not a request — the dashboard needs to poll, not block.

**Tolerant parsing.** The model returns `resources` as bare strings about half
the time rather than the documented objects. Strict validation threw away
whole batches of otherwise-good tasks over packaging. The schema now normalises
strings into objects instead.

## Moderation

Three tiers, in `lib/moderation.ts`:

1. OpenAI `/moderations` when `OPENAI_MODERATION_KEY` is set. Most accurate.
2. `gpt-oss-safeguard-20b` on Groq — a policy-based safety model. The policy
   lives in `lib/openai.ts` and explicitly exempts ordinary work frustration.
3. Keyword matching, always on, additive only.

Verified against the live model: "this is killing me, I am so far behind" is
correctly **not** flagged, while both direct and indirect expressions of
self-harm are caught as S1. That exemption is the whole reason for using a
policy-based classifier here — a generic toxicity API flags the first one, and
a product full of people writing about deadlines would drown in false
positives.

The safeguard model has its own 8K TPM budget, separate from and smaller than
the general one.

## Daily research

`/api/cron/research` runs at **07:00 IST** (01:30 UTC — India does not observe
daylight saving, so one fixed UTC time works all year). Scheduled in both
`vercel.json` and the GitHub Actions workflow.

It is three passes, not one prompt, and the middle one exists to throw work
away:

1. **Survey** — propose nine candidates in *named* niches, each with the
   observable signal that suggests demand. "Small businesses" is rejected by
   the prompt; "independent driving instructors" is what it asks for.
2. **Critique** — a sceptic pass that cuts anything which cannot reach a
   paying customer in 45 days solo, needs inventory or a network, has a fake
   niche, or is a reskin of another candidate. Cut reasons are recorded.
3. **Write-up** — survivors only, expanded into library entries.

Then near-duplicates are removed against the existing library before anything
is written.

**A run that publishes two and rejects seven is a successful run.** The library
is the product's credibility and padding it is the fastest way to lose that.
If the critique pass fails, the whole run is abandoned rather than publishing
unreviewed ideas — a missing quality gate must never fail open.

### What it honestly is

The model has no web access here, so "research" means structured reasoning
under adversarial review, not browsing. Every published entry is therefore
marked **"Model research, pending human verification"** on its card, and the
write-up pass produces a `verifyAt` — the place a human should go to check —
rather than a citation it cannot actually have made. Do not remove that label
until someone has checked the entry.

Runs take about three minutes on a free tier, almost all of it deliberate
waiting between passes (`RESEARCH_PASS_DELAY_MS`, default 65s), because a
per-minute token budget is a rolling window and the passes are large.

## Scheduling

Tasks are due at a time the user chose, in their timezone. **Vercel Hobby only
runs cron once per day**, which cannot do that. `.github/workflows/cron.yml`
drives the same endpoints every five minutes for free. Both are safe to leave
on — every send is keyed on `EmailEvent.idempotencyKey`.

---

## Layout

```
prisma/
  schema.prisma      every v2.1 table, L3 included
  seed.ts            idea library + anti-charities, with vetting caveats
src/lib/
  phases.ts          the brutality curve; every consequence keys off this
  tone.ts            phase contracts, the hard floor, the safety override
  scoring.ts         five dimensions, model + heuristic paths
  plan.ts            plan generation; phases assigned in code, not by the model
  adjudicate.ts      proof review, skips, disputes, stuck help
  ideas.ts           AI idea generation and display helpers
  moderation.ts      moderation + the self-harm protocol
  admin.ts           PART 10 metrics and the L3 gate verdict
```

Two things are enforced in code rather than trusted to a prompt: **phase
assignment** (a model left to itself puts marketing in the Grind) and **task
count and duration bounds** (a 12-task plan is not a sprint; a 70-task plan
will not be finished).

---

## Still outstanding

- The task loop, per the table above.
- Terms and Privacy describe v1 behaviour and need rewriting for v2.1 — in
  particular the wall, bans, proof storage, and the anonymise-not-delete rule
  for wall entries. **Neither has been through a lawyer.**
- `successExamples` is empty on every seeded idea, deliberately. Populate with
  real, checked products rather than shipping invented ones.
- Anti-charity donation URLs are unverified.
- No automated test suite.
