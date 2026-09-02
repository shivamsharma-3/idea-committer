import { z } from 'zod';
import { Pace, Phase, ToolChoice, type Budget, type IdeaLibrary } from '@prisma/client';
import { chatJson } from './openai';
import { readChecks, type Check } from './verify';
import { env } from './env';
import { BASE_CONTRACT } from './tone';
import { avoidsCode, EXPERIENCE_BRIEF, EXPERIENCE_LABEL, type ExperienceLevel } from './experience';
import {
  MAX_SPRINT_DAYS,
  MAX_TASKS,
  MIN_SPRINT_DAYS,
  MIN_TASKS,
  PHASE_LABEL,
  phaseForIndex,
} from './phases';

/**
 * Plan generation. The single most important model call in the product:
 * everything the user sees for the next 14-45 days comes out of it.
 *
 * It runs in two stages rather than one, for a reason that is not stylistic.
 * A 30-task plan with full descriptions, tools and resources is roughly 18k
 * tokens of output, and free inference tiers cap a single request well below
 * that (Groq's is 8k tokens per minute, request included). One call cannot
 * physically produce this plan on a free tier, and on a paid tier it produces
 * a worse one - the model spreads a fixed attention budget across fifty tasks
 * and the later ones degrade into filler.
 *
 * So:
 *   Stage 1 decides duration, task count, and a one-line title per day.
 *   Stage 2 expands those titles into full tasks, a handful at a time, each
 *           batch seeing the surrounding titles so it does not repeat work or
 *           reference something that has not been built yet.
 *
 * Two things stay in code rather than in the prompt: phase assignment, which
 * is derived from position, and the task-count and duration bounds. A model
 * left to decide phases puts marketing in the Grind.
 */

export type PlanInput = {
  ideaText: string;
  commitment: string;
  idea?: Pick<IdeaLibrary, 'name' | 'description' | 'category' | 'difficulty' | 'requiredSkills'> | null;
  skills: string[];
  dailyHours: number | null;
  budget: Budget | null;
  pace: Exclude<Pace, 'AI_RECOMMENDED'>;
  /**
   * How they build. Changes which tools the plan may reach for - most sharply
   * for NO_CODE_AI, where a task whose only route is hand-written code is not
   * a hard task but an impossible one.
   */
  experienceLevel?: ExperienceLevel | null;
};

export type GeneratedTask = {
  dayNumber: number;
  phase: Phase;
  taskTitle: string;
  taskDescription: string;
  deliverable: string;
  toolFree: string | null;
  toolFreeUrl: string | null;
  toolPaid: string | null;
  toolPaidUrl: string | null;
  aiRecommended: ToolChoice | null;
  aiRecommendationReason: string | null;
  resources: Array<{ title: string; url: string; description: string }>;
  /** Machine-runnable assertions about the deliverable. See lib/verify.ts. */
  checks: Check[];
  estimatedHours: number;
};

export type GeneratedPlan = {
  totalDays: number;
  totalTasks: number;
  rationale: string;
  tasks: GeneratedTask[];
  source: 'model' | 'partial' | 'fallback';
  /** Days the expander failed on. Non-empty means `source` is 'partial'. */
  degradedDays: number[];
};

/**
 * How many tasks one expansion call writes.
 *
 * Sized against a token ALLOWANCE as much as against quality. Providers bill
 * the reserved budget, and every call re-sends the system prompt, the builder
 * profile and the outline context - so eight small batches pay that overhead
 * eight times. Groq's free tier is 200,000 tokens per DAY for the whole
 * product, shared with research and scoring, and at five per batch a single
 * 38-day plan spent a quarter of it.
 *
 * Seven is the compromise, not the maximum. Larger batches spread a fixed
 * attention budget across more tasks and the later ones degrade into filler,
 * which is the exact failure this two-stage design exists to avoid.
 */
const BATCH_SIZE = 7;

const PACE_GUIDE: Record<Exclude<Pace, 'AI_RECOMMENDED'>, string> = {
  SLOW: '1-2 hours per day. Smaller tasks, more of them, more hand-holding in each description. Lean towards the longer end of the duration range.',
  MODERATE: '3-4 hours per day. Balanced task size with clear milestones. Mid-range duration.',
  FAST: '5+ hours per day. Larger tasks, less hand-holding, assumes competence. Lean towards the shorter end of the duration range.',
};

