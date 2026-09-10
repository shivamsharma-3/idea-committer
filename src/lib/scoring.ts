import { z } from 'zod';
import type { Budget, IdeaLibrary } from '@prisma/client';
import { chatJson } from './openai';
import { env } from './env';
import { BASE_CONTRACT, checkLanguage } from './tone';
import { EXPERIENCE_BRIEF, EXPERIENCE_LABEL, type ExperienceLevel } from './experience';

/**
 * L1 scoring.
 *
 * Five dimensions, 1-10 each. Each one asks whether this person can finish
 * this thing - not whether the idea is clever, and not whether we happen to
 * have vetted it.
 *
 * The rubric below is built on four findings, because the first version was
 * built on intuition and produced 12/50 for a well-established business model:
 *
 *  - Locke & Latham. Specific, difficult goals beat "do your best" in ~96% of
 *    trials, d = .42-.80. Specificity is the active ingredient, so CLARITY
 *    carries real weight. Difficulty is not a penalty: goals that are too easy
 *    underperform too.
 *  - Gollwitzer & Sheeran (2006), 94 tests. Implementation intentions - "if X,
 *    then Y" - move goal attainment by d = .65, and prevent derailment at
 *    d = .77. An idea that cannot be written as concrete daily "thens" cannot
 *    get that effect, which is what CLARITY is really measuring.
 *  - Bandura. Persistence is highest when difficulty sits just above current
 *    capability; far beyond it produces frustration and withdrawal. So FIT is
 *    a CALIBRATION that peaks in the middle, not a skill rating that rises
 *    with experience. An advanced builder on a trivial idea is a bad fit.
 *  - Kluger & DeNisi (1996), 607 effect sizes. Feedback raises performance on
 *    average (d = .41) but over a third of interventions made it WORSE, and
 *    effectiveness falls as attention moves from the task toward the self.
 *    Hence the interpretation contract: describe the work and the next action,
 *    never the reader.
 */

export const DIMENSIONS = ['clarity', 'fit', 'market', 'speed', 'risk'] as const;
export type Dimension = (typeof DIMENSIONS)[number];
export type Scores = Record<Dimension, number>;

export const DIMENSION_LABELS: Record<Dimension, string> = {
  clarity: 'Clarity',
  fit: 'User-idea fit',
  market: 'Market demand',
  speed: 'Speed to value',
  risk: 'Completion risk',
};

export const DIMENSION_HELP: Record<Dimension, string> = {
  clarity: 'Can this be broken into daily tasks with deliverables someone else could check?',
  fit: 'Is the work a stretch you can just about meet, rather than far above or far below you?',
  market: 'Do people already pay for this kind of thing?',
  speed: 'Can something usable exist inside the sprint window?',
  risk: 'How likely is this to be finished rather than abandoned?',
};

/** Higher is better on every axis, including risk (10 = least likely to quit). */
export const WARN_THRESHOLD = 4;

// ---------------------------------------------------------------------------
// The commitment score
// ---------------------------------------------------------------------------

/**
 * The five dimensions above answer "is this a good idea". These five answer
 * the only question that decides what day one should be: is THIS person going
 * to finish THIS thing, and what is the largest thing nobody knows yet?
 *
 * It is not a second opinion on the first score. It is a re-projection of it
 * onto axes that have a consequence, plus two facts the first score never had
 * access to - how much evidence actually exists, and what they said about
 * themselves in onboarding.
 *
 * Deliberately NOT a third model call. Groq's allowance is 200,000 tokens a
 * day for the whole product and one plan costs about 34,000; spending another
 * call to re-derive numbers already in hand would buy nothing. Two of these
 * axes are already scored, and the other three are facts about provenance and
 * self-report that code knows better than a model does. The model contributes
 * exactly one thing here, in forty tokens on a call already being made: which
 * unknown is biggest, and what would shrink it fastest.
 */
export const COMMITMENT_DIMENSIONS = [
  'demand',
  'feasibility',
  'time',
  'evidence',
  'motivation',
] as const;
export type CommitmentDimension = (typeof COMMITMENT_DIMENSIONS)[number];

