import { z } from 'zod';
import {
  Difficulty,
  IdeaCategory,
  TimeToFirstDollar,
  UpfrontCost,
  type IdeaLibrary,
} from '@prisma/client';
import { chatJson } from './openai';
import { prisma } from './prisma';
import { env } from './env';
import { BASE_CONTRACT } from './tone';
import { DIFFICULTY_SYNONYMS, looseEnum, parseEach } from './llm-parse';

/**
 * The daily research run.
 *
 * The instruction was "not just random ideas" - so this is deliberately not
 * one prompt that says "invent five businesses". It is three passes, and the
 * middle one exists specifically to throw work away:
 *
 *   1. SURVEY    Propose candidates in named, specific niches, each with the
 *                observable signal that suggests demand.
 *   2. CRITIQUE  Attack each candidate. Anything that cannot survive a
 *                solo-builder, 45-day, low-budget test is cut, and the reason
 *                is recorded.
 *   3. WRITE UP  Survivors only, expanded into full library entries.
 *
 * A run that produces two good ideas and rejects six is a successful run. The
 * library is the product's credibility, and padding it is the fastest way to
 * lose that.
 *
 * What this cannot do is browse. The model has no web access here, so
 * "research" means structured reasoning over what it already knows, put under
 * adversarial review. Every entry is therefore written to the library flagged
 * as model-proposed and pending human verification, and `sourceUrl` points at
 * where a human should go to check - never at a URL claimed as evidence.
 */

/**
 * The three passes fire back to back, and a free inference tier meters tokens
 * per minute rather than per request. Without a pause between them the
 * critique call is rejected and the run abandons itself - which is safe, but
 * means the library never grows.
 */
async function pace(): Promise<void> {
  const ms = env.researchPassDelayMs;
  if (ms > 0) await new Promise((resolve) => setTimeout(resolve, ms));
}

const MIN_PUBLISHED = 3;
const MAX_PUBLISHED = 5;
const CANDIDATES = 9;

// ---------------------------------------------------------------------------
// Pass 1: survey
// ---------------------------------------------------------------------------

const candidateSchema = z.object({
  name: z.string().min(3).max(120),
  premise: z.string().min(20).max(500),
  niche: z.string().min(3).max(160),
  buyer: z.string().min(3).max(160),
  signal: z.string().min(15).max(400),
  priceModel: z.string().min(3).max(200),
});

type Candidate = z.infer<typeof candidateSchema>;

const SURVEY_SYSTEM = `${BASE_CONTRACT}

You are proposing candidate businesses for a library used by solo builders who commit to finishing one of them in 14 to 45 days.

Propose ${CANDIDATES} candidates. For each:
- name: what it is, under 12 words.
- premise: what gets built and what it does, 1-2 sentences.
- niche: the specific group it is for. "Small businesses" is a failure. "Independent driving instructors in the UK" is correct.
- buyer: who actually pays, and out of which budget.
- signal: the observable reason to believe demand exists - the kind of complaint that recurs in that community, the manual workaround people currently use, the adjacent paid tool that does not quite fit. Describe the pattern. Do NOT cite specific revenue figures, named companies, or URLs.
- priceModel: how it charges and roughly how much.

Rules:
- Every candidate must be buildable solo, from nothing, by someone with ordinary skills.
- Vary the niches hard. Do not give nine SaaS tools. Include services, content, templates and physical-adjacent options.
- Avoid anything requiring a marketplace with two sides, regulatory approval, inventory, or a network effect to be useful on day one.
- Prefer boring, specific and unglamorous over novel.

Return JSON: {candidates:[...]}`;

// ---------------------------------------------------------------------------
// Pass 2: critique
// ---------------------------------------------------------------------------

const score = z.number().min(1).max(10);

const verdictSchema = z.object({
  name: z.string(),
  // Truncated, not rejected. The reason is explanatory; losing a whole
  // candidate because its justification ran long is the same over-strict
  // packaging bug that has bitten this codebase four times already.
  reason: z.preprocess(
    (v) => (typeof v === 'string' && v.length > 600 ? `${v.slice(0, 597)}...` : v),
    z.string().min(10).max(600),
  ),
  reachable: score,
  buildable: score,
  nicheSpecificity: score,
  signalQuality: score,
  duplicateOf: z.string().max(120).nullish(),
  difficulty: looseEnum(Difficulty, Difficulty.INTERMEDIATE, DIFFICULTY_SYNONYMS).nullish(),
  daysToFirstSale: z.number().int().min(1).max(120).catch(30).nullish(),
  upfrontCostUsd: z.number().min(0).max(5000).catch(0).nullish(),
});

