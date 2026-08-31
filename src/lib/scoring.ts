import { z } from 'zod';
import type { Budget, Difficulty, IdeaLibrary } from '@prisma/client';
import { chatJson } from './openai';
import { env } from './env';
import { BASE_CONTRACT, checkLanguage } from './tone';

/**
 * L1 scoring, v2.1.
 *
 * Five dimensions, each 1-10. Unlike v1 these are all about whether this
 * person can finish this thing, not about how the idea makes them feel.
 */

export const DIMENSIONS = ['clarity', 'fit', 'market', 'speed', 'risk'] as const;
export type Dimension = (typeof DIMENSIONS)[number];
export type Scores = Record<Dimension, number>;

export const DIMENSION_LABELS: Record<Dimension, string> = {
  clarity: 'Clarity',
  fit: 'User-idea fit',
  market: 'Market validation',
  speed: 'Speed to value',
  risk: 'Completion risk',
};

export const DIMENSION_HELP: Record<Dimension, string> = {
  clarity: 'Can this be broken into concrete daily tasks with clear deliverables?',
  fit: 'Does this match your skills, hours and budget?',
  market: 'Is there evidence people want this?',
  speed: 'Can you get something usable or monetisable inside the sprint?',
  risk: 'How likely are you to finish, given the difficulty and the quit data?',
};

/** Higher is better on every axis, including risk (10 = least likely to quit). */
export const WARN_THRESHOLD = 4;

export type ScoreContext = {
  ideaText: string;
  idea?: Pick<
    IdeaLibrary,
    'name' | 'description' | 'category' | 'difficulty' | 'source' | 'timeToFirstDollar' | 'upfrontCost'
  > | null;
  skills?: string[];
  dailyHours?: number | null;
  budget?: Budget | null;
  experienceLevel?: Difficulty | null;
  /** Observed quit rate for this library idea, 0-1. Omitted for custom ideas. */
  quitRate?: number | null;
  attemptCount?: number;
};

export type ScoreResult = {
  scores: Scores;
  total: number;
  interpretation: string;
  warnings: Array<{ dimension: Dimension; concern: string; suggestion: string }>;
  source: 'model' | 'heuristic';
};