export const COMMITMENT_LABELS: Record<CommitmentDimension, string> = {
  demand: 'Demand',
  feasibility: 'Feasibility',
  time: 'Time required',
  evidence: 'Evidence',
  motivation: 'Personal motivation',
};

export const COMMITMENT_HELP: Record<CommitmentDimension, string> = {
  demand: 'Do people already pay for this kind of thing?',
  feasibility: 'Can you build this with the skills and tools you actually have?',
  time: 'Does the work fit the deadline and the hours you said you have?',
  evidence: 'How much of this rests on something real rather than on an assumption?',
  motivation: 'How much of yourself did you say you are putting in?',
};

export type CommitmentResult = {
  scores: Record<CommitmentDimension, number>;
  /** 0-100. Not a grade. The input to what the first deliverables should be. */
  confidence: number;
  /** The weakest axis. This is what the first days get pointed at. */
  weakest: CommitmentDimension;
  biggestUnknown: string;
  firstMove: string;
};

export type CommitmentContext = {
  /** Where the idea came from, which is what `evidence` is really about. */
  provenance: 'library_sourced' | 'library_unsourced' | 'own_idea';
  hasSuccessExamples: boolean;
  attemptCount: number;
  quitRate: number | null;
  seriousness: 'EXPLORING' | 'WANT_IT' | 'COMMITTED' | null;
  /** Their own idea, or one picked off a shelf. Ownership is motivation. */
  isOwnIdea: boolean;
  targetDays: number | null;
  dailyMinutes: number | null;
};

/**
 * How much of this rests on something real.
 *
 * The only axis computed purely from provenance, and the reason the whole
 * score is worth having. A model asked "is there evidence for this" will
 * cheerfully invent some. We actually KNOW where every idea came from - a
 * linked public post, our own model's reasoning, or the person's head - and
 * turning that fact into a number is both more honest and free.
 */
function evidenceScore(ctx: CommitmentContext): number {
  let score =
    ctx.provenance === 'library_sourced' ? 7 : ctx.provenance === 'library_unsourced' ? 5 : 3;

  if (ctx.hasSuccessExamples) score += 1;
  // Real attempts are evidence in both directions, and the direction matters.
  if (ctx.attemptCount >= 3 && ctx.quitRate !== null) {
    score += ctx.quitRate <= 0.4 ? 1 : -1;
  }
  return clampScore(score);
}

/**
 * Whether the work fits the time on offer.
 *
 * Speed-to-value says how fast the idea can produce something; the deadline
 * and the daily budget say how much room there is. A fast idea on a generous
 * schedule scores high; a slow idea in seven days at twenty minutes a day
 * scores low, and it should - that is the single most useful warning this
 * product can give somebody before they start rather than on day nine.
 */
function timeFitScore(speed: number, ctx: CommitmentContext): number {
  let score = speed;

  if (ctx.targetDays !== null) {
    if (ctx.targetDays <= 7) score -= 2;
    else if (ctx.targetDays <= 14) score -= 1;
    else if (ctx.targetDays >= 30) score += 1;
  }
  if (ctx.dailyMinutes !== null) {
    if (ctx.dailyMinutes <= 30) score -= 2;
    else if (ctx.dailyMinutes <= 60) score -= 1;
    else if (ctx.dailyMinutes >= 120) score += 1;
  }
  return clampScore(score);
}

/**
 * A self-report, treated as one.
 *
 * Nobody is penalised for saying they are exploring - they get a shorter
 * sprint and a quieter tone. But a stated commitment is the best single
 * predictor available before any work has happened, and pretending otherwise
 * would leave the most informative answer in onboarding doing nothing.
 */
function motivationScore(ctx: CommitmentContext): number {
  const base = ctx.seriousness === 'COMMITTED' ? 9 : ctx.seriousness === 'WANT_IT' ? 7 : 4;
  // Something you thought of yourself survives week three better than
  // something you picked off a shelf.
  return clampScore(base + (ctx.isOwnIdea ? 1 : 0));
}

function clampScore(value: number): number {
  return Math.max(1, Math.min(10, Math.round(value)));
}

