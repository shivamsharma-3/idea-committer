import { z } from 'zod';
import { CampaignPricing, CampaignStage } from '@prisma/client';
import { chatJson } from '../openai';
import { env } from '../env';
import { BASE_CONTRACT } from '../tone';
import type { Intake } from './channels';

/**
 * What is actually stopping this product from getting users.
 *
 * The one model call that earns its place here, and the reason this is not a
 * tip generator. Everything else on the page is arithmetic; this is the part
 * that has to look at a specific product and say the uncomfortable thing -
 * that the audience is too broad to reach, or that the problem described is not
 * one anybody is currently paying to solve, or that there is no traffic problem
 * because there is nothing to send traffic to yet.
 *
 * It is written to be read by somebody who arrived believing they need more
 * traffic. Most of them do not.
 */

export type Diagnosis = {
  /** The bottleneck, named. One paragraph, no preamble. */
  diagnosis: string;
  /** The single assumption most likely to be wrong. */
  biggestRisk: string;
  /** One objective, small enough to finish this week. */
  firstGoal: string;
  source: 'model' | 'rules';
};

const schema = z.object({
  diagnosis: z.string().min(80).max(700),
  biggestRisk: z.string().min(30).max(400),
  firstGoal: z.string().min(15).max(140),
});

const STAGE_BRIEF: Record<CampaignStage, string> = {
  NOT_LAUNCHED: 'Nothing is launched. There is nowhere to send anybody yet.',
  NO_USERS: 'It is launched and nobody is using it.',
  SOME_USERS: 'A few people use it.',
  PAYING: 'Some people pay for it.',
  GROWING: 'It is growing.',
};

const SYSTEM = `${BASE_CONTRACT}

Somebody has built something and cannot get users. Tell them what is actually
stopping them.

You are not writing generic marketing advice and you are not listing channels.
You are diagnosing their exact distribution bottleneck.

HOW TO FRAME THE DIAGNOSIS:
1. Separate KNOWN facts from the BIGGEST UNKNOWN:
   - Known: their stage, user count, and what they built.
   - Unknown: which channel can reliably produce real conversations with their
     target audience.
   - Goal: the immediate milestone for this week (e.g. "Find the first 5 users",
     "Get 5 conversations with solo builders").
2. DO NOT make sweeping, overconfident declarations like "No validated channel
   exists" or "Nobody wants this". State the reality plainly:
   e.g. "Your biggest unknown is distribution. You have built something, but
   you have not yet shown which channel can reliably get you conversations with
   solo builders who have this problem."
3. WHAT TO LOOK FOR:
   - Is there anything to send people to? If nothing is launched, there is no
     traffic problem and saying otherwise wastes their week.
   - Is the audience reachable? "Freelancers", "small businesses" and "developers"
     are not audiences - they are categories. If they cannot name where fifty of
     these people are RIGHT NOW, that is the bottleneck.
   - What people do INSTEAD is the strongest evidence available. A messy manual
     workaround is demand. Nothing at all is usually not.
   - Only if those are sound: is it distribution volume?

RULES
- Name ONE bottleneck. Two is a list.
- Be specific to this product.
- Do not promise guaranteed users; the goal is systematically finding where the
  funnel breaks and increasing the odds.
- \`firstGoal\` is one concrete objective for this week, with a number in it
  (e.g. "Book 5 discovery calls with independent dentists" or "Get 5 conversations with solo builders").
  Use clear, natural verbs ("Book", "Get", "Find") rather than aggressive sales jargon ("Secure", "Close").
  AT MOST 12 WORDS - it is set as a headline.
- Plain text. No lists, no headings, no exclamation marks.

Return JSON: {diagnosis, biggestRisk, firstGoal}`;