function describeInput(input: PlanInput): string {
  const builder = input.experienceLevel
    ? [
        `BUILDER PROFILE: ${EXPERIENCE_LABEL[input.experienceLevel]}`,
        `WHAT THAT MEANS: ${EXPERIENCE_BRIEF[input.experienceLevel]}`,
        ...(avoidsCode(input.experienceLevel)
          ? [
              'HARD CONSTRAINT: every task must be completable without writing code by hand. ' +
                'Name the AI or no-code tool that does it. A task that can only be done in an ' +
                'editor is not a stretch for this person, it is a dead end.',
            ]
          : []),
      ]
    : ['BUILDER PROFILE: not stated. Assume a typical solo builder.'];

  return [
    `IDEA: ${input.ideaText}`,
    input.idea
      ? `LIBRARY IDEA: ${input.idea.name} - ${input.idea.description} (category ${input.idea.category}, difficulty ${input.idea.difficulty})`
      : 'LIBRARY IDEA: none, this is their own idea.',
    `THEIR COMMITMENT: ${input.commitment}`,
    `SKILLS: ${input.skills.length ? input.skills.join(', ') : 'not stated'}`,
    `HOURS PER DAY: ${input.dailyHours ?? 'not stated'}`,
    `BUDGET: ${input.budget ?? 'not stated'}`,
    `PACE: ${input.pace} - ${PACE_GUIDE[input.pace]}`,
  ].join('\n');
}

// ---------------------------------------------------------------------------
// Stage 1: the outline
// ---------------------------------------------------------------------------

const outlineSchema = z.object({
  totalDays: z.number().int().min(MIN_SPRINT_DAYS).max(MAX_SPRINT_DAYS),
  rationale: z.string().min(20).max(800),
  titles: z.array(z.string().min(3).max(140)).min(MIN_TASKS).max(MAX_TASKS),
});

const OUTLINE_SYSTEM = `${BASE_CONTRACT}

You are the execution planner. Produce only the SKELETON of a plan: how long it runs, and a one-line title for each day. Another pass writes the detail.

RULES
- Between ${MIN_TASKS} and ${MAX_TASKS} titles, one per working day, in strict execution order.
- Choose a duration between ${MIN_SPRINT_DAYS} and ${MAX_SPRINT_DAYS} days from the real complexity of this idea. Do not default to 30.
- Order is everything, because phases are assigned by position:
  * First 10% of titles: tiny, high-value, visibly finished within an hour.
  * Next 20%: real development, multi-step, moderate.
  * Next 45%: the hardest work. Complex features, real problem-solving.
  * Final 25%: ACQUISITION ONLY. No building, no polish, no refactoring.
- Days 1-15 must not require a domain or any paid platform. Put a domain purchase around day 15-20.
- The final 25% must include a Product Hunt launch, at least two named-community posts, a cold outreach task, and an SEO basics task.
- Each title names a concrete action and its object. "Build the thing" is a failure. "Wire the Stripe checkout to the pricing page" is correct.
- No numbering, no "Day 4:" prefixes.

Return JSON: {totalDays, rationale, titles:[...]}`;

// ---------------------------------------------------------------------------
// Stage 2: expansion
// ---------------------------------------------------------------------------

/**
 * Resources come back in whichever shape the model felt like: an object, a
 * bare URL string, or "Notion API docs - https://...". Every one of those is
 * a usable link, and rejecting the batch over its packaging would throw away
 * four otherwise-good tasks. So normalise instead of validating strictly.
 */
const resourceSchema = z.preprocess(
  (value) => {
    if (typeof value !== 'string') return value;
    const url = value.match(/https?:\/\/\S+/)?.[0] ?? '';
    const title = value.replace(url, '').replace(/[\s\-–—:|,]+$/, '').trim();
    return { title: title || url || 'Reference', url, description: '' };
  },
  z.object({
    title: z.string().min(1).max(200).catch('Reference'),
    url: z.string().max(500),
    description: z.string().max(300).catch('').default(''),
  }),
);