/**
 * Builds the commitment score from an idea score plus the facts we hold.
 *
 * The weights are not equal, and the two heaviest are the ones that decide
 * whether anything exists at the end: whether the work fits the time, and
 * whether it rests on anything real. An idea can sit in a wonderful market and
 * still produce nothing in seven days at twenty minutes a day.
 */
export function commitmentScore(
  scores: Scores,
  ctx: CommitmentContext,
  model?: { biggestUnknown?: string | null; firstMove?: string | null } | null,
): CommitmentResult {
  const values: Record<CommitmentDimension, number> = {
    demand: scores.market,
    feasibility: scores.fit,
    time: timeFitScore(scores.speed, ctx),
    evidence: evidenceScore(ctx),
    motivation: motivationScore(ctx),
  };

  const weights: Record<CommitmentDimension, number> = {
    demand: 0.2,
    feasibility: 0.2,
    time: 0.25,
    evidence: 0.25,
    motivation: 0.1,
  };

  const weighted = COMMITMENT_DIMENSIONS.reduce((sum, key) => sum + values[key] * weights[key], 0);
  const weakest = COMMITMENT_DIMENSIONS.reduce((a, b) => (values[b] < values[a] ? b : a));

  return {
    scores: values,
    confidence: Math.round(weighted * 10),
    weakest,
    biggestUnknown: model?.biggestUnknown?.trim() || DEFAULT_UNKNOWN[weakest],
    firstMove: model?.firstMove?.trim() || DEFAULT_FIRST_MOVE[weakest],
  };
}

/**
 * What to attack first when the model did not say.
 *
 * Every one of these is a real day-one deliverable rather than a research
 * task, because "look into whether people want this" is not something anybody
 * can prove they did.
 */
const DEFAULT_UNKNOWN: Record<CommitmentDimension, string> = {
  demand: 'Whether anyone is already paying for something like this.',
  feasibility: 'Whether you can build the hardest part of this with the tools you have.',
  time: 'Whether this fits the deadline you chose, at the hours you have.',
  evidence: 'Whether people actually want this. Nothing here rests on anything real yet.',
  motivation: 'Whether this is the thing you will still care about in two weeks.',
};

const DEFAULT_FIRST_MOVE: Record<CommitmentDimension, string> = {
  demand:
    'Find five products people already pay for that solve this, and write down what each of them charges.',
  feasibility: 'Build the single hardest piece, badly, and get it running.',
  time: 'Cut the scope to the smallest version that would still be worth having, and write it down.',
  evidence: 'Talk to five people with this problem and write down what they said, in their words.',
  motivation:
    'Write down, in one paragraph, what has to be true in a month for this to have been worth it.',
};

export type ScoreContext = {
  ideaText: string;
  idea?: Pick<
    IdeaLibrary,
    'name' | 'description' | 'category' | 'difficulty' | 'source' | 'timeToFirstDollar' | 'upfrontCost'
  > | null;
  skills?: string[];
  dailyHours?: number | null;
  budget?: Budget | null;
  experienceLevel?: ExperienceLevel | null;
  /** Observed quit rate for this library idea, 0-1. Omitted for custom ideas. */
  quitRate?: number | null;
  attemptCount?: number;
};

export type ScoreSource = 'model' | 'heuristic' | 'partial';

export type ScoreResult = {
  scores: Scores;
  total: number;
  interpretation: string;
  warnings: Array<{ dimension: Dimension; concern: string; suggestion: string }>;
  source: ScoreSource;
  /** Raw model hints for the commitment score. Null when it did not answer. */
  biggestUnknown: string | null;
  firstMove: string | null;
};

/**
 * Scored in two calls, not one.
 *
 * Clarity, market demand and speed to value are properties of the IDEA; fit
 * and completion risk are properties of the PAIRING. Asking one call for all
 * five let a single overall impression bleed across every axis: the same idea
 * text came back at clarity 3, 7 and 3 depending only on who was said to be
 * building it, even with an explicit instruction not to do that.
 *
 * So the first call never learns who the builder is. The invariant is
 * structural rather than requested, which is the only way it actually holds.
 */