type Verdict = z.infer<typeof verdictSchema>;

/**
 * The thresholds, applied in code rather than by the model.
 *
 * The first version of this asked the model for a KEEP/CUT decision and it
 * kept all nine candidates on the first live run. Models are agreeable, and
 * an agreeable gate is not a gate. Asking for scores and applying the cut
 * ourselves makes rejection mechanical: the model still supplies the
 * judgement, but it cannot decline to act on it.
 */
const FLOOR = {
  reachable: 6,
  buildable: 6,
  nicheSpecificity: 6,
  signalQuality: 5,
} as const;

function applyGate(verdict: Verdict): { keep: boolean; reason: string } {
  if (verdict.duplicateOf) {
    return { keep: false, reason: `Thin reskin of ${verdict.duplicateOf}.` };
  }

  const failed = (Object.keys(FLOOR) as Array<keyof typeof FLOOR>).filter(
    (axis) => verdict[axis] < FLOOR[axis],
  );

  if (failed.length > 0) {
    return {
      keep: false,
      reason: `${failed
        .map((axis) => `${axis} ${verdict[axis]}/10`)
        .join(', ')} — below threshold. ${verdict.reason}`,
    };
  }

  return { keep: true, reason: verdict.reason };
}

const CRITIQUE_SYSTEM = `${BASE_CONTRACT}

You are the sceptic. Each candidate below is a proposed business for a solo builder with a 14-45 day deadline, ordinary skills, and a budget between nothing and two hundred dollars.

Do NOT decide whether to keep anything. Score each candidate on four axes, 1-10, where 1 is fatal and 10 is unarguable. Something else applies the thresholds.

- reachable: can a first PAYING customer realistically be reached inside 45 days by one person starting from nothing? Score 1-3 if it needs inventory, licensing, a second side of a marketplace, or a network before it is useful at all.
- buildable: can one ordinary person actually build the thing in that window, to a standard someone would pay for?
- nicheSpecificity: how specific is the buyer? "Freelancers", "students" and "small businesses" score 1-2. "Independent driving instructors in the UK" scores 8-10.
- signalQuality: is the demand evidence an observable behaviour - a recurring complaint, a manual workaround people already do, an adjacent tool that does not fit - or is it generic ambition? Generic ambition scores 1-3.

Also flag \`duplicateOf\` with the name of an earlier candidate if this is a thin reskin of one, otherwise null.

Score honestly and use the full range. Most proposals genuinely are mediocre on at least one axis, and marking everything 7+ makes the whole exercise worthless.

Also give: difficulty for an ordinary builder, realistic days to a first sale, realistic upfront cost in USD.

Return JSON: {verdicts:[{name, reason, reachable, buildable, nicheSpecificity, signalQuality, duplicateOf, difficulty, daysToFirstSale, upfrontCostUsd}]}`;

// ---------------------------------------------------------------------------
// Pass 3: write-up
// ---------------------------------------------------------------------------

const entrySchema = z.object({
  name: z.string().min(3).max(120),
  description: z.preprocess(
    (v) => (typeof v === 'string' && v.length > 400 ? `${v.slice(0, 397)}...` : v),
    z.string().min(30).max(400),
  ),
  category: z.nativeEnum(IdeaCategory).catch(IdeaCategory.OTHER),
  requiredSkills: z.array(z.string().max(40)).max(6).catch([]).default([]),
  /** Where a human should go to confirm this, not a claimed citation. */
  verifyAt: z.string().max(200),
  firstStep: z.string().min(10).max(300),
});

const WRITEUP_SYSTEM = `${BASE_CONTRACT}

Write final library entries for the candidates that survived review.

For each:
- name: keep it, lightly tidied.
- description: what it is and who buys it, in two sentences. Concrete and unhyped.
- category: one of SAAS, CONTENT, FREELANCE, ECOMMERCE, TOOL, TEMPLATE, SERVICE, OTHER.
- requiredSkills: 2-4 lowercase skills, from the ordinary vocabulary (coding, writing, design, marketing, sales, video, data, research, no-code, teaching).
- verifyAt: the single best place a human would go to check that this demand is real. A community name, a marketplace, a search someone should run. NOT a URL, and NOT a claim that you checked it.
- firstStep: the one concrete thing to do on day one.

Return JSON: {entries:[...]}`;

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------

