import { z } from 'zod';
import { chatJson } from '../openai';
import { env } from '../env';
import { parseEach } from '../llm-parse';
import type { Check } from '../verify';
import type { ChannelId, ChannelScore, Intake } from './channels';

/**
 * Seven days of distribution work, each ending in something that exists.
 *
 * One model call, not the two-stage outline-then-expand of `lib/plan.ts`. That
 * split exists because a 30-day build plan cannot be written inside one
 * serverless invocation; a week of acquisition tasks is about 2,500 tokens and
 * comfortably can. Copying the batching machinery here would have bought
 * nothing and cost four times the budget.
 *
 * Seven days is also the right horizon rather than a convenient one. The
 * diagnosis names an objective for *this week*, and a 30-day distribution plan
 * written before the first conversation has happened is fiction - what you
 * learn on day three is supposed to change day five.
 */

// ---------------------------------------------------------------------------
// What a day may ask for
// ---------------------------------------------------------------------------

/*
 * The proof vocabulary, deliberately smaller than `lib/verify.ts` offers.
 *
 * Acquisition work leaves a narrow set of traces: a list of links, a public
 * post that is really there, a page you published. Handing the model the full
 * check vocabulary invited it to ask for `github_pushed_since` on a day about
 * Reddit, which then fails forever through no fault of the person.
 */
const checkSchema = z.union([
  z.object({ type: z.literal('min_urls'), count: z.number().int().min(2).max(200) }),
  z.object({
    type: z.literal('urls_on_host'),
    value: z.string().min(3).max(80),
    count: z.number().int().min(1).max(200).optional(),
  }),
  z.object({ type: z.literal('url_resolves') }),
  z.object({ type: z.literal('min_words'), count: z.number().int().min(10).max(2_000) }),
]);

const PROOF_TYPES = ['URL', 'TEXT', 'SCREENSHOT'] as const;

const taskSchema = z.object({
  title: z.string().min(6).max(90),
  description: z.string().min(40).max(700),
  deliverable: z.string().min(6).max(160),
  whyThisTask: z.string().min(20).max(400),
  channel: z.string().max(60).nullish(),
  proofType: z.enum(PROOF_TYPES),
  checks: z.array(checkSchema).max(3).default([]),
  estimatedHours: z.number().min(0.25).max(6),
});

const planSchema = z.object({ tasks: z.array(z.unknown()).min(1).max(10) });

export type CampaignDay = {
  dayNumber: number;
  week: number;
  title: string;
  description: string;
  deliverable: string;
  whyThisTask: string;
  channel: string | null;
  proofType: (typeof PROOF_TYPES)[number];
  checks: Check[];
  estimatedHours: number;
  /** True when nothing about this day can be machine-checked. See below. */
  unverifiable: boolean;
};

export const CAMPAIGN_DAYS = 7;

// ---------------------------------------------------------------------------
// The prompt
// ---------------------------------------------------------------------------