const ideaSchema = z.object({
  clarity: z.number().min(1).max(10),
  market: z.number().min(1).max(10),
  speed: z.number().min(1).max(10),
  /** One clause naming the narrowest version that would raise the lowest of the three. */
  narrowest: z.string().min(10).max(400),
});

const fitSchema = z.object({
  fit: z.number().min(1).max(10),
  risk: z.number().min(1).max(10),
  /**
   * 180 chars is a floor against one-line answers, not the 60-120 words the
   * prompt asks for. Enforcing the full length here rejected otherwise good
   * responses and silently dropped the whole pairing call to the heuristic.
   */
  interpretation: z.string().min(180).max(1200),
  /*
   * The commitment score's one model-supplied part, riding on a call that is
   * already being made. Both are optional and both have code-side defaults, so
   * a model that omits them costs a slightly blunter first day rather than a
   * failed score.
   */
  biggestUnknown: z.string().max(200).nullish().catch(null),
  firstMove: z.string().max(240).nullish().catch(null),
  warnings: z
    .array(
      z.object({
        dimension: z.enum(DIMENSIONS),
        concern: z.string().min(5).max(300),
        suggestion: z.string().min(5).max(300),
      }),
    )
    .max(5)
    .default([]),
});

const IDEA_SYSTEM = `${BASE_CONTRACT}

You judge IDEAS. You are told nothing about who is building this, because these
three dimensions are properties of the idea and must not move with the builder.

Score three dimensions, 1-10, using the anchors. The anchors are a rubric, not
a mood: pick the band the idea sits in and use the middle of it unless
something pushes it to an edge.

--- CLARITY ----------------------------------------------------------------
Can this be written as daily tasks whose deliverables another person could
check without asking a question?
  9-10  Every week has an obvious artefact. A stranger could verify each day.
  7-8   Decomposes cleanly once you pick which version to build first.
  4-6   Decomposes only after the scope is cut down; as stated it is a theme.
  1-3   Names an outcome with no artefact behind it, or is a whole company.

--- MARKET DEMAND ----------------------------------------------------------
Do people already pay for this KIND of thing, in the real world? This is about
the category, not about novelty and not about us.
  9-10  An established market with obvious paying customers and named
        competitors. Dull and proven scores high here.
  7-8   Clear demand, though the buyer is narrow or the market is crowded.
  4-6   Plausible demand by analogy, but no clear existing buyer.
  1-3   No evidence anyone pays for anything like this, or it depends on
        creating a market that does not exist.
Existing competitors are evidence FOR demand, never against it. Whether the
idea appears in our library is a small bonus signal, not the definition of
demand - most things people pay for are not in our library.

--- SPEED TO VALUE ---------------------------------------------------------
Can something usable, or something someone would pay for, exist inside a
14-45 day sprint?
  9-10  A first paying customer or a live, usable thing inside two weeks.
  7-8   Usable inside the sprint; revenue plausibly just after it.
  4-6   A credible first slice ships, but the valuable part comes later.
  1-3   Nothing usable can exist for months.

RULES
- NEVER score down for information you were not given. Absence of detail is
  not evidence of a bad idea; score the idea's typical case.
- Use the whole scale. A strong, ordinary, proven idea should reach 8s.
- \`narrowest\` names the single narrowest version of this idea that would raise
  whichever of the three scored lowest. Concrete enough to start tomorrow.

Return JSON: {clarity, market, speed, narrowest}`;