const taskSchema = z.object({
  taskTitle: z.string().min(3).max(140),
  taskDescription: z.string().min(20).max(2000),
  deliverable: z.string().min(10).max(500),
  toolFree: z.string().max(120).nullish(),
  toolFreeUrl: z.string().max(400).nullish(),
  toolPaid: z.string().max(120).nullish(),
  toolPaidUrl: z.string().max(400).nullish(),
  aiRecommended: z.enum(['FREE', 'PAID']).nullish(),
  aiRecommendationReason: z.string().max(400).nullish(),
  // A malformed resource list must never cost us the task it belongs to.
  resources: z.array(resourceSchema).max(4).catch([]).default([]),
  /*
   * Machine-runnable assertions. Parsed loosely and never allowed to fail the
   * task: a day with no checks simply falls back to model review, which is
   * exactly what happened before checks existed. Losing a whole day's plan
   * over a malformed assertion would trade a small win for a large loss.
   */
  checks: z.array(z.unknown()).max(10).catch([]).default([]),
  estimatedHours: z.number().min(0.25).max(12).catch(2),
});

const batchSchema = z.object({ tasks: z.array(taskSchema).min(1).max(BATCH_SIZE) });

const EXPAND_SYSTEM = `${BASE_CONTRACT}

You expand outline titles into full, executable tasks. You are given the whole outline for context and a window of titles to write. Write ONLY the window, in order, one object per title.

EVERY TASK NEEDS
- taskTitle: keep the given title, lightly tidied.
- taskDescription: step-by-step instructions someone could follow without asking a question. Name the exact screens, menu items, files or commands. Number the steps "1. ", "2. " and so on. PLAIN TEXT ONLY - no markdown, no asterisks for emphasis, no backticks, no headings. It is rendered as prose and as an email, and the markup shows up literally in both.
- deliverable: what "done" looks like, written so a reviewer can check it against a screenshot or a URL. Must be objectively verifiable. "Landing page looks good" is a failure. "Landing page live at a public URL with a working email capture form that stores submissions" is correct.
- toolFree + toolFreeUrl: a genuinely free option.
- toolPaid + toolPaidUrl: a paid option, or null when free is genuinely sufficient.
- aiRecommended (FREE or PAID) + aiRecommendationReason: one sentence, referencing their stated budget.
- resources: 2-3 links specific to this exact task and tool, each an OBJECT of the form {"title":"...","url":"https://...","description":"..."}. Never a bare string. Official documentation pages. Never invent a URL; prefer a well-known root docs URL over a guessed deep link.
- estimatedHours: realistic for their stated pace.
- checks: assertions a PROGRAM can test against the proof, with no human or AI judgement. This is the most important field after the deliverable.

CHECKS
Write the deliverable first, then ask: what could a script confirm about it? Aim for two or three. Use only these, exactly:
  {"type":"url_resolves"}                            the link is live
  {"type":"text_present","value":"..."}              this text appears on the page
  {"type":"html_contains","value":"..."}             this markup appears in the source
  {"type":"form_present"}                            a form or email input exists
  {"type":"link_present","value":"stripe.com"}       a link containing this exists
  {"type":"image_present","value":"..."}             an image exists (value optional)
  {"type":"github_repo","value":"owner/repo"}        this public repo exists
  {"type":"min_words","count":150}                   written proof of this length

Rules that matter:
- Only assert what the deliverable ACTUALLY REQUIRES. An assertion the deliverable does not demand rejects honest work.
- text_present must quote something the person controls and will genuinely put on the page - a product name, a headline you specified in the description. Never a generic word.
- NEVER let checks change what the day is about. If the honest deliverable is "300 cold emails sent" or "15 calls booked", it has no machine check: return [] and let a human describe it. Bending a sales day into a website day so that it can be checked ruins the plan.
- A day whose deliverable is offline - a call, a conversation, a signed client - should have checks: [] or at most min_words. That is correct, not a failure.

Return an empty array whenever nothing honest can be asserted.

CONSTRAINTS
- Respect the budget. If it is ZERO, every recommendation is FREE and no task requires a purchase except the domain.
- Acquisition tasks must be specific enough to execute without thinking. "Post on Reddit" is a failure. "Post in r/freelance titled 'I built X to fix Y, here is what it cost me' with a screenshot of the dashboard" is correct.
- Do not re-do work an earlier title already covers.

Return JSON: {tasks:[...]}`;

function safeUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.toString();
  } catch {
    return null;
  }
}

function toGenerated(
  raw: z.infer<typeof taskSchema>,
  index: number,
  total: number,
): GeneratedTask {
  return {
    dayNumber: index + 1,
    phase: phaseForIndex(index, total),
    taskTitle: raw.taskTitle.trim(),
    taskDescription: raw.taskDescription.trim(),
    deliverable: raw.deliverable.trim(),
    toolFree: raw.toolFree ?? null,
    toolFreeUrl: safeUrl(raw.toolFreeUrl),
    toolPaid: raw.toolPaid ?? null,
    toolPaidUrl: safeUrl(raw.toolPaidUrl),
    aiRecommended:
      raw.aiRecommended === 'PAID'
        ? ToolChoice.PAID
        : raw.aiRecommended === 'FREE'
          ? ToolChoice.FREE
          : null,
    aiRecommendationReason: raw.aiRecommendationReason ?? null,
    resources: raw.resources
      .map((r) => ({ ...r, url: safeUrl(r.url) ?? '' }))
      .filter((r) => r.url.length > 0),
    checks: readChecks(raw.checks),
    estimatedHours: raw.estimatedHours,
  };
}

/** A task built from its title alone, when the expander could not be reached. */
function stubTask(title: string, index: number, total: number, hours: number): GeneratedTask {
  return {
    dayNumber: index + 1,
    phase: phaseForIndex(index, total),
    taskTitle: title,
    taskDescription:
      'The detail for this day could not be generated. Work from the title and submit whatever evidences it. You can regenerate the plan from your dashboard.',
    deliverable: `Evidence that this is done: ${title}`,
    toolFree: null,
    toolFreeUrl: null,
    toolPaid: null,
    toolPaidUrl: null,
    aiRecommended: null,
    aiRecommendationReason: null,
    resources: [],
    // A stub has no verifiable claim to make, so it asserts nothing and its
    // proof goes to the model, exactly as it did before checks existed.
    checks: [],
    estimatedHours: hours,
  };
}

export type PlanProgress = {
  stage: 'outline' | 'expanding' | 'repairing' | 'done';
  completed: number;
  total: number;
};

/**
 * Free tiers meter tokens per minute, so batches are paced rather than fired
 * in parallel. Configurable because a paid tier should not wait.
 */
async function pace(): Promise<void> {
  const ms = env.planBatchDelayMs;
  if (ms > 0) await new Promise((resolve) => setTimeout(resolve, ms));
}

/** Stage 1's output, held between invocations while stage 2 runs in chunks. */
export type PlanOutline = {
  totalDays: number;
  rationale: string;
  titles: string[];
};

/**
 * Stage 1 on its own.
 *
 * Split out because the whole two-stage run does not fit in one serverless
 * invocation. A 30-task plan is an outline call plus six paced expansion
 * batches, which lands within a few seconds of the 300s ceiling and then dies
 * having written nothing at all - no plan, no error, no way to tell the
 * difference between "still working" and "gone". Callers that can span
 * invocations run this once, persist the result, and drive `expandRange`
 * until the plan is full.
 *
 * Returns null when the model could not produce a usable skeleton. There is no
 * partial outline worth keeping.
 */
export async function planOutline(input: PlanInput): Promise<PlanOutline | null> {
  const outline = await chatJson(
    {
      model: env.summaryModel,
      system: OUTLINE_SYSTEM,
      user: describeInput(input),
      maxTokens: 2_600,
      temperature: 0.4,
      timeoutMs: 90_000,
    },
    (value) => {
      const result = outlineSchema.safeParse(value);
      return result.success ? result.data : null;
    },
  );

  if (!outline) return null;

  return {
    // One task per day, so the sprint cannot be shorter than its task count.
    totalDays: Math.max(outline.totalDays, outline.titles.length),
    rationale: outline.rationale.trim(),
    titles: outline.titles,
  };
}

