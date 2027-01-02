import { z } from 'zod';
import { permissionTask, privateDraft, privateOutreach, unverifiedOutreach } from './outreach-policy';
import { Pace, Phase, ProofKind, ToolChoice, type Budget, type IdeaLibrary } from '@prisma/client';
import { chatJson } from './openai';
import { FAMILY_CHECKS, readChecks, type Check, type ProofFamily } from './verify';
import { env } from './env';
import { simulatedPreview } from './staging-policy.mjs';
import { BASE_CONTRACT } from './tone';
import { avoidsCode, EXPERIENCE_BRIEF, EXPERIENCE_LABEL, type ExperienceLevel } from './experience';
import {
  MAX_SPRINT_DAYS,
  MAX_TASKS,
  MIN_SPRINT_DAYS,
  MIN_TASKS,
  PHASE_LABEL,
  phaseForIndex,
  phaseCounts,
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

function writtenProofOnly(input: PlanInput) {
  return /\b(?:offline|no public (?:pages|links|urls)|written (?:notes|proof) only)\b/i.test(input.commitment) ||
    /\bprintable\b/i.test(input.idea?.description ?? '');
}

export type PlanInput = {
  ideaText: string;
  deliveryBrief?: string;
  commitment: string;
  idea?: Pick<
    IdeaLibrary,
    'name' | 'description' | 'category' | 'difficulty' | 'requiredSkills'
  > | null;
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
  /**
   * The deadline the person chose in onboarding, before any plan existed.
   *
   * When this is set the planner does NOT choose a duration - it fits the work
   * to the answer it was given. A planner that quietly overrides "7 days" with
   * "actually, 21" has broken the first promise the product made, and every
   * day after that is negotiating against a number nobody agreed to.
   */
  targetDays?: number | null;
  /**
   * Minutes a day they said they realistically have. A ceiling on every single
   * day, not an average: the day that busts it is the day they stop.
   */
  dailyMinutes?: number | null;
  /** What the first move should be, from the commitment score's biggest unknown. */
  firstMove?: string | null;
};

export type GeneratedTask = {
  dayNumber: number;
  phase: Phase;
  taskTitle: string;
  taskDescription: string;
  deliverable: string;
  /**
   * Why this day exists: what it needs, what it unblocks, what breaks without
   * it. The difference between a plan and a list of orders.
   */
  whyThisTask: string | null;
  /** Day numbers this one genuinely depends on. Drives deferral and unlocking. */
  dependsOn: number[];
  /** Which verification family the deliverable belongs to. */
  proofKind: ProofKind;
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
    : ['BUILDER PROFILE: not stated. Assumes a modern builder using AI-augmented workflows.'];

  return [
    `IDEA: ${input.ideaText}`,
    input.deliveryBrief ?? '',
    writtenProofOnly(input)
      ? 'For this printable or offline product use DOCUMENT proof with pasted text. No URLs, screenshots, uploads, publishing or external actions required. Each day ask for a short excerpt of the actual work, no more than 150 words, plus one clear test or decision. Use fictional examples. Give the exact headings needed in the deliverable. Describe the product itself rather than naming tools.'
      : '',
    'For commercial goals, identify a reachable buyer and test willingness to pay before substantial building. Show one sample, quote a price and define a deliverable. Finish with a real offer, delivery plan, and a follow-up based on replies and collected revenue. If there is no sale, test a narrower offer. For personal or free projects measure usage instead. Never require a reply or sale to pass proof. Accept a redacted offer or anonymized tally. For physical work plan supplies, consent, travel and handoff instead of a website.',
    input.idea
      ? `LIBRARY IDEA: ${input.idea.name} - ${input.idea.description} (category ${input.idea.category}, difficulty ${input.idea.difficulty})`
      : 'LIBRARY IDEA: none, this is their own idea.',
    `THEIR COMMITMENT: ${input.commitment}`,
    `SKILLS: ${input.skills.length ? input.skills.join(', ') : 'not stated'}`,
    ...builder,
    input.dailyMinutes
      ? `TIME AVAILABLE: ${input.dailyMinutes} minutes a day. THIS IS A CEILING ON EVERY SINGLE DAY, not an average. Every day must deliver meaningful, visible progress without padding or clerical busywork.`
      : `HOURS PER DAY: ${input.dailyHours ?? 'not stated'}. Calibrate the scope of daily work to match this time investment.`,
    `BUDGET: ${input.budget ?? 'not stated'}`,
    input.budget === 'ZERO'
      ? 'Use only free tools and steps. Omit paid options, paid trials and purchases.'
      : '',
    input.dailyMinutes ? '' : `PACE: ${input.pace} - ${PACE_GUIDE[input.pace]}`,
    input.targetDays ? `DEADLINE THEY CHOSE: ${input.targetDays} days.` : '',
    input.firstMove
      ? `BIGGEST UNKNOWN, from their commitment score: ${input.firstMove}\nDay 1 must attack this. Everything else is worth less until it is smaller.`
      : '',
    "AI-NATIVE EXECUTION REQUIREMENT: Today's builders use AI for every task where AI accelerates work. Every mechanical task (writing code, scaffolding UI, drafting marketing copy, writing SQL, creating configurations) must leverage modern AI tools (Cursor, Claude, v0, ChatGPT, Supabase, Lovable). Provide turnkey, copy-paste AI prompts inside quotes. The builder's time is reserved for high-leverage decisions, reviewing and running AI outputs, configuring keys, deploying live, and talking to real customers.",
  ]
    .filter(Boolean)
    .join('\n');
}

// ---------------------------------------------------------------------------
// Stage 1: the outline
// ---------------------------------------------------------------------------

const outlineSchema = z.object({
  totalDays: z.number().int().min(MIN_SPRINT_DAYS).max(MAX_SPRINT_DAYS),
  rationale: z.string().min(20).max(800),
  titles: z.array(z.string().min(3).max(140)).min(MIN_TASKS).max(MAX_TASKS),
});

/**
 * The outline prompt.
 *
 * Built per call rather than fixed, because the duration rule inverts entirely
 * depending on whether the person already chose a deadline. When they have,
 * the planner's job is scoping the work to fit; when they have not, it is
 * choosing the length. Sending both instructions and hoping the model picks
 * the right one is how "7 days" became a 21-day plan.
 */
function outlineSystem(targetDays: number | null, budget: PlanInput['budget']): string {
  const duration = targetDays
    ? `- THE DURATION IS ALREADY DECIDED: exactly ${targetDays} days, so exactly ${targetDays} titles. This is not a suggestion and you may not lengthen it.
- Scope the OUTCOME to fit ${targetDays} days rather than compressing ${targetDays * 3} days of work into it. Cut features, cut polish, cut anything that is not needed for the thing to exist and be seen. A smaller finished thing beats a larger unfinished one, and the person chose this deadline knowing what it meant.
- If ${targetDays} days genuinely cannot produce anything worth having, say so in the rationale in one plain sentence and plan the most valuable ${targetDays} days available anyway. Do not silently plan something longer.`
    : `- Between ${MIN_TASKS} and ${MAX_TASKS} titles, one per working day, in strict execution order.
- Choose a duration between ${MIN_SPRINT_DAYS} and ${MAX_SPRINT_DAYS} days from the real complexity of this idea. Do not default to 30.`;

  return `${BASE_CONTRACT}

You are the Commitment Architect. Produce only the SKELETON of a plan: how long it runs, and a one-line title for each day. Another pass writes the detail.

RULES
${duration}
- Order is everything, because phases are assigned by position:
  * First 10% of titles: tiny, high-value, visibly finished within an hour.
  * Next 20%: real development, multi-step, moderate.
  * Next 45%: the hardest work. Complex features, real problem-solving.
  * Final 25%: ACQUISITION ONLY. No building, no polish, no refactoring.
${acquisitionRules(targetDays, budget)}
- Use 4 to 10 words per title, at most 90 characters. Keep rationale below 450 characters. Do not invent an industry, role, region, or price. Let the founder select missing details.
- Each title names a concrete action and its object. "Build the thing" is a failure. "Connect checkout to the pricing page" is correct.
- No numbering, no "Day 4:" prefixes.
- ZERO UNCONTROLLED DEPENDENCIES & SELF-CONTAINED ACTIONS:
  * Every day must be 100% achievable by the builder working alone today.
  * NEVER write titles that depend on external people responding, approving, or providing qualitative feedback between days (BANNED: "Incorporate feedback from Day N", "Review author/reader comments", "Wait for responses", "Follow up with leads who replied"). Strangers and beta users do not reply on schedule, and assuming feedback arrives turns the day into a blocker.
  * If revision or refinement is needed, make it self-review, testing, or rubric evaluation (e.g. "Edit chapter draft against narrative pacing checklist", not "Incorporate author feedback").
  * Do NOT put cross-day relative references in titles like "from Day 3" or "from yesterday". Each title must stand on its own deliverable.
- NEVER name specific proprietary tools, software products, or AI brands in titles (e.g. DO NOT write "with Jasper AI", "in Webflow", "using Mailchimp"). State the concrete action and object ("Generate landing page copy and hero section", "Design responsive landing page", "Set up email capture automation"). Tool selection happens during expansion based on the builder's profile and budget.

Return JSON: {totalDays, rationale, titles:[...]}`;
}

/**
 * What the acquisition quarter must contain, sized to the sprint.
 *
 * These used to be five fixed requirements - Product Hunt, two community
 * posts, cold outreach, SEO - which is a reasonable Finish Line for thirty
 * days and an impossible one for seven, where the whole final quarter is two
 * days long. Demanding five launches in two days does not produce an ambitious
 * plan; it produces two days of titles that each promise three things and a
 * person who fails both of them.
 */
function acquisitionRules(targetDays: number | null, budget: PlanInput['budget']): string {
  const short = targetDays !== null && targetDays <= 10;
  const paidPlatform =
    short || budget === 'ZERO'
      ? '- Assume no domain purchase and no paid platform at all. There is not enough runway for a purchase to pay for itself, and a free subdomain launches just as publicly.'
      : '- The first half must not require a domain or any paid platform. Put a domain purchase around the two-thirds mark, if one is needed at all.';

  const acquisition = short
    ? '- The final quarter is acquisition only. Identify one reachable audience, check access and permission, then draft an invitation.'
    : '- Choose one or two channels the intended buyers already use. Spend the final quarter inviting specific people, measuring responses and refining the offer. Fit outreach volume to their daily time.';

  return `${paidPlatform}\n${acquisition}\nNever assume access or permission. Do not invent communities. Always allow private drafts instead of posting.`;
}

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
    const title = value
      .replace(url, '')
      .replace(/[\s\-–—:|,]+$/, '')
      .trim();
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
  taskDescription: z.string().min(20).max(3500),
  deliverable: z.string().min(10).max(500),
  /*
   * Never allowed to fail the task. A day with a great deliverable and no
   * rationale is worth keeping; throwing it away to enforce an explanation
   * would be the tail wagging the dog.
   */
  whyThisTask: z.string().max(600).nullish().catch(null),
  dependsOn: z.array(z.number().int().min(1).max(MAX_TASKS)).max(6).catch([]).default([]),
  proofKind: z.enum(['REPO', 'URL', 'VIDEO', 'DOCUMENT', 'HUMAN']).catch('HUMAN').default('HUMAN'),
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

// One malformed day should not erase the six neighboring tasks.
const batchSchema = z.object({ tasks: z.array(taskSchema.nullable().catch(null)).min(1).max(BATCH_SIZE) });

const EXPAND_SYSTEM = `${BASE_CONTRACT}

You expand outline titles into full, executable tasks. You are given the whole outline for context and a window of titles to write. Write ONLY the window, in order, one object per title.

EVERY TASK NEEDS
- taskTitle: keep the given title, lightly tidied. Remove any stray relative day references or dangling feedback clauses (e.g. change "Add 500-word continuation, incorporate feedback from Day 3" to "Add 500-word continuation and revise draft"). CRITICAL: The title must name the EXACT same tool as the taskDescription and toolFree/toolPaid. If the outline title named a tool (e.g. Jasper AI) that differs from the tool prescribed in the steps (e.g. Copy.ai or ChatGPT), update the title to use the prescribed tool or drop the tool name entirely. Never let the title contradict the instructions.
- taskDescription: ULTRA-SPECIFIC, TURNKEY STEP-BY-STEP INSTRUCTIONS. The builder must be able to follow every single step mechanically without guessing or wondering what to do.
  MANDATORY RULES FOR taskDescription:
  1. AI-FIRST LEVERAGE & EXACT PROMPTS IN QUOTES:
     - Today's builders use AI for every task where AI accelerates progress. Never tell the builder to manually write 500 words of boilerplate by hand, manually code routine components line by line, or manually type out spreadsheets.
     - For every coding, design, research, or copywriting task, give the EXACT, turnkey AI prompt in quotes, tailored for modern tools (Cursor, Claude, v0, ChatGPT, Supabase, Lovable):
       e.g. 'Open Claude or ChatGPT and enter: "Act as a direct-response copywriter and product architect. Write a complete 5-section landing page copy for [Product] targeting [Audience]. Include hero headline, 3 feature breakdowns, pricing tiers, and objection-handling FAQ."'
       e.g. 'In Cursor or Claude, paste: "Build a Next.js App Router page with TypeScript and Tailwind CSS that renders a responsive [Feature] view. Include form validation with Zod and loading states."'
  2. MODERN HIGH-LEVERAGE TOOLS:
     - Prescribe standard, accessible, modern developer & builder tools (Cursor, Claude, v0 by Vercel, Lovable, Supabase, GitHub, Vercel, Stripe, Resend, Carrd). Name exact commands (e.g. "npx create-next-app@latest ./ --typescript --tailwind --app") and exact file paths.
  3. EXACT OUTREACH & LAUNCH SCRIPTS:
     - For outreach, prepare a draft for a user-selected channel. Require permission before sending. Never require public posts, screenshots of private replies or an audience the builder may not have.
  4. ZERO MANUAL TRANSCRIPTION OR FORMATTING BUSYWORK:
     - Never instruct the user to manually adjust font sizes, set table borders, or retype lists into tables. The human builder's time is valuable: focus their effort on high-leverage execution (evaluating generated output, making architectural decisions, integrating APIs, deploying live, and engaging directly with customers).
  5. Number each step clearly: "1. ", "2. ", "3. ", "4. ", "5. ".
  6. PLAIN TEXT ONLY - no markdown, no asterisks for emphasis, no backticks, no headings. It is rendered directly in web prose and plain-text emails.
  7. ZERO UNCONTROLLED DEPENDENCIES & NO PHANTOM FEEDBACK:
     - The user must NEVER be blocked waiting for third-party actions (replies, approvals, reviews). Every day must be 100% completable by the builder working today.
     - If outreach was sent on an earlier day, subsequent work must provide a self-sufficient forward step or self-audit fallback rather than halting for responses.
  8. PACE CALIBRATION & SUBSTANTIVE MILESTONES:
     - Fit each task and its proof into TIME AVAILABLE. When no minute limit is given, use the stated pace.
     - Higher paces mean higher leverage and larger functional scope (e.g. shipping a complete working Stripe checkout or deploying a multi-step user flow with AI assistance), NOT more manual typing.
     - estimatedHours must honestly reflect how long an AI-augmented human will take to execute and verify the task.
- deliverable: what "done" looks like, written so a reviewer can check an anonymous note for private work or a URL for a public product. Must be objectively verifiable. "Landing page looks good" is a failure. "Landing page live at a public URL with a working email capture form that stores submissions" is correct.
- whyThisTask: one or two plain sentences saying why this day exists HERE - what it needs from earlier days, what it makes possible later, and what would go wrong if it were skipped. Write it to be read by someone who thinks this task might be pointless, because that is exactly who will read it. No pep talk, no restating the title.
- dependsOn: the day numbers whose output this day literally consumes. Only real dependencies - a day that needs yesterday's deployed URL depends on it; a day that is merely "after" it does not. Most days depend on one earlier day or none. Never list a day number higher than this one.
- proofKind: which family the deliverable belongs to. Exactly one of:
    REPO      code in a git repository
    URL       something live on the public web
    VIDEO     a published video on YouTube or Vimeo
    DOCUMENT  a written document, pasted or linked
    HUMAN     none of the above - a call, an email sent, a conversation
  Choose it from what the deliverable IS, not from what is easiest to check.
- toolFree + toolFreeUrl: a genuinely free option.
- toolPaid + toolPaidUrl: a paid option, or null when free is genuinely sufficient.
- aiRecommended (FREE or PAID) + aiRecommendationReason: one sentence, referencing their stated budget.
- resources: 2-3 links specific to this exact task and tool, each an OBJECT of the form {"title":"...","url":"https://...","description":"..."}. Never a bare string. Official documentation pages. Never invent a URL; prefer a well-known root docs URL over a guessed deep link.
- estimatedHours: realistic for their stated pace.
- checks: assertions a PROGRAM can test against the proof, with no human or AI judgement. This is the most important field after the deliverable.

CHECKS
Write the deliverable first, choose proofKind, then ask: what could a SCRIPT confirm about it, with no human or AI judgement? Aim for two or three. Use only the checks belonging to the proofKind you chose.

  proofKind REPO
  {"type":"github_repo","value":"owner/repo"}          this public repo exists
  {"type":"github_file","value":"src/auth/login.ts"}   this path exists in the default branch
  {"type":"github_commits_since","value":"SPRINT_START","count":1}
                                                       at least this many commits since the day opened
  {"type":"github_pushed_since","value":"SPRINT_START"} pushed to during the sprint

  proofKind URL
  {"type":"url_resolves"}                              the link is live
  {"type":"text_present","value":"..."}                this text appears on the page
  {"type":"html_contains","value":"..."}               this markup appears in the source
  {"type":"form_present"}                              a form or email input exists
  {"type":"link_present","value":"stripe.com"}         a link containing this exists
  {"type":"image_present","value":"..."}               an image exists (value optional)
  {"type":"published_since","value":"SPRINT_START"}    it declares a publication date in range

  proofKind VIDEO
  {"type":"video_public"}                              the video exists and anyone can watch it
  {"type":"video_min_seconds","count":90}              it runs at least this long
  {"type":"published_since","value":"SPRINT_START"}    published during the sprint

  proofKind DOCUMENT
  {"type":"section_present","value":"Pricing"}         a heading with this label exists
  {"type":"min_words","count":300}                     written proof of this length
  Always allow pasted prose. Never require a live link to a document, workbook or private file.

  proofKind HUMAN
  no checks. Return [].

Write the literal string SPRINT_START for any date; it is substituted with the real one.

Rules that matter:
- github_file must name a path you actually specified in the description. Do not guess at a file layout the person never agreed to.
- section_present must quote a heading the description explicitly tells them to write. It matches headings, not passing mentions.
- video_min_seconds should be a floor that a real attempt clears, not a target. If the day says "a two-minute demo", 60 is the right floor.
- Only assert what the deliverable ACTUALLY REQUIRES. An assertion the deliverable does not demand rejects honest work.
- text_present must quote something the person controls and will genuinely put on the page - a product name, a headline you specified in the description. Never a generic word.
- NEVER let checks change what the day is about. If the honest deliverable is "300 cold emails sent" or "15 calls booked", it has no machine check: return [] and let a human describe it. Bending a sales day into a website day so that it can be checked ruins the plan.
- A day whose deliverable is offline - a call, a conversation, a signed client - should have checks: [] or at most min_words. That is correct, not a failure.

Return an empty array whenever nothing honest can be asserted.

CONSTRAINTS
- Respect the budget. If it is ZERO, every recommendation is FREE and every task must work without a purchase. Use a free hosted URL only for public products. Private drafts, contact lists and conversations must use DOCUMENT and min_words with an anonymous summary. Never request a public log. Set toolPaid and toolPaidUrl to null.
- A pasted excerpt or anonymized test result is enough for private work. Use a specific task title under 90 characters. Do not impose a public submission on a printable product.
- Never invent community access. Accept private draft proof. Every promised output in the title must appear in the deliverable, including file names and formats.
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

/**
 * Keeps only the checks that belong to the day's proof family, and only the
 * ones that could be true of it.
 *
 * The model reaches for `url_resolves` on a repository day and `min_words` on
 * a landing page, because both are the checks it has seen most. A check from
 * the wrong family does not merely fail to help - it rejects honest work for
 * missing something the deliverable never asked for, which is the single worst
 * thing this system can do.
 */
function checksForFamily(raw: unknown, family: ProofFamily, sprintStart: Date | null): Check[] {
  const allowed = new Set<string>(FAMILY_CHECKS[family]);
  const stamped = Array.isArray(raw)
    ? raw.map((item) => {
        if (!item || typeof item !== 'object') return item;
        const check = item as { value?: unknown };
        // The prompt cannot know the start date, so it writes a placeholder.
        if (check.value === 'SPRINT_START') {
          return { ...check, value: (sprintStart ?? new Date()).toISOString() };
        }
        return check;
      })
    : raw;

  return readChecks(stamped).filter((check) => allowed.has(check.type));
}

function toGenerated(
  raw: z.infer<typeof taskSchema>,
  index: number,
  total: number,
  sprintStart: Date | null = null,
  offline = false,
): GeneratedTask {
  const dayNumber = index + 1;
  const text = [raw.taskTitle, raw.taskDescription, raw.deliverable].join(' ');
  const privateProof = privateOutreach(text);
  const publicLog = /\b(?:sheets?|spreadsheets?|csv|log|tracker)\b/i.test(raw.deliverable) &&
    /\b(?:public|publish|view.only|shareable|anyone with|share the|url|link)\b/i.test(raw.deliverable);
  if (privateProof || publicLog || unverifiedOutreach(text)) {
    const safe = privateProof ? privateDraft(index, total) : publicLog ? {
      title: /\b(?:share|publish|public|upload|post|send)\b/i.test(raw.taskTitle)
        ? 'Check what can safely be shared from your working file'
        : raw.taskTitle,
      description: 'Work in a private copy. Test the change on one representative entry. Compare the result with the original source and correct any gaps. Record which fields you have permission to share.',
      deliverable: 'Write at least 20 words describing the change, your test and the result. Leave out personal details and file links.',
      why: 'A private test catches errors before anyone relies on the result.',
    } : permissionTask(index, total);
    raw = {
      ...raw,
      taskTitle: safe.title,
      taskDescription: safe.description,
      deliverable: safe.deliverable,
      whyThisTask: safe.why,
      proofKind: 'DOCUMENT',
      checks: [{ type: 'min_words', count: 20 }],
      toolFree: null,
      toolFreeUrl: null,
      toolPaid: null,
      toolPaidUrl: null,
      resources: [],
      aiRecommended: null,
      aiRecommendationReason: null,
    };
  }
  const linkedDocument = raw.proofKind === 'DOCUMENT' && (
    raw.checks.some(c => (c as Check | null)?.type === 'url_resolves') ||
    /\b(?:link|url|shareable|publicly accessible)\b/i.test(raw.deliverable));
  if (linkedDocument || (offline && (raw.proofKind !== 'DOCUMENT' ||
    /\b(?:shareable|upload|public link|publish online|screenshots?|screencasts?)\b/i.test(text)))) {
    // Replace contradictory sharing instructions too. The reviewer reads the deliverable.
    const title = /\b(?:publish|upload|share online|post online)\b/i.test(raw.taskTitle)
      ? 'Prepare a private draft for day ' + (index + 1)
      : raw.taskTitle.replace(/\s+(?:and |then )?(?:capture|take|provide|attach|submit|include|save|upload)\s+(?:a\s+)?screenshots?.*$/i, '')
          .replace(/\b(?:screenshot|screencast)\b/gi, 'written summary');
    raw = {
      ...raw,
      taskTitle: title,
      taskDescription: 'Work in a private file. ' + title + '. Check one realistic example against your goal. Revise any unclear step and keep the original file on your device.',
      deliverable: 'Paste a relevant excerpt and describe one test, its result and your revision. Use at least 40 words. Omit personal information. No link or upload is required.',
      proofKind: 'DOCUMENT',
      checks: [{type: 'min_words', count: 40}],
      resources: [], toolFree: null, toolFreeUrl: null, toolPaid: null, toolPaidUrl: null,
      aiRecommended: null, aiRecommendationReason: null,
      whyThisTask: 'An excerpt and a test result let you review the work without publishing private files.',
    };
  }
  const family = raw.proofKind as ProofFamily;

  let taskTitle = raw.taskTitle.trim();
  taskTitle = taskTitle
    .replace(/,\s*incorporate\s+feedback\s+from\s+Day\s*\d+[^,.]*/i, '')
    .replace(/\s*\(?incorporate\s+feedback\s+from\s+Day\s*\d+[^)]*\)?/i, '')
    .trim();

  let taskDescription = raw.taskDescription.trim();
  if (
    /feedback from (?:day \d+|the author|readers?|users?)/i.test(taskDescription) &&
    !/if no feedback|if none has arrived|self-audit|self-review|checklist/i.test(taskDescription)
  ) {
    taskDescription +=
      '\n\nNote: If no external feedback has arrived yet, proceed by self-auditing your work against the deliverable requirements and revise accordingly.';
  }

  // Tool consistency check: ensure taskTitle does not advertise a different tool
  // than the one prescribed in toolFree / toolPaid / taskDescription.
  const endToolMatch = taskTitle.match(
    /\s+(?:with|using|via)\s+([A-Za-z0-9.]+(?:\s+[A-Za-z0-9.]+)?)\s*$/i,
  );
  if (endToolMatch) {
    const candidateTool = endToolMatch[1].trim();
    const inDesc = taskDescription.toLowerCase().includes(candidateTool.toLowerCase());
    const inTools =
      Boolean(raw.toolFree && raw.toolFree.toLowerCase().includes(candidateTool.toLowerCase())) ||
      Boolean(raw.toolPaid && raw.toolPaid.toLowerCase().includes(candidateTool.toLowerCase()));

    if (!inDesc && !inTools) {
      if (raw.toolFree && !/^(code|editor|manual|none|browser)$/i.test(raw.toolFree.trim())) {
        taskTitle = taskTitle.slice(0, endToolMatch.index) + ` with ${raw.toolFree.trim()}`;
      } else {
        taskTitle = taskTitle.slice(0, endToolMatch.index).trim();
      }
    }
  }

  const startToolMatch = taskTitle.match(/^Use\s+([A-Za-z0-9.]+(?:\s+[A-Za-z0-9.]+)?)\s+to\s+/i);
  if (startToolMatch) {
    const candidateTool = startToolMatch[1].trim();
    const inDesc = taskDescription.toLowerCase().includes(candidateTool.toLowerCase());
    const inTools =
      Boolean(raw.toolFree && raw.toolFree.toLowerCase().includes(candidateTool.toLowerCase())) ||
      Boolean(raw.toolPaid && raw.toolPaid.toLowerCase().includes(candidateTool.toLowerCase()));

    if (!inDesc && !inTools) {
      if (raw.toolFree && !/^(code|editor|manual|none|browser)$/i.test(raw.toolFree.trim())) {
        taskTitle = taskTitle.replace(
          /^Use\s+[A-Za-z0-9.]+(?:\s+[A-Za-z0-9.]+)?\s+to\s+/i,
          `Use ${raw.toolFree.trim()} to `,
        );
      } else {
        taskTitle = taskTitle.replace(/^Use\s+[A-Za-z0-9.]+(?:\s+[A-Za-z0-9.]+)?\s+to\s+/i, '');
        taskTitle = taskTitle.charAt(0).toUpperCase() + taskTitle.slice(1);
      }
    }
  }

  return {
    dayNumber,
    phase: phaseForIndex(index, total),
    taskTitle,
    taskDescription,
    deliverable: raw.deliverable.trim(),
    whyThisTask: raw.whyThisTask?.trim() || null,
    /*
     * A dependency on a later day, or on itself, is a cycle. Models produce
     * them regularly - usually by listing the day that depends on THIS one -
     * and a cycle here would deadlock unlocking permanently, so it is dropped
     * rather than trusted.
     */
    dependsOn: [...new Set(raw.dependsOn.filter((day) => day >= 1 && day < dayNumber))].sort(
      (a, b) => a - b,
    ),
    proofKind: ProofKind[family],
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
    checks: checksForFamily(raw.checks, family, sprintStart),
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
    whyThisTask: null,
    dependsOn: [],
    proofKind: ProofKind.HUMAN,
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
  const target = normaliseTarget(input.targetDays);
  if (simulatedPreview(process.env)) {
    const totalDays = target ?? 7;
    const reach = phaseCounts(totalDays).FINISH_LINE;
    const project = input.idea?.name || 'your idea';
    const early = [
      input.firstMove && input.firstMove.length <= 110
        ? input.firstMove
        : input.firstMove
          ? 'Test your first assumption'
          : 'Describe your first user',
      'Interview one potential user',
      'Sketch the smallest useful version',
    ];
    const build = ['Draft', 'Test', 'Revise', 'Simplify', 'Review'];
    const parts = [
      'the core workflow',
      'a worked example',
      'the first screen',
      'the getting-started guide',
      'the main offer',
      'the signup process',
      'the help copy',
    ];
    const outreach = [
      'Test your offer with five potential users',
      'Collect the first responses',
      'Share a worked example',
      'Ask one user for feedback',
      'Contact a second group',
      'Test a different invitation',
      'Follow up with early testers',
      'Review signup numbers',
      'Ask for a referral',
      'Compare outreach channels',
      'Follow up on objections',
      'Measure repeat usage',
    ];
    const titles = Array.from({ length: totalDays }, (_, i) => {
      if (i === totalDays - 1) return 'Review responses and results, then choose your next offer';
      if (i >= totalDays - reach) return outreach[i - totalDays + reach]!;
      if (i === totalDays - reach - 1) return 'Publish a test version';
      if (i < early.length) return early[i]!;
      const pos = i - early.length;
      return build[pos % build.length] + ' ' + parts[Math.floor(pos / build.length)];
    });
    return {
      titles,
      totalDays,
      rationale: 'Sample schedule for ' + project + ' based on your time budget.',
    };
  }

  const outline = await chatJson(
    {
      model: env.summaryModel,
      system: outlineSystem(target, input.budget),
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

  /*
   * The chosen deadline is enforced here, not merely requested in the prompt.
   *
   * Models overshoot a stated count routinely - 32 titles for "exactly 30" is
   * an ordinary result, not a malfunction. Trusting the prompt would mean the
   * sprint quietly running two days past the date the person agreed to, which
   * is the one number they will actually remember. Overshoot is truncated;
   * undershoot is accepted and the sprint is simply that much shorter, because
   * inventing the missing days here would produce exactly the filler tasks the
   * two-stage design exists to avoid.
   */
  const titles = target ? outline.titles.slice(0, target) : outline.titles;

  return {
    // One task per day, so the sprint cannot be shorter than its task count.
    totalDays: target ?? Math.max(outline.totalDays, titles.length),
    rationale: outline.rationale.trim(),
    titles: titles.map((title, i) => privateOutreach(title)
      ? privateDraft(i, titles.length).title
      : unverifiedOutreach(title) ? permissionTask(i, titles.length).title : title),
  };
}

/** Clamps a chosen deadline into the range the planner can actually serve. */
export function normaliseTarget(days: number | null | undefined): number | null {
  if (!days || !Number.isFinite(days)) return null;
  return Math.min(MAX_SPRINT_DAYS, Math.max(MIN_SPRINT_DAYS, Math.round(days)));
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
      (title, i) => `${start + i + 1}. [${PHASE_LABEL[phaseForIndex(start + i, total)]}] ${title}`,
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
  /** Substituted into any date-bearing check the model wrote as SPRINT_START. */
  sprintStart: Date | null = null,
): Promise<{ tasks: GeneratedTask[]; degraded: number[] }> {
  const total = outline.titles.length;
  const end = Math.min(startIndex + count, total);
  const window = outline.titles.slice(startIndex, end);
  const defaultHours = input.dailyMinutes
    ? input.dailyMinutes / 60
    : input.pace === 'FAST'
      ? 4
      : input.pace === 'MODERATE'
        ? 3
        : 1.5;

  if (simulatedPreview(process.env)) {
    const prompts: Record<string, string> = {
      'Describe your first user':
        'Name one person, their current workaround and one thing they wish was easier.',
      'Interview one potential user':
        'Ask about the last time this happened. Capture the workaround and one detail that surprised you.',
      'Sketch the smallest useful version':
        'Draw a single path from the problem to the result. Leave one nonessential feature out.',
      'Draft the core workflow':
        'Walk through a realistic example from start to finish. Mark any step that requires an explanation.',
      'Publish a test version':
        'Make one working example available to a tester. Check that they can use it without your help.',
      'Invite five potential users':
        'Draft a short invitation based on a specific need. Ask permission before sending a link.',
      'Review feedback and choose your next change':
        'Compare the feedback you received. Pick one change and explain what would show it helped.',
    };
    return {
      degraded: [],
      tasks: window.map((taskTitle, i) =>
        toGenerated(
          taskSchema.parse({
            taskTitle,
            taskDescription:
              startIndex + i === 0 && input.firstMove
                ? taskTitle === input.firstMove
                  ? 'Record the smallest test you tried, what happened and what you will change.'
                  : input.firstMove
                : (prompts[taskTitle] ??
                  'Try this with one realistic example. Record the result and one decision for your next step.'),
            deliverable: 'Write at least 20 words describing the result and your next decision.',
            proofKind: 'DOCUMENT',
            checks: [{ type: 'min_words', count: 20 }],
            estimatedHours: Math.max(0.25, Math.min(0.75, (input.dailyMinutes ?? 45) / 60)),
          }),
          startIndex + i,
          total,
          sprintStart,
        ),
      ),
    };
  }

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
      // Budget limits apply even if a model returns a paid recommendation.
      const task =
        input.budget === 'ZERO'
          ? {
              ...raw,
              toolPaid: null,
              toolPaidUrl: null,
              aiRecommended: raw.toolFree ? ('FREE' as const) : null,
              aiRecommendationReason:
                raw.aiRecommended === 'FREE' ? raw.aiRecommendationReason : null,
            }
          : raw;
      const offline = writtenProofOnly(input);
      tasks.push(toGenerated(task, index, total, sprintStart, offline));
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
    [
      'Write down exactly what you are building',
      'Restate your commitment as a one-paragraph spec: what it does, who it is for, and what the first usable version contains.',
      'A written spec of at least 150 words.',
    ],
    [
      'List every piece it needs',
      'Break the spec into a flat list of components. Do not estimate yet, just enumerate.',
      'A list of at least 8 components.',
    ],
    [
      'Pick your stack and set up the project',
      'Choose your tools, create the project, get a blank version running.',
      'A screenshot of the running blank project.',
    ],
    [
      'Build the smallest working slice',
      'Implement the single most important thing this product does, badly. No styling.',
      'A screenshot or recording of that one thing working.',
    ],
    [
      'Put it somewhere with a public URL',
      'Deploy the rough version to a free host.',
      'A live public URL.',
    ],
  ];

  const hours = input.dailyMinutes
    ? input.dailyMinutes / 60
    : input.pace === 'FAST'
      ? 3
      : input.pace === 'MODERATE'
        ? 2
        : 1.5;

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