const FIT_SYSTEM = `${BASE_CONTRACT}

You judge the PAIRING of one idea and one builder. The idea's own scores are
given to you and are already settled - do not re-litigate them.

Score two dimensions, 1-10, using the anchors.

--- USER-IDEA FIT ----------------------------------------------------------
A CALIBRATION, not a skill rating. Highest when the work sits just above what
this person can already do; it falls off at BOTH ends. Someone experienced
pointed at something trivial scores LOW, because nothing holds their attention.
  9-10  A real stretch they can just about meet with the hours they have.
  7-8   Within reach, with one clear gap they can close inside the sprint.
  4-6   A meaningful gap in either direction: over their head, or beneath it.
  1-3   Needs a skill they have no route to, or is so far beneath them it will
        be abandoned out of boredom.
Read the BUILDER PROFILE literally. Someone who builds with AI and no code is
not a beginner - they are fast at anything an AI can scaffold and blocked on
anything needing a terminal. Judge against that shape, not against a ranking.

--- COMPLETION RISK --------------------------------------------------------
How likely is this to be finished rather than abandoned? 10 means very likely.
  9-10  Small, self-contained, no dependency on anyone else's response.
  7-8   Finishable, with one external dependency or one hard stretch.
  4-6   Long, or gated on other people replying, or needs sustained outreach.
  1-3   Open-ended, has no natural finish line, or depends on something
        outside their control.
Quote the historical quit rate if one is supplied. Never invent one.

RULES
- NEVER score down for information you were not given. If the builder profile
  is missing, score fit for a typical solo builder and say what would move it.
- The interpretation is about the WEAKEST SETTLED DIMENSION named in the input,
  unless your own fit or risk lands below it, in which case write about that.
  Say in one clause why it is low, then give the narrowest version of the idea
  that would raise it.
- Never invent features the idea did not mention.
- It describes the IDEA and the next concrete action. It never evaluates the
  reader. Write "this needs a named buyer before day three", not "you have not
  shown evidence of demand". Feedback aimed at the person rather than the work
  reliably makes performance worse.
- One paragraph, 60-120 words. No headings, no lists, no exclamation marks.
- Add a warning for every dimension below 4, with a concrete concern and one
  concrete suggestion. No warnings for anything at 4 or above.

--- THE BIGGEST UNKNOWN -----------------------------------------------------
Name the single largest thing NOBODY KNOWS YET about this: the assumption
which, if it turns out to be wrong, makes the rest of the work worthless.
Usually one of - whether anyone wants it, whether this person can build it, or
whether it fits the time available. One sentence, no hedging.

Then firstMove: the ONE deliverable on day one that would shrink that unknown
fastest. It must be something a person can FINISH in a day and PROVE they
finished. "Talk to five people with this problem and write down what they
said" is correct. "Research the market" is not, because nobody can show they
did it.

Return JSON: {fit, risk, interpretation, biggestUnknown, firstMove, warnings:[{dimension, concern, suggestion}]}`;

/** The idea alone. Deliberately excludes every builder fact. */
function describeIdea(ctx: ScoreContext): string {
  const lines = [`IDEA: ${ctx.ideaText}`];

  if (ctx.idea) {
    lines.push(
      `ALSO IN OUR LIBRARY AS: ${ctx.idea.name}: ${ctx.idea.description}`,
      `CATEGORY: ${ctx.idea.category}`,
      `HOW IT REACHED THE LIBRARY: ${ctx.idea.source}`,
      `TYPICAL TIME TO FIRST DOLLAR: ${ctx.idea.timeToFirstDollar}`,
      `TYPICAL UPFRONT COST: ${ctx.idea.upfrontCost}`,
    );
  } else {
    lines.push(
      'NOT IN OUR LIBRARY. This says nothing about demand. Judge the market on the real world.',
    );
  }

  return lines.join('\n');
}