const SYSTEM = `You write one week of customer-acquisition work for a founder who
has built something and has nobody using it. Seven days, one task per day.

THE RULE THAT MATTERS MOST: every day must end in an artefact that exists
afterwards, stated as a NUMBER and a THING.

  good: "20 profile URLs of people who posted about this problem"
  good: "One public comment on a thread, linked"
  good: "A landing page section rewritten, live at your URL"
  bad:  "Reach out to potential users"
  bad:  "Build awareness on social media"
  bad:  "Engage with the community"

"Engage", "explore", "research", "network" and "build awareness" are not
deliverables. If you cannot say what would exist at the end of the day, the day
is wrong - rewrite it until you can.

SHAPE OF THE WEEK. Finding comes before talking, and talking comes before
scaling anything:
- days 1-2: find and list specific people, by name or by link
- days 3-5: reach them, and be present where they already are
- days 6-7: record what came back and what you are changing because of it

Days 6 and 7 are about writing down what happened, whatever happened. Silence
is a result and the week still has to close on something they wrote. Do not
make the last days depend on a number of replies arriving.

PROOF. Choose \`proofType\` honestly:
- URL      the artefact is a public page: a post, a comment, a live page
- TEXT     the artefact is a list the person pastes in, e.g. profile links
- SCREENSHOT  the artefact is private - a DM thread, an inbox, a call

\`checks\` are machine-run assertions on what they submit. Available:
- {"type":"min_urls","count":N}          at least N distinct URLs in the text
- {"type":"urls_on_host","value":"reddit.com","count":N}   N of them on that host
- {"type":"url_resolves"}                the submitted URL loads
- {"type":"min_words","count":N}         at least N words

A DM, a cold email and a phone call CANNOT be checked by a machine. On those
days use proofType SCREENSHOT and return an EMPTY checks array. Never invent a
check that would pass without the work being done.

THE DELIVERABLE MUST BE THEIRS ALONE. It has to be something they can produce
by themselves on that day. You cannot commit a stranger to answering.

  good: "Screenshots of 5 messages you sent"
  bad:  "Screenshots of 5 reply threads"
  good: "3 comments you posted, linked"
  bad:  "3 people who agreed to a call"

A day whose deliverable depends on somebody else replying fails whenever that
person was simply busy, which teaches them the plan is arbitrary.

\`whyThisTask\` says why THIS day, for THIS person's situation, in one or two
sentences. Not a restatement of the title.

Plain text. No markdown, no headings, no exclamation marks.

Return JSON: {"tasks":[{title, description, deliverable, whyThisTask, channel,
proofType, checks, estimatedHours}]} - exactly ${CAMPAIGN_DAYS} tasks, in order.`;