/**
 * The surrounding outline a batch needs in order to fit into it.
 *
 * A window, not the whole plan. The point of this context is that a batch does
 * not repeat earlier work or reference something not built yet, and the days
 * it could get that wrong about are the ones nearby: day 30 does not need to
 * see day 3 spelled out. Sending all 45 titles to every batch spent several
 * hundred tokens a call on context the model was not using - which matters
 * because the reserved budget is what gets billed.
 */
function contoursOf(titles: string[], from: number, to: number): string {
  const total = titles.length;
  const start = Math.max(0, from - 6);
  const end = Math.min(total, to + 6);

  const lines = titles
    .slice(start, end)
    .map(
      (title, i) =>
        `${start + i + 1}. [${PHASE_LABEL[phaseForIndex(start + i, total)]}] ${title}`,
    );

  if (start > 0) lines.unshift(`(days 1-${start} come before this)`);
  if (end < total) lines.push(`(days ${end + 1}-${total} come after this)`);

  return lines.join('\n');
}

/**
 * Expands one window of the outline into full tasks.
 *
 * `startIndex` is zero-based. Days the model fails on come back as stubs
 * rather than as gaps, and are reported in `degraded` so the caller can decide
 * between retrying them and accepting the stub. A rate limit is the common
 * cause and it is temporary, so retrying is usually right - a stub reads
 * "Evidence that this is done: <title>", which is filler, and thirty of those
 * is not a plan.
 */
export async function expandRange(
  input: PlanInput,
  outline: PlanOutline,
  startIndex: number,
  count: number,
): Promise<{ tasks: GeneratedTask[]; degraded: number[] }> {
  const total = outline.titles.length;
  const end = Math.min(startIndex + count, total);
  const window = outline.titles.slice(startIndex, end);
  const defaultHours = input.pace === 'FAST' ? 4 : input.pace === 'MODERATE' ? 3 : 1.5;

  const batch = await chatJson(
    {
      model: env.summaryModel,
      system: EXPAND_SYSTEM,
      user: [
        describeInput(input),
        `\nSPRINT LENGTH: ${outline.totalDays} days, ${total} tasks.`,
        `\nSURROUNDING OUTLINE FOR CONTEXT:\n${contoursOf(outline.titles, startIndex, end)}`,
        `\nWRITE ONLY DAYS ${startIndex + 1} TO ${end}, IN ORDER:`,
        window.map((t, i) => `${startIndex + i + 1}. ${t}`).join('\n'),
      ].join('\n'),
      // Seven tasks of JSON is about 2,200 tokens in practice. The headroom is
      // trimmed from the 2,000 default because this output has a
      // well-understood size, and the reservation is what gets billed.
      maxTokens: 3_400,
      reasoningHeadroom: 1_000,
      temperature: 0.4,
      timeoutMs: 90_000,
    },
    (value) => {
      const result = batchSchema.safeParse(value);
      return result.success ? result.data : null;
    },
  );

  const tasks: GeneratedTask[] = [];
  const degraded: number[] = [];

  for (let i = 0; i < window.length; i += 1) {
    const index = startIndex + i;
    const raw = batch?.tasks[i];
    if (raw) {
      tasks.push(toGenerated(raw, index, total));
    } else {
      // One bad batch degrades those days, never the whole plan.
      degraded.push(index + 1);
      tasks.push(stubTask(window[i]!, index, total, defaultHours));
    }
  }

  return { tasks, degraded };
}

/** How many tasks one expansion call writes. Exported so routes can budget. */
export const EXPAND_BATCH_SIZE = BATCH_SIZE;

/** Waits out the per-minute token budget between batches. Exported for the same reason. */
export const pacePlanBatch = pace;