const responseSchema = z.object({
  clarity: z.number().min(1).max(10),
  fit: z.number().min(1).max(10),
  market: z.number().min(1).max(10),
  speed: z.number().min(1).max(10),
  risk: z.number().min(1).max(10),
  interpretation: z.string().min(40).max(1200),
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

const SYSTEM = `${BASE_CONTRACT}

You are the idea evaluator. Score the idea on five dimensions, 1-10 each.

1. CLARITY - can this be broken into concrete daily tasks with clear deliverables?
2. USER-IDEA FIT - does it match the stated skills, hours per day and budget?
3. MARKET VALIDATION - is there evidence people want this? Pre-validated library ideas start high; an unvalidated custom idea does not.
4. SPEED TO VALUE - can they get something usable or monetisable inside the sprint window?
5. COMPLETION RISK - how likely are they to finish? 10 means very likely to finish, 1 means very likely to quit. Weigh difficulty against their stated experience, and weigh the historical quit rate if one is supplied.

Rules:
- Be honest, not encouraging. A 2 is a 2. Do not cluster everything at 6-8.
- The interpretation must reference this specific idea and this specific user's context. Generic advice is a failure.
- Quote the real quit rate if one is given. Never invent one.
- Add a warning object for every dimension scoring below 4, naming the concrete concern and one concrete suggestion. No warnings for dimensions at 4 or above.
- One paragraph, 60-120 words. No headings, no lists, no exclamation marks.

Return JSON: {clarity, fit, market, speed, risk, interpretation, warnings:[{dimension, concern, suggestion}]}`;

function buildUserPrompt(ctx: ScoreContext): string {
  const lines = [`IDEA: ${ctx.ideaText}`];

  if (ctx.idea) {
    lines.push(
      `LIBRARY IDEA: ${ctx.idea.name} — ${ctx.idea.description}`,
      `CATEGORY: ${ctx.idea.category}`,
      `DIFFICULTY: ${ctx.idea.difficulty}`,
      `VALIDATED BY: ${ctx.idea.source}`,
      `TIME TO FIRST DOLLAR: ${ctx.idea.timeToFirstDollar}`,
      `UPFRONT COST: ${ctx.idea.upfrontCost}`,
    );
  } else {
    lines.push('LIBRARY IDEA: none — this is the user\'s own idea, not pre-validated.');
  }

  lines.push(
    `USER SKILLS: ${ctx.skills?.length ? ctx.skills.join(', ') : 'not stated'}`,
    `HOURS PER DAY: ${ctx.dailyHours ?? 'not stated'}`,
    `BUDGET: ${ctx.budget ?? 'not stated'}`,
    `EXPERIENCE WITH THIS KIND OF WORK: ${ctx.experienceLevel ?? 'not stated'}`,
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

export async function scoreIdea(ctx: ScoreContext): Promise<ScoreResult> {
  const parsed = await chatJson(
    {
      model: env.scoringModel,
      system: SYSTEM,
      user: buildUserPrompt(ctx),
      maxTokens: 700,
      temperature: 0.3,
      timeoutMs: 20_000,
    },
    (value) => {
      const result = responseSchema.safeParse(value);
      if (!result.success) return null;
      if (!checkLanguage(result.data.interpretation).ok) return null;
      return result.data;
    },
  );

  if (!parsed) return heuristicScore(ctx);

  const scores: Scores = {
    clarity: Math.round(parsed.clarity),
    fit: Math.round(parsed.fit),
    market: Math.round(parsed.market),
    speed: Math.round(parsed.speed),
    risk: Math.round(parsed.risk),
  };

  return {
    scores,
    total: totalOf(scores),
    interpretation: parsed.interpretation.trim(),
    // Trust the dimension scores over the model's own warning list.
    warnings: parsed.warnings.filter((w) => scores[w.dimension] < WARN_THRESHOLD),
    source: 'model',
  };
}

export function totalOf(scores: Scores): number {
  return DIMENSIONS.reduce((sum, key) => sum + scores[key], 0);
}

// ---------------------------------------------------------------------------
// Heuristic fallback
// ---------------------------------------------------------------------------

const VAGUE = /\b(something|somehow|maybe|kind of|sort of|stuff|etc|various|a bunch)\b/i;
const CONCRETE = /\b(\d+|landing page|newsletter|app|api|dashboard|template|course|store|prototype|mvp)\b/i;
const MULTI_PART = /\b(and then|also|plus|as well as|after that|eventually)\b/i;

/**
 * Runs when the model is unavailable. Deliberately conservative: it never
 * hands out a top score it cannot justify, and it says so in the text.
 */
export function heuristicScore(ctx: ScoreContext): ScoreResult {
  const text = ctx.ideaText.trim();
  const words = text.split(/\s+/).length;

  let clarity = 5;
  if (CONCRETE.test(text)) clarity += 2;
  if (words >= 25) clarity += 1;
  if (VAGUE.test(text)) clarity -= 3;
  if (words < 8) clarity -= 2;

  let fit = 5;
  if (ctx.skills?.length) fit += 1;
  if ((ctx.dailyHours ?? 0) >= 3) fit += 1;
  if (ctx.experienceLevel === 'ADVANCED') fit += 2;
  if (ctx.experienceLevel === 'BEGINNER') fit -= 1;
  if (ctx.idea?.difficulty === 'ADVANCED' && ctx.experienceLevel === 'BEGINNER') fit -= 3;

  // A library idea carries external validation; a custom one does not.
  const market = ctx.idea ? 8 : 4;

  let speed = 5;
  if (ctx.idea?.timeToFirstDollar === 'UNDER_1_WEEK') speed += 3;
  if (ctx.idea?.timeToFirstDollar === 'ONE_TO_2_WEEKS') speed += 2;
  if (ctx.idea?.timeToFirstDollar === 'ONE_MONTH_PLUS') speed -= 2;
  if (MULTI_PART.test(text)) speed -= 2;

  let risk = 6;
  if (typeof ctx.quitRate === 'number' && (ctx.attemptCount ?? 0) >= 3) {
    risk = Math.round(10 - ctx.quitRate * 8);
  }
  if (ctx.idea?.difficulty === 'ADVANCED' && ctx.experienceLevel === 'BEGINNER') risk -= 2;
  if ((ctx.dailyHours ?? 0) <= 1) risk -= 1;

  const scores: Scores = {
    clarity: clamp(clarity),
    fit: clamp(fit),
    market: clamp(market),
    speed: clamp(speed),
    risk: clamp(risk),
  };

  const total = totalOf(scores);
  const weakest = DIMENSIONS.reduce((worst, key) =>
    scores[key] < scores[worst] ? key : worst,
  );

  return {
    scores,
    total,
    interpretation:
      `Scored without the model, so treat this as a rough read rather than a verdict. ` +
      `${bandSentence(total)} The weakest dimension is ${DIMENSION_LABELS[weakest].toLowerCase()} ` +
      `at ${scores[weakest]}/10, which is where this is most likely to come apart. ` +
      `Your plan will be built around that either way.`,
    warnings: DIMENSIONS.filter((key) => scores[key] < WARN_THRESHOLD).map((key) => ({
      dimension: key,
      concern: `${DIMENSION_LABELS[key]} scored ${scores[key]}/10.`,
      suggestion: HEURISTIC_SUGGESTIONS[key],
    })),
    source: 'heuristic',
  };
}

const HEURISTIC_SUGGESTIONS: Record<Dimension, string> = {
  clarity: 'Rewrite the idea naming one concrete deliverable and the number of things it contains.',
  fit: 'Either pick something closer to skills you already have, or budget more hours per day.',
  market: 'Find one existing product or one person already paying for something like this before you start.',
  speed: 'Cut the scope to the single piece that could be usable inside the sprint window.',
  risk: 'Pick a simpler idea for the first sprint. Finishing something small beats abandoning something large.',
};

function clamp(value: number): number {
  return Math.max(1, Math.min(10, Math.round(value)));
}

/** The four interpretation bands from the spec. */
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