function describePairing(ctx: ScoreContext, idea: z.infer<typeof ideaSchema>): string {
  // Which of the settled three is weakest, worked out here rather than left
  // to the model. Asked to "name the lowest of all five" it reliably named one
  // of its own two, because those are the ones in front of it - so a idea
  // scoring clarity 2 got an interpretation about completion risk at 6.
  const settled: Array<[Dimension, number]> = [
    ['clarity', idea.clarity],
    ['market', idea.market],
    ['speed', idea.speed],
  ];
  const [weakestKey, weakestValue] = settled.reduce((a, b) => (b[1] < a[1] ? b : a));

  const lines = [
    `IDEA: ${ctx.ideaText}`,
    `ALREADY SCORED. clarity ${idea.clarity}/10, market demand ${idea.market}/10, speed to value ${idea.speed}/10.`,
    `WEAKEST SETTLED DIMENSION: ${DIMENSION_LABELS[weakestKey]} at ${weakestValue}/10. ` +
      `Write the interpretation about THIS unless your own fit or risk score comes out below ${weakestValue}.`,
    `NARROWEST USEFUL VERSION: ${idea.narrowest}`,
    `DIFFICULTY OF THE IDEA: ${ctx.idea?.difficulty ?? 'not graded'}`,
  ];

  if (ctx.experienceLevel) {
    lines.push(
      `BUILDER PROFILE: ${EXPERIENCE_LABEL[ctx.experienceLevel]}`,
      `WHAT THAT MEANS: ${EXPERIENCE_BRIEF[ctx.experienceLevel]}`,
    );
  } else {
    lines.push('BUILDER PROFILE: not asked. Score fit for a typical solo builder.');
  }

  lines.push(
    `SKILLS: ${ctx.skills?.length ? ctx.skills.join(', ') : 'not asked'}`,
    `HOURS PER DAY: ${ctx.dailyHours ?? 'not asked'}`,
    `BUDGET: ${ctx.budget ?? 'not asked'}`,
  );

  if (typeof ctx.quitRate === 'number' && ctx.attemptCount && ctx.attemptCount >= 3) {
    lines.push(
      `HISTORICAL QUIT RATE FOR THIS IDEA: ${Math.round(ctx.quitRate * 100)}% across ${ctx.attemptCount} attempts.`,
    );
  } else {
    lines.push('HISTORICAL QUIT RATE FOR THIS IDEA: not enough attempts yet to be meaningful.');
  }

  return lines.join('\n');
}

/**
 * The idea half, memoised on the idea text.
 *
 * Temperature 0 is not determinism: hosted inference still returns a different
 * token now and then, and measured across runs the three idea dimensions moved
 * by a point either way. For a number presented as a score that is corrosive -
 * the same idea has to come back the same. Since this half provably depends on
 * nothing but the idea text, memoising it makes that exactly true, and halves
 * the model calls when a library idea is scored repeatedly.
 *
 * Bounded and process-local: a warm cache is a nicety, not a correctness
 * requirement, so there is nothing to invalidate and nothing to persist.
 */
const IDEA_CACHE = new Map<string, z.infer<typeof ideaSchema>>();
const IDEA_CACHE_MAX = 500;

function cacheKey(ctx: ScoreContext): string {
  return `${ctx.idea?.name ?? ''}|${ctx.ideaText.trim().toLowerCase().replace(/\s+/g, ' ')}`;
}

function rememberIdea(key: string, value: z.infer<typeof ideaSchema>) {
  if (IDEA_CACHE.size >= IDEA_CACHE_MAX) {
    const oldest = IDEA_CACHE.keys().next().value;
    if (oldest !== undefined) IDEA_CACHE.delete(oldest);
  }
  IDEA_CACHE.set(key, value);
}