export async function generatePlan(
  input: PlanInput,
  onProgress?: (progress: PlanProgress) => void,
): Promise<GeneratedPlan> {
  onProgress?.({ stage: 'outline', completed: 0, total: 0 });

  const outline = await chatJson(
    {
      model: env.summaryModel,
      system: OUTLINE_SYSTEM,
      user: describeInput(input),
      maxTokens: 2_600,
      temperature: 0.4,
      timeoutMs: 90_000,
    },
    (value) => {
      const result = outlineSchema.safeParse(value);
      return result.success ? result.data : null;
    },
  );

  if (!outline) return fallbackPlan(input);

  const titles = outline.titles;
  const total = titles.length;
  const defaultHours = input.pace === 'FAST' ? 4 : input.pace === 'MODERATE' ? 3 : 1.5;

  // A compact map of the whole plan, so each batch knows what surrounds it
  // without being handed every full description.
  const contours = titles
    .map((title, i) => `${i + 1}. [${PHASE_LABEL[phaseForIndex(i, total)]}] ${title}`)
    .join('\n');

  const tasks: GeneratedTask[] = [];
  const degradedDays: number[] = [];

  // The outline call is itself a large slice of a per-minute token budget, so
  // the first batch has to wait too. Without this the opening days of every
  // plan come back as stubs, which is the worst possible place to degrade.
  await pace();

  for (let start = 0; start < total; start += BATCH_SIZE) {
    const end = Math.min(start + BATCH_SIZE, total);
    const window = titles.slice(start, end);

    onProgress?.({ stage: 'expanding', completed: start, total });

    const batch = await chatJson(
      {
        model: env.summaryModel,
        system: EXPAND_SYSTEM,
        user: [
          describeInput(input),
          `\nSPRINT LENGTH: ${outline.totalDays} days, ${total} tasks.`,
          `\nFULL OUTLINE FOR CONTEXT:\n${contours}`,
          `\nWRITE ONLY DAYS ${start + 1} TO ${end}, IN ORDER:`,
          window.map((t, i) => `${start + i + 1}. ${t}`).join('\n'),
        ].join('\n'),
        maxTokens: 3_200,
        temperature: 0.4,
        timeoutMs: 90_000,
      },
      (value) => {
        const result = batchSchema.safeParse(value);
        return result.success ? result.data : null;
      },
    );

    for (let i = 0; i < window.length; i += 1) {
      const index = start + i;
      const raw = batch?.tasks[i];
      if (raw) {
        tasks.push(toGenerated(raw, index, total));
      } else {
        // One bad batch degrades those days, never the whole plan.
        degradedDays.push(index + 1);
        tasks.push(stubTask(window[i]!, index, total, defaultHours));
      }
    }

    if (end < total) await pace();
  }

  // ---- Repair pass -------------------------------------------------------
  // A single 429 should not leave a permanent hole in someone's plan. Retry
  // the failed windows once, now that the token budget has recovered.
  if (degradedDays.length > 0) {
    const stillDegraded: number[] = [];

    for (let i = 0; i < degradedDays.length; i += BATCH_SIZE) {
      const days = degradedDays.slice(i, i + BATCH_SIZE);
      onProgress?.({ stage: 'repairing', completed: total - degradedDays.length + i, total });
      await pace();

      const batch = await chatJson(
        {
          model: env.summaryModel,
          system: EXPAND_SYSTEM,
          user: [
            describeInput(input),
            `\nSPRINT LENGTH: ${outline.totalDays} days, ${total} tasks.`,
            `\nFULL OUTLINE FOR CONTEXT:\n${contours}`,
            '\nWRITE ONLY THESE DAYS, IN ORDER:',
            days.map((day) => `${day}. ${titles[day - 1]}`).join('\n'),
          ].join('\n'),
          maxTokens: 3_200,
          temperature: 0.4,
          timeoutMs: 90_000,
        },
        (value) => {
          const result = batchSchema.safeParse(value);
          return result.success ? result.data : null;
        },
      );

      days.forEach((day, offset) => {
        const raw = batch?.tasks[offset];
        if (raw) tasks[day - 1] = toGenerated(raw, day - 1, total);
        else stillDegraded.push(day);
      });
    }

    degradedDays.length = 0;
    degradedDays.push(...stillDegraded);
  }

  onProgress?.({ stage: 'done', completed: total, total });

  return {
    // One task per day, so the sprint cannot be shorter than its task count.
    totalDays: Math.max(outline.totalDays, total),
    totalTasks: total,
    rationale: outline.rationale.trim(),
    tasks,
    source: degradedDays.length === 0 ? 'model' : 'partial',
    degradedDays,
  };
}