function describe(input: Intake & { product: string; problem: string }): string {
  return [
    `PRODUCT: ${input.product}`,
    `AUDIENCE THEY NAMED: ${input.audience}`,
    `PROBLEM THEY SAY IT SOLVES: ${input.problem}`,
    `WHAT PEOPLE DO INSTEAD TODAY: ${input.alternative}`,
    `PRICING: ${input.pricing}`,
    `STAGE: ${STAGE_BRIEF[input.stage]}`,
    `USERS SO FAR: ${input.userCount}`,
    `THEIR FIRST TEN IDEAL USERS, IN THEIR WORDS: ${input.idealUsers}`,
  ].join('\n');
}

export async function diagnose(
  input: Intake & { product: string; alternative: string },
): Promise<Diagnosis> {
  const result = await chatJson(
    {
      model: env.coachModel,
      system: SYSTEM,
      user: describe(input),
      maxTokens: 700,
      temperature: 0.4,
      timeoutMs: 30_000,
    },
    (value) => schema.safeParse(value).data ?? null,
  );

  if (!result) return rulesDiagnosis(input);

  return {
    diagnosis: result.diagnosis.trim(),
    biggestRisk: result.biggestRisk.trim(),
    firstGoal: result.firstGoal.trim(),
    source: 'model',
  };
}

/**
 * The fallback, and it is a real answer rather than an apology.
 *
 * Stage and audience width already determine the bottleneck in most cases, and
 * those are facts we hold. Somebody who arrives during an outage should still
 * be told the true thing about their situation, not "try again later".
 */
export function rulesDiagnosis(input: Intake & { product: string }): Diagnosis {
  const broad = isBroad(input.audience);

  if (input.stage === CampaignStage.NOT_LAUNCHED) {
    return {
      diagnosis:
        'There is nothing to send anybody to yet, so this is not a traffic problem and no amount of outreach will make it one. Until somebody can use the thing, every conversation is a promise rather than a test.',
      biggestRisk:
        'Building further before anybody has told you the problem is worth solving, so the first real feedback arrives after the work is finished.',
      firstGoal: 'Talk to 5 people who have this problem, before writing more of it.',
      source: 'rules',
    };
  }

  if (broad) {
    return {
      diagnosis: `You have described your audience as "${input.audience}", which is a category rather than a group. Nobody can be found in a category. Until you can name a place where fifty of these people are right now, there is no channel to pick and no message to write, because both depend on knowing who is receiving it.`,
      biggestRisk:
        'Spending the week on outreach that goes to a slightly different person each time, so nothing you learn from one message applies to the next.',
      firstGoal: 'Name one specific group inside that audience, and find 20 of them by name.',
      source: 'rules',
    };
  }

  if (input.userCount === 0) {
    return {
      diagnosis:
        `Your biggest unknown is distribution. The product exists, but you haven't yet shown which channel can reliably get you conversations with ${input.audience.trim() || 'your audience'}. Until you have real user conversations, changing the product is guessing.`,
      biggestRisk:
        'Improving the product in response to your own opinion rather than finding out where potential users actually gather.',
      firstGoal: 'Get 5 real conversations with potential users this week.',
      source: 'rules',
    };
  }

  return {
    diagnosis: `${input.userCount} people have used it, so the question is no longer whether anybody will. It is which part of the path from stranger to returning user is losing the most people, and that is answerable from the funnel below rather than by guessing.`,
    biggestRisk:
      'Adding more outreach on top of a step that is already leaking, which makes the leak bigger rather than the total larger.',
    firstGoal: 'Fill in the funnel honestly and fix whichever step it names.',
    source: 'rules',
  };
}

/** Categories that cannot be searched for. The commonest failure in the intake. */
const BROAD =
  /^(freelancers?|developers?|designers?|founders?|startups?|small businesses(es)?|smbs?|entrepreneurs?|creators?|students?|marketers?|teams?|companies|businesses|professionals?|everyone|anyone|people)\.?$/i;