export async function scoreIdea(ctx: ScoreContext): Promise<ScoreResult> {
  const key = cacheKey(ctx);
  const cached = IDEA_CACHE.get(key);

  const idea = cached ?? (await chatJson(
    {
      model: env.scoringModel,
      system: IDEA_SYSTEM,
      user: describeIdea(ctx),
      maxTokens: 400,
      // Zero. This is a rubric, not a creative task: the same idea scored
      // twice must not come back a band apart, or the number means nothing.
      temperature: 0,
      timeoutMs: 20_000,
    },
    (value) => ideaSchema.safeParse(value).data ?? null,
  ));

  // Without the idea half there is nothing to pair against, so fall all the
  // way back rather than guessing three of the five.
  if (!idea) return heuristicScore(ctx);
  if (!cached) rememberIdea(key, idea);

  const pairing = await chatJson(
    {
      model: env.scoringModel,
      system: FIT_SYSTEM,
      user: describePairing(ctx, idea),
      maxTokens: 600,
      temperature: 0,
      timeoutMs: 20_000,
    },
    (value) => {
      const result = fitSchema.safeParse(value);
      if (!result.success) return null;
      if (!checkLanguage(result.data.interpretation).ok) return null;
      return result.data;
    },
  );

  // The idea half survived, so keep it and take fit/risk from the heuristic
  // rather than throwing away a good half of the answer.
  if (!pairing) {
    const fallback = heuristicScore(ctx);
    const scores: Scores = {
      clarity: Math.round(idea.clarity),
      market: Math.round(idea.market),
      speed: Math.round(idea.speed),
      fit: fallback.scores.fit,
      risk: fallback.scores.risk,
    };
    const total = totalOf(scores);
    const weakest = DIMENSIONS.reduce((worst, key) => (scores[key] < scores[worst] ? key : worst));

    return {
      scores,
      total,
      interpretation:
        `Idea dimensions scored with the model; fit and completion risk estimated from rules. ` +
        `${bandSentence(total)} The weakest dimension is ${DIMENSION_LABELS[weakest].toLowerCase()} ` +
        `at ${scores[weakest]}/10, which is where this is most likely to come apart. ` +
        `The plan will be built around that either way.`,
      warnings: DIMENSIONS.filter((key) => scores[key] < WARN_THRESHOLD).map((key) => ({
        dimension: key,
        concern: `${DIMENSION_LABELS[key]} scored ${scores[key]}/10.`,
        suggestion: HEURISTIC_SUGGESTIONS[key],
      })),
      source: 'partial',
      biggestUnknown: null,
      firstMove: null,
    };
  }

  const scores: Scores = {
    clarity: Math.round(idea.clarity),
    market: Math.round(idea.market),
    speed: Math.round(idea.speed),
    fit: Math.round(pairing.fit),
    risk: Math.round(pairing.risk),
  };

  return {
    scores,
    total: totalOf(scores),
    interpretation: pairing.interpretation.trim(),
    // Trust the dimension scores over the model's own warning list.
    warnings: pairing.warnings.filter((w) => scores[w.dimension] < WARN_THRESHOLD),
    source: 'model',
    biggestUnknown: pairing.biggestUnknown ?? null,
    firstMove: pairing.firstMove ?? null,
  };
}

export function totalOf(scores: Scores): number {
  return DIMENSIONS.reduce((sum, key) => sum + scores[key], 0);
}

// ---------------------------------------------------------------------------
// Heuristic fallback
// ---------------------------------------------------------------------------

const VAGUE = /\b(something|somehow|maybe|kind of|sort of|stuff|etc|various|a bunch)\b/i;
const CONCRETE = /\b(\d+|landing page|newsletter|app|api|dashboard|template|course|store|prototype|mvp|extension|plugin|agency|service)\b/i;
const MULTI_PART = /\b(and then|also|plus|as well as|after that|eventually)\b/i;
/** Categories where somebody is demonstrably already paying somebody else. */
const PROVEN_MARKET =
  /\b(agency|freelanc|consult|template|course|newsletter|saas|plugin|extension|store|ecommerce|bookkeep|invoice|resume|portfolio|directory)\b/i;

/**
 * Runs when the model is unavailable. Deliberately conservative: it never
 * hands out a top score it cannot justify, and it says so in the text.
 *
 * It follows the same rubric as the prompt, which matters most for the two
 * places the old version was simply wrong: it no longer treats "not in our
 * library" as evidence of no demand, and fit peaks in the middle rather than
 * rising with experience.
 */