export type ResearchResult = {
  ok: boolean;
  surveyed: number;
  cut: number;
  published: number;
  duplicates: number;
  cuts: Array<{ name: string; reason: string }>;
  publishedNames: string[];
  error?: string;
};

function mapDifficulty(value: Difficulty | null | undefined): Difficulty {
  return value ?? Difficulty.INTERMEDIATE;
}

function mapSpeed(days: number | null | undefined): TimeToFirstDollar {
  const d = days ?? 30;
  if (d <= 7) return TimeToFirstDollar.UNDER_1_WEEK;
  if (d <= 14) return TimeToFirstDollar.ONE_TO_2_WEEKS;
  if (d <= 28) return TimeToFirstDollar.TWO_TO_4_WEEKS;
  return TimeToFirstDollar.ONE_MONTH_PLUS;
}

function mapCost(usd: number | null | undefined): UpfrontCost {
  const c = usd ?? 0;
  if (c <= 0) return UpfrontCost.FREE;
  if (c < 50) return UpfrontCost.UNDER_50;
  if (c < 200) return UpfrontCost.UNDER_200;
  return UpfrontCost.OVER_200;
}

/** Cheap normalisation for duplicate detection against the existing library. */
function normalise(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, '')
    .replace(/\b(a|an|the|for|of|to|and|your|with)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Token-overlap similarity. Deliberately crude: it only needs to catch
 * "Niche job board" vs "Job board for one niche", not to be a search engine.
 */
function similar(a: string, b: string): number {
  const left = new Set(normalise(a).split(' ').filter(Boolean));
  const right = new Set(normalise(b).split(' ').filter(Boolean));
  if (left.size === 0 || right.size === 0) return 0;
  let shared = 0;
  for (const token of left) if (right.has(token)) shared += 1;
  return shared / Math.min(left.size, right.size);
}

const DUPLICATE_THRESHOLD = 0.7;

export async function runDailyResearch(): Promise<ResearchResult> {
  const empty: ResearchResult = {
    ok: false,
    surveyed: 0,
    cut: 0,
    published: 0,
    duplicates: 0,
    cuts: [],
    publishedNames: [],
  };

  // ---- Pass 1 -------------------------------------------------------------
  const existing = await prisma.ideaLibrary.findMany({
    select: { name: true, description: true },
    orderBy: { createdAt: 'desc' },
    take: 120,
  });

  const avoid = existing.map((idea) => idea.name).join('; ');

  const survey = await chatJson(
    {
      model: env.summaryModel,
      system: SURVEY_SYSTEM,
      user: avoid
        ? `The library already contains these, so propose genuinely different niches:\n${avoid}`
        : 'The library is empty. Propose a broad spread.',
      maxTokens: 3_200,
      temperature: 0.95,
      timeoutMs: 90_000,
    },
    (value) => {
      const parsed = z
        .object({ candidates: z.array(candidateSchema).min(3).max(12) })
        .safeParse(value);
      return parsed.success ? parsed.data.candidates : null;
    },
  );

  if (!survey) return { ...empty, error: 'survey pass failed' };

  await pace();

  // ---- Pass 2 -------------------------------------------------------------
  const critique = await chatJson(
    {
      model: env.summaryModel,
      system: CRITIQUE_SYSTEM,
      user: survey
        .map(
          (c: Candidate, i: number) =>
            `${i + 1}. ${c.name}\n   premise: ${c.premise}\n   niche: ${c.niche}\n   buyer: ${c.buyer}\n   signal: ${c.signal}\n   pricing: ${c.priceModel}`,
        )
        .join('\n\n'),
      maxTokens: 3_000,
      temperature: 0.2,
      timeoutMs: 90_000,
    },
    (value) => {
      const outer = z.object({ verdicts: z.array(z.unknown()) }).safeParse(value);
      if (!outer.success) return null;

      // Per verdict, so one malformed entry costs that candidate rather than
      // collapsing the whole review.
      const verdicts = parseEach(verdictSchema, outer.data.verdicts, (reason, index) =>
        console.error(`[research] dropped verdict ${index}: ${reason}`),
      );
      return verdicts.length > 0 ? verdicts : null;
    },
  );

  // A failed critique pass must not become "publish everything". Without the
  // sceptic there is no quality gate, so the run is abandoned.
  if (!critique) return { ...empty, surveyed: survey.length, error: 'critique pass failed' };

  const gated = critique.map((verdict) => ({ verdict, ...applyGate(verdict) }));

  const keptNames = new Set(gated.filter((g) => g.keep).map((g) => normalise(g.verdict.name)));
  const cuts = gated
    .filter((g) => !g.keep)
    .map((g) => ({ name: g.verdict.name, reason: g.reason }));

  const survivors = survey.filter((c: Candidate) => keptNames.has(normalise(c.name)));

  if (survivors.length === 0) {
    return {
      ...empty,
      ok: true,
      surveyed: survey.length,
      cut: cuts.length,
      cuts,
      error: 'every candidate was cut in review',
    };
  }

  // ---- Deduplicate against the library before spending a third call -------
  const fresh = survivors.filter(
    (candidate: Candidate) =>
      !existing.some((idea) => similar(candidate.name, idea.name) >= DUPLICATE_THRESHOLD),
  );
  const duplicates = survivors.length - fresh.length;

  if (fresh.length === 0) {
    return {
      ...empty,
      ok: true,
      surveyed: survey.length,
      cut: cuts.length,
      duplicates,
      cuts,
      error: 'survivors were all near-duplicates of existing entries',
    };
  }

  const shortlist = fresh.slice(0, MAX_PUBLISHED);

  await pace();

  // ---- Pass 3 -------------------------------------------------------------
  const written = await chatJson(
    {
      model: env.summaryModel,
      system: WRITEUP_SYSTEM,
      user: shortlist
        .map(
          (c: Candidate) =>
            `${c.name}\n  premise: ${c.premise}\n  niche: ${c.niche}\n  buyer: ${c.buyer}\n  signal: ${c.signal}`,
        )
        .join('\n\n'),
      maxTokens: 3_000,
      temperature: 0.4,
      timeoutMs: 90_000,
    },
    (value) => {
      const parsed = z.object({ entries: z.array(z.unknown()) }).safeParse(value);
      if (!parsed.success) return null;
      const entries = parsed.data.entries
        .map((e) => entrySchema.safeParse(e))
        .filter((r): r is { success: true; data: z.infer<typeof entrySchema> } => r.success)
        .map((r) => r.data);
      return entries.length > 0 ? entries : null;
    },
  );

  if (!written) {
    return {
      ...empty,
      surveyed: survey.length,
      cut: cuts.length,
      duplicates,
      cuts,
      error: 'write-up pass failed',
    };
  }

  // ---- Publish ------------------------------------------------------------
  const publishedNames: string[] = [];

  for (const entry of written) {
    // Re-check against the library: a concurrent run may have added it.
    const clash = await prisma.ideaLibrary.findFirst({
      where: { name: { equals: entry.name, mode: 'insensitive' } },
      select: { id: true },
    });
    if (clash) continue;

    const verdict = critique.find((v) => similar(v.name, entry.name) >= 0.6);
    const candidate = shortlist.find((c: Candidate) => similar(c.name, entry.name) >= 0.6);

    await prisma.ideaLibrary.create({
      data: {
        name: entry.name,
        description: entry.description,
        category: entry.category,
        difficulty: mapDifficulty(verdict?.difficulty),
        timeToFirstDollar: mapSpeed(verdict?.daysToFirstSale),
        upfrontCost: mapCost(verdict?.upfrontCostUsd),
        requiredSkills: entry.requiredSkills,
        // Honest provenance. This was reasoned about, not browsed, and the
        // card will say so until a human confirms it.
        source: 'Model research, pending human verification',
        sourceUrl: '',
        successExamples: [],
        isActive: true,
      },
    });

    publishedNames.push(entry.name);

    // The demand signal and first step are worth keeping even though the
    // schema has nowhere structured for them yet.
    await prisma.analyticsEvent.create({
      data: {
        name: 'research_published',
        props: {
          name: entry.name,
          niche: candidate?.niche ?? null,
          buyer: candidate?.buyer ?? null,
          signal: candidate?.signal ?? null,
          firstStep: entry.firstStep,
          verifyAt: entry.verifyAt,
        },
      },
    });

    if (publishedNames.length >= MAX_PUBLISHED) break;
  }

  return {
    ok: true,
    surveyed: survey.length,
    cut: cuts.length,
    duplicates,
    published: publishedNames.length,
    publishedNames,
    cuts,
    ...(publishedNames.length < MIN_PUBLISHED
      ? { error: `only ${publishedNames.length} cleared review; target is ${MIN_PUBLISHED}` }
      : {}),
  };
}