export function isBroad(audience: string): boolean {
  const cleaned = audience.trim().toLowerCase().replace(/^(for |all )/, '');
  // Two words or fewer and one of the known categories, e.g. "freelancers",
  // "small businesses". "Freelance designers in the UK" is fine.
  return BROAD.test(cleaned) || cleaned.split(/\s+/).length <= 1;
}

// ---------------------------------------------------------------------------
// Positioning
// ---------------------------------------------------------------------------

export type PositioningFormat =
  | 'oneLiner'
  | 'explanation'
  | 'headline'
  | 'dm'
  | 'email'
  | 'redditReply'
  | 'linkedinPost';

export type Positioning = Record<PositioningFormat, string> & {
  searchQueries?: string[];
};

const positioningSchema = z.object({
  oneLiner: z.string().min(10).max(160),
  explanation: z.string().min(40).max(500),
  headline: z.string().min(10).max(120),
  dm: z.string().min(40).max(600),
  email: z.string().min(60).max(900),
  redditReply: z.string().min(40).max(700),
  linkedinPost: z.string().min(60).max(900),
  searchQueries: z.array(z.string().min(5).max(120)).min(3).max(6).optional(),
});

const POSITIONING_SYSTEM = `${BASE_CONTRACT}

Write how this person should describe what they built, in seven formats plus realistic search queries.

The rule that governs all of them: describe what it DOES for the reader, in the
reader's words, not what it IS in the builder's words. "An AI-powered invoicing
platform for freelancers" is a category. "Make professional invoices for your
design clients in under two minutes" is a benefit somebody can want.

- oneLiner: one sentence, under 15 words, no adjectives about the product.
- explanation: two or three sentences. The problem, then what changes.
- headline: for the top of a landing page. Shorter than the one-liner if possible.
- dm: a first message to somebody who publicly described this problem. It ASKS
  A QUESTION about their workflow and does not pitch. Under 60 words. Leave "[what they said]" as a
  literal placeholder where the sender must reference the person's own words -
  do not invent that detail.
- email: a cold email. Subject line on the first line as "Subject: ...".
  Under 120 words. Also leaves "[what they said]" for the sender to fill.
- redditReply: how the FOUNDER should answer somebody describing this problem in a thread.
  CRITICAL REDDIT RULES:
  * NEVER pitch your product directly (NEVER say "I run the product that tackles...", "Our software solves...", or drop a link). Direct pitching gets ignored or removed as spam.
  * NEVER fake personal employment in their profession (e.g. NEVER write "I've been in the same spot spending hours in the billing system..." if you haven't actually worked that role). Fake peer astroturfing destroys trust.
  * Instead, ask a direct, curious, and thoughtful question about their actual workflow: acknowledge why the manual workaround is frustrating, and ask how they currently prioritize, triage, or handle it. Under 60 words.
  * Use Reddit for learning and workflow inquiry, not hard selling.
- linkedinPost: under 120 words, about the problem rather than the launch.
- searchQueries: an array of 5 or 6 natural, realistic search queries that people with this
  problem actually type into Reddit, Google, or Twitter (e.g. "how do I stay motivated to finish my side project",
  "built an MVP no users", "how do I get first users for my SaaS"). Natural language strings only,
  no unnatural word clippings or trailing punctuation.

RULES
- Never invent a statistic, a customer name, or a result.
- The DM, email, and redditReply are for starting a conversation, not for closing one.
  If either ends with a call to action stronger than a question, rewrite it.
- Plain text. No markdown, no emoji.

Return JSON: {oneLiner, explanation, headline, dm, email, redditReply, linkedinPost, searchQueries}`;

export async function writePositioning(
  input: Intake & { product: string; alternative: string },
): Promise<Positioning | null> {
  return chatJson(
    {
      model: env.coachModel,
      system: POSITIONING_SYSTEM,
      user: describe(input),
      maxTokens: 1_400,
      temperature: 0.5,
      timeoutMs: 40_000,
    },
    (value) => positioningSchema.safeParse(value).data ?? null,
  );
}