export function heuristicScore(ctx: ScoreContext): ScoreResult {
  const text = ctx.ideaText.trim();
  const words = text.split(/\s+/).length;

  let clarity = 5;
  if (CONCRETE.test(text)) clarity += 2;
  if (words >= 25) clarity += 1;
  if (VAGUE.test(text)) clarity -= 3;
  if (words < 8) clarity -= 2;

  // Fit is a calibration: it peaks when the idea's difficulty sits just above
  // the builder, and drops at both ends. The old version added points for
  // being advanced, which scored an expert on a trivial idea as a great fit.
  const demand = DIFFICULTY_RANK[ctx.idea?.difficulty ?? 'INTERMEDIATE'] ?? 2;
  const capability = ctx.experienceLevel ? CAPABILITY_RANK[ctx.experienceLevel] : 2;
  const gap = demand - capability;
  let fit = gap === 1 ? 9 : gap === 0 ? 8 : gap === 2 ? 5 : gap >= 3 ? 2 : gap === -1 ? 6 : 4;
  if ((ctx.dailyHours ?? 0) >= 3) fit += 1;
  if ((ctx.dailyHours ?? 0) === 1 && demand >= 3) fit -= 2;

  // Demand is a property of the world, not of our library. Being in the
  // library is a bonus signal on top.
  let market = PROVEN_MARKET.test(text) ? 7 : 5;
  if (ctx.idea) market += 1;
  if (VAGUE.test(text)) market -= 1;

  let speed = 5;
  if (ctx.idea?.timeToFirstDollar === 'UNDER_1_WEEK') speed += 3;
  if (ctx.idea?.timeToFirstDollar === 'ONE_TO_2_WEEKS') speed += 2;
  if (ctx.idea?.timeToFirstDollar === 'ONE_MONTH_PLUS') speed -= 2;
  if (MULTI_PART.test(text)) speed -= 2;

  let risk = 6;
  if (typeof ctx.quitRate === 'number' && (ctx.attemptCount ?? 0) >= 3) {
    risk = Math.round(10 - ctx.quitRate * 8);
  }
  if (gap >= 2) risk -= 2;
  if ((ctx.dailyHours ?? 0) <= 1) risk -= 1;

  const scores: Scores = {
    clarity: clamp(clarity),
    fit: clamp(fit),
    market: clamp(market),
    speed: clamp(speed),
    risk: clamp(risk),
  };

  const total = totalOf(scores);
  const weakest = DIMENSIONS.reduce((worst, key) => (scores[key] < scores[worst] ? key : worst));

  return {
    scores,
    total,
    interpretation:
      `Scored without the model, so treat this as a rough read rather than a verdict. ` +
      `${bandSentence(total)} The weakest dimension is ${DIMENSION_LABELS[weakest].toLowerCase()} ` +
      `at ${scores[weakest]}/10, which is where this is most likely to come apart. ` +
      `The plan will be built around that either way.`,
    warnings: DIMENSIONS.filter((key) => scores[key] < WARN_THRESHOLD).map((key) => ({
      dimension: key,
      concern: `${DIMENSION_LABELS[key]} scored ${scores[key]}/10.`,
      suggestion: HEURISTIC_SUGGESTIONS[key],
    })),
    source: 'heuristic',
    // No model ran, so the commitment score falls back to its own defaults,
    // which are keyed off the weakest axis and are never invented.
    biggestUnknown: null,
    firstMove: null,
  };
}

/** How much the idea demands. */
const DIFFICULTY_RANK: Record<string, number> = {
  BEGINNER: 1,
  INTERMEDIATE: 2,
  ADVANCED: 3,
};

/**
 * What the builder brings. NO_CODE_AI sits alongside BEGINNER rather than
 * below it: different shape, not less of it.
 */
const CAPABILITY_RANK: Record<ExperienceLevel, number> = {
  NO_CODE_AI: 1,
  BEGINNER: 1,
  INTERMEDIATE: 2,
  ADVANCED: 3,
};

const HEURISTIC_SUGGESTIONS: Record<Dimension, string> = {
  clarity: 'Name one concrete deliverable and how many of them the first version contains.',
  fit: 'Move the first sprint one step toward what is already familiar, and keep the harder version for the second.',
  market: 'Name one company already charging for something like this, and one person who would pay you.',
  speed: 'Cut to the single slice that could be usable inside the sprint window.',
  risk: 'Pick the version that finishes without needing anyone else to reply.',
};

function clamp(value: number): number {
  return Math.max(1, Math.min(10, Math.round(value)));
}

/** The four interpretation bands. */
export function bandSentence(total: number): string {
  if (total >= 40) return 'Strong fit on the numbers.';
  if (total >= 30) return 'Decent fit, with real gaps.';
  if (total >= 20) return 'Risky. This one needs a narrower scope to survive.';
  return 'The numbers say pick something else. The choice is still yours.';
}

export function band(total: number): 'strong' | 'decent' | 'risky' | 'poor' {
  if (total >= 40) return 'strong';
  if (total >= 30) return 'decent';
  if (total >= 20) return 'risky';
  return 'poor';
}