// ---------------------------------------------------------------------------
// Fallback
// ---------------------------------------------------------------------------

/**
 * Only reached when even the outline call fails. There is no honest generic
 * plan for an arbitrary idea, so rather than fabricate thirty vague tasks this
 * returns a short scaffold and marks itself. The API layer treats a `fallback`
 * plan as a soft failure and offers a retry instead of launching on top of it.
 */
export function fallbackPlan(input: PlanInput): GeneratedPlan {
  const skeleton: Array<[string, string, string]> = [
    ['Write down exactly what you are building', 'Restate your commitment as a one-paragraph spec: what it does, who it is for, and what the first usable version contains.', 'A written spec of at least 150 words.'],
    ['List every piece it needs', 'Break the spec into a flat list of components. Do not estimate yet, just enumerate.', 'A list of at least 8 components.'],
    ['Pick your stack and set up the project', 'Choose your tools, create the project, get a blank version running.', 'A screenshot of the running blank project.'],
    ['Build the smallest working slice', 'Implement the single most important thing this product does, badly. No styling.', 'A screenshot or recording of that one thing working.'],
    ['Put it somewhere with a public URL', 'Deploy the rough version to a free host.', 'A live public URL.'],
  ];

  const hours = input.pace === 'FAST' ? 3 : input.pace === 'MODERATE' ? 2 : 1.5;

  return {
    totalDays: MIN_SPRINT_DAYS,
    totalTasks: skeleton.length,
    rationale:
      'The planner was unavailable, so this is a five-task scaffold rather than a real plan. Regenerate before launching.',
    tasks: skeleton.map(([title, description, deliverable], index) => ({
      ...stubTask(title, index, skeleton.length, hours),
      taskDescription: description,
      deliverable,
    })),
    source: 'fallback',
    degradedDays: [],
  };
}

/**
 * Pace recommendation for the "AI Recommend" option on the pace screen.
 * Falls back to MODERATE, the least wrong answer when we know least.
 */
export async function recommendPace(input: {
  ideaText: string;
  commitment: string;
  skills: string[];
  dailyHours: number | null;
  difficulty?: string | null;
}): Promise<{ pace: Exclude<Pace, 'AI_RECOMMENDED'>; reason: string }> {
  const schema = z.object({
    pace: z.enum(['SLOW', 'MODERATE', 'FAST']),
    reason: z.string().min(15).max(400),
  });

  const parsed = await chatJson(
    {
      model: env.scoringModel,
      system: `${BASE_CONTRACT}

Recommend a sprint pace. SLOW is 1-2 hours a day, MODERATE is 3-4, FAST is 5+.

Weigh the complexity of the idea against their stated skills and the hours they actually have. Never recommend FAST to someone who said 1-2 hours, whatever their skill level. Do not recommend SLOW to an experienced builder with 5 hours a day unless the idea is unusually intricate.

Give one sentence of reasoning naming the specific factor that decided it.

Return JSON: {pace, reason}`,
      user: [
        `IDEA: ${input.ideaText}`,
        `COMMITMENT: ${input.commitment}`,
        `SKILLS: ${input.skills.join(', ') || 'not stated'}`,
        `HOURS PER DAY: ${input.dailyHours ?? 'not stated'}`,
        `DIFFICULTY: ${input.difficulty ?? 'unknown'}`,
      ].join('\n'),
      maxTokens: 400,
      temperature: 0.2,
      timeoutMs: 30_000,
    },
    (value) => {
      const result = schema.safeParse(value);
      return result.success ? result.data : null;
    },
  );

  if (parsed) return parsed;

  const hours = input.dailyHours ?? 3;
  const pace = hours <= 2 ? Pace.SLOW : hours >= 5 ? Pace.FAST : Pace.MODERATE;
  return {
    pace: pace as Exclude<Pace, 'AI_RECOMMENDED'>,
    reason: `Matched to the ${hours} hours a day you said you have. The planner was unavailable for a closer read.`,
  };
}