function describe(
  intake: Intake & { product: string },
  diagnosis: { diagnosis: string; firstGoal: string },
  primary: ChannelScore | null,
  backup: ChannelScore | null,
  queries: string[],
): string {
  const lines = [
    `PRODUCT: ${intake.product}`,
    `AUDIENCE: ${intake.audience}`,
    `PROBLEM: ${intake.problem}`,
    `WHAT THEY DO INSTEAD: ${intake.alternative}`,
    `PRICING: ${intake.pricing}`,
    `STAGE: ${intake.stage}, ${intake.userCount} users`,
    `THEIR OWN LIST OF FIRST TEN: ${intake.idealUsers}`,
    '',
    `THE BOTTLENECK: ${diagnosis.diagnosis}`,
    `THE OBJECTIVE FOR THIS WEEK: ${diagnosis.firstGoal}`,
  ];

  if (primary) lines.push('', `PRIMARY CHANNEL: ${primary.label} - ${primary.why}`);
  if (backup) lines.push(`BACKUP CHANNEL: ${backup.label} - ${backup.why}`);
  if (queries.length) {
    lines.push(
      '',
      'SEARCH STRINGS ALREADY GIVEN TO THEM (days about finding people should use these):',
      ...queries.map((q) => `  ${q}`),
    );
  }

  lines.push(
    '',
    `Write ${CAMPAIGN_DAYS} days that move them toward the objective above, on the`,
    'primary channel unless a day has a reason to use the backup.',
  );

  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Generation
// ---------------------------------------------------------------------------

/**
 * Returns a full week, always. The model result is parsed task by task, and any
 * day it fails to produce is filled from the deterministic plan below rather
 * than left missing.
 *
 * Parsing per task rather than all-or-nothing is not a refinement. The
 * all-or-nothing version of exactly this pattern is what silently published
 * nothing from the research cron for three days: one malformed element threw
 * away eighteen good ones, and the failure looked identical to "the model had
 * nothing to say".
 */
export async function campaignPlan(
  intake: Intake & { product: string },
  diagnosis: { diagnosis: string; firstGoal: string },
  primary: ChannelScore | null,
  backup: ChannelScore | null,
  queries: string[],
): Promise<{ days: CampaignDay[]; degraded: number[] }> {
  const raw = await chatJson(
    {
      model: env.summaryModel,
      system: SYSTEM,
      user: describe(intake, diagnosis, primary, backup, queries),
      maxTokens: 3_200,
      reasoningHeadroom: 900,
      temperature: 0.4,
      timeoutMs: 90_000,
    },
    (value) => {
      const outer = planSchema.safeParse(value);
      return outer.success ? outer.data : null;
    },
  );

  const parsed = raw
    ? parseEach(taskSchema, raw.tasks.slice(0, CAMPAIGN_DAYS), (reason, index) =>
        console.error(`[acquire/plan] dropped day ${index + 1}: ${reason}`),
      )
    : [];

  const fallback = fallbackDays(primary, intake);
  const days: CampaignDay[] = [];
  const degraded: number[] = [];

  for (let i = 0; i < CAMPAIGN_DAYS; i += 1) {
    const task = parsed[i];
    if (!task) {
      degraded.push(i + 1);
      days.push({ ...fallback[i]!, dayNumber: i + 1 });
      continue;
    }
    days.push(toDay(task, i + 1, primary));
  }

  return { days, degraded };
}

function toDay(
  task: z.output<typeof taskSchema>,
  dayNumber: number,
  primary: ChannelScore | null,
): CampaignDay {
  /*
   * A SCREENSHOT day keeps no checks even if the model wrote some.
   *
   * It asks for a private artefact - a DM thread, an inbox, a call - and a
   * check that runs against a screenshot is a check that passes without the
   * work. Silently dropping them is right: the alternative is a task the
   * person cannot ever satisfy honestly, which teaches them the proof gate is
   * theatre.
   */
  const checks = task.proofType === 'SCREENSHOT' ? [] : (task.checks as Check[]);

  /*
   * "Day 3 - Cold Slack DMs" becomes "Cold Slack DMs".
   *
   * The day number is already the largest thing on the card, so the model
   * restating it reads as a stutter. It does this consistently enough that
   * asking it not to in the prompt is worth less than one regex.
   */
  const title = task.title.trim().replace(/^day\s*\d+\s*[-–—:.]\s*/i, '');

  return {
    dayNumber,
    week: 1,
    title,
    description: task.description.trim(),
    deliverable: task.deliverable.trim(),
    whyThisTask: task.whyThisTask.trim(),
    // The model sometimes echoes the prompt's own word - "primary" - into the
    // channel field, which is meaningless on a card. Resolve it to the name.
    channel: resolveChannel(task.channel, primary),
    proofType: task.proofType,
    checks,
    estimatedHours: task.estimatedHours,
    unverifiable: checks.length === 0,
  };
}

const FILLER_CHANNEL = /^(primary|backup|secondary|primary channel|backup channel|n\/a|none|mixed|various)$/i;

function resolveChannel(value: string | null | undefined, primary: ChannelScore | null): string | null {
  const trimmed = value?.trim();
  if (!trimmed || FILLER_CHANNEL.test(trimmed)) return primary?.label ?? null;
  return trimmed;
}

// ---------------------------------------------------------------------------
// The week that runs when the model does not
// ---------------------------------------------------------------------------

/**
 * Not filler. This is a real week of work, and it is the same week a competent
 * person would write by hand - which is why it is safe to fall back to. It
 * knows less about the product than the model does, so the days are phrased
 * against the channel and the audience rather than the specifics.
 */
export function fallbackDays(
  primary: ChannelScore | null,
  intake: Pick<Intake, 'audience'>,
): CampaignDay[] {
  const channel = primary?.label ?? 'your primary channel';
  const host = hostFor(primary?.channel);
  const who = intake.audience.trim() || 'your audience';

  const day = (
    dayNumber: number,
    title: string,
    description: string,
    deliverable: string,
    whyThisTask: string,
    proofType: CampaignDay['proofType'],
    checks: Check[],
    estimatedHours: number,
  ): CampaignDay => ({
    dayNumber,
    week: 1,
    title,
    description,
    deliverable,
    whyThisTask,
    channel,
    proofType,
    checks,
    estimatedHours,
    unverifiable: checks.length === 0,
  });

  return [
    day(
      1,
      'Find 20 people who have said this out loud',
      `Search ${channel} for the strings you were given. Collect the link to each person or post where somebody describes this problem in their own words. Do not message anybody today.`,
      '20 links, one per line',
      `You cannot talk to ${who} as a category. Today turns the category into twenty specific people you can point at.`,
      'TEXT',
      host ? [{ type: 'min_urls', count: 20 }, { type: 'urls_on_host', value: host, count: 12 }] : [{ type: 'min_urls', count: 20 }],
      2,
    ),
    day(
      2,
      'Cut the 20 to the 8 worth your week',
      'Go through yesterday\'s list and keep only the people whose problem is the one you actually solve. Beside each, write the sentence of theirs that proves it. Delete the rest.',
      '8 links, each with the person\'s own sentence under it',
      'The other twelve are why cold outreach gets ignored. The sentence you copy today is what makes tomorrow\'s message readable.',
      'TEXT',
      [{ type: 'min_urls', count: 8 }, { type: 'min_words', count: 120 }],
      1.5,
    ),
    day(
      3,
      'Be useful in public, once',
      `Find a thread on ${channel} where somebody has this problem and answer it properly - the actual answer, whether or not it involves you. Mention what you built only if it is the honest answer, and only at the end.`,
      'A link to your comment',
      'A public answer is the only outreach that keeps working after you close the laptop, and it is the one thing that cannot get you banned.',
      'URL',
      [{ type: 'url_resolves' }],
      1.5,
    ),
    day(
      4,
      'Write to 5 of the 8',
      'One message each, and the first line is their sentence from day 2 - what they said, not what you built. Ask a question. Do not send a link unless they ask for one.',
      'Screenshots of 5 sent messages',
      'Five messages that quote the person beat fifty that do not, and five is small enough that you will actually write them properly.',
      'SCREENSHOT',
      [],
      1.5,
    ),
    day(
      5,
      'Say the thing in one sentence, in public',
      `Post on ${channel} about the problem, not the launch. Describe what you kept seeing and what people do instead. It is fine if nobody replies.`,
      'A link to the post',
      'This is the message test. If the problem statement does not land with people who have the problem, no amount of outreach fixes it.',
      'URL',
      [{ type: 'url_resolves' }],
      1,
    ),
    day(
      6,
      'Write to the other 3, and follow up once',
      'Message the remaining three. Send one short follow-up to anyone from day 4 who did not answer - one, not two.',
      'Screenshots of 3 new messages and any follow-ups',
      'Most replies to cold outreach come after the second message. A third is where you become the thing they complain about.',
      'SCREENSHOT',
      [],
      1,
    ),
    day(
      7,
      'Write down what they actually said',
      'Go through every reply you got. Write what people said in their words - what they thought it was for, what they already use, what they did not believe. Then write the one sentence you would change.',
      'Your notes, and the one sentence you are changing',
      'This is the output of the week. Eight conversations you did not write down is a week you cannot learn from.',
      'TEXT',
      [{ type: 'min_words', count: 200 }],
      1,
    ),
  ];
}

/*
 * The host a channel's links live on, for `urls_on_host`.
 *
 * A full Record rather than a switch with a default, so adding or renaming a
 * channel fails the build here instead of quietly scoring every link as
 * off-host. Null is a real answer: communities, cold email and partners leave
 * links on no single domain, and asserting one would fail honest work.
 */
const CHANNEL_HOST: Record<ChannelId, string | null> = {
  reddit: 'reddit.com',
  linkedin: 'linkedin.com',
  x: 'x.com',
  youtube: 'youtube.com',
  product_hunt: 'producthunt.com',
  seo: null,
  cold_email: null,
  communities: null,
  partners: null,
};

function hostFor(channel: ChannelId | undefined): string | null {
  return channel ? CHANNEL_HOST[channel] : null;
}

