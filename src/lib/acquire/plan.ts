import { z } from 'zod';
import { unverifiedOutreach } from '../outreach-policy';
import { chatJson } from '../openai';
import { env } from '../env';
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

THE CORE CONVERSION FUNNEL:
For hands-on services, use local partners and permission-based demonstrations. Test travel time, supplies and a booking slot. For paid campaigns quote a specific price to interested people, record anonymized offers and payments separately, and adapt if nobody buys. Proof must never depend on someone else replying or paying.
Choose the progression matching the PRIMARY CHANNEL:

For DIRECT OUTBOUND / COLD EMAIL / LINKEDIN (B2B / Local Practices / Companies):
- Day 1 (Source Initial Targets): Find 10 target practices, companies, or clinics using Google Maps, industry directories, or registries.
  Deliverable: "10 URLs of target businesses or practices" (proofType: TEXT, checks: [min_urls: 10]).
- Day 2 (Expand & Identify Decision-Makers): Find 10 more targets and identify the named decision-maker (owner, office manager, billing lead) for all 20.
  Deliverable: "An anonymized list of 20 buyer roles and types of contact channel" (proofType: TEXT, checks: [min_words: 100]).
- Day 3 (Contact First 10): Send personalized, question-first outreach to the first 10 decision-makers asking about their current workflow.
  Deliverable: "Screenshots of 10 personalized outreach messages sent" (proofType: SCREENSHOT, checks: []).
- Day 4 (Contact Next 10): Send personalized outreach to the remaining 10 decision-makers.
  Deliverable: "Screenshots of 10 personalized outreach messages sent" (proofType: SCREENSHOT, checks: []).
- Day 5 (Converse & Follow Up): Engage in dialogue with respondents and send a courteous follow-up bump to unread contacts.
  Deliverable: "Detailed notes on responses, objections, and follow-ups sent" (proofType: TEXT, checks: [min_words: 150]).
- Day 6 (Propose Calls & Follow Up): Send scheduling links or proposed 15-minute call times to any interested contacts, and send polite follow-ups to unread contacts. If no one replied or agreed to a call, document the exact outreach outcomes, objections, or non-responses across your 20 targets.
  Deliverable: "Written notes on scheduling links sent, call outcomes, or objections logged" (proofType: TEXT, checks: [min_words: 100]) or "Screenshots of scheduling links and follow-up messages sent" (proofType: SCREENSHOT, checks: []).
- Day 7 (Audit Funnel & Decide Next Move): Review your outreach funnel (20 targets -> 20 contacts -> replies/conversations -> calls booked or objections logged), record drop-offs, and state the single change for next week.
  Deliverable: "Funnel audit with numbers and the single change you will make next week" (proofType: TEXT, checks: [min_words: 150]).

For PUBLIC FORUMS / COMMUNITIES / SOCIAL (Reddit, Discord, X, Product Hunt):
- Day 1 (Find): Find 20 specific people or threads currently discussing this problem.
  Deliverable: "20 URLs of people or threads discussing this problem" (proofType: TEXT, checks: [min_urls: 20]).
- Day 2 (Engage Publicly): Leave 10 genuinely useful, peer-level comments on those discussions without pitching or dropping links.
  Deliverable: "10 public comment URLs" (proofType: TEXT or URL, checks: [min_urls: 10]).
- Day 3 (Start Conversations): Start 5 direct conversations with people who engaged or posted about this pain.
  Deliverable: "Screenshots of 5 sent messages asking about their workflow" (proofType: SCREENSHOT, checks: []).
- Day 4 (Listen & Learn): Talk to anyone who responded, learning what they currently struggle with and why current tools fail them.
  Deliverable: "Detailed notes on responses, objections, and current workarounds" (proofType: TEXT, checks: [min_words: 150]).
- Day 5 (Invite): Personally invite 3 people who engaged or showed interest to try what you built, tailored to their problem.
  Deliverable: "Screenshots of 3 direct invitations sent" (proofType: SCREENSHOT, checks: []).
- Day 6 (Follow Up): Send one short follow-up to anyone who showed interest or went quiet.
  Deliverable: "Screenshots of follow-up messages sent" (proofType: SCREENSHOT, checks: []).
- Day 7 (Audit Funnel & Decide Next Move): Review your full conversion funnel (e.g. 20 found -> 10 contacted -> 5 replied -> 2 tried), record where people dropped off, and write the one thing you will change next week.
  Deliverable: "Funnel audit with numbers and the single change you will make next week" (proofType: TEXT, checks: [min_words: 150]).

THE RULE THAT MATTERS MOST: every day must end in an artefact that exists afterwards, stated as a NUMBER and a THING.
Deliverables must be producible by the founder alone today through their own effort (e.g. "Screenshots of 5 messages you sent", NOT "5 people who agreed to sign up" or "5 booked discovery calls").
A day must NEVER require a third party to have accepted, booked, or purchased to unlock tomorrow. If inviting leads to calls, the deliverable is proof of sending scheduling links/follow-ups or written notes of objections/outcomes, NEVER a mandatory count of successful bookings.

PROOF. Choose \`proofType\` honestly:
- URL      public page: post, comment, live page
- TEXT     list or notes pasted in: URLs, notes
- SCREENSHOT  private: sent DMs, sent emails, sent invitations. Always return EMPTY checks array for SCREENSHOT days.

\`checks\` available:
- {"type":"min_urls","count":N}
- {"type":"urls_on_host","value":"reddit.com","count":N}
- {"type":"url_resolves"}
- {"type":"min_words","count":N}

\`whyThisTask\` says why THIS day matters in the conversion ladder.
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
  pace: 'short' | 'full' = 'full',
): Promise<{ days: CampaignDay[]; degraded: number[] }> {
  if (pace === 'short') return { days: shortWeek(primary, intake), degraded: [] };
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

  // A malformed day must not shift the rest of the week into earlier slots.
  const parsed =
    raw?.tasks.slice(0, CAMPAIGN_DAYS).map((item) => {
      const checked = taskSchema.safeParse(item);
      return checked.success ? checked.data : null;
    }) ?? [];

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

  const alternative = shortWeek(primary, intake);
  return {
    days: days.map((day, i) => {
      if (!unverifiedOutreach([day.title, day.description, day.deliverable, day.channel].join(' ')))
        return day;
      return alternative[i]!;
    }),
    degraded,
  };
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

  let deliverable =
    task.proofType === 'SCREENSHOT'
      ? 'A private note on what you did and learned. Leave out names and contact details.'
      : task.deliverable.trim();
  // Ensure day 6 does not strand users on third-party call bookings
  if (
    /booked\s+(?:discovery\s+)?calls?/i.test(deliverable) &&
    !/notes|objections|or|invites?|sent/i.test(deliverable)
  ) {
    deliverable = 'Notes on invitations sent, responses or unanswered messages';
  }

  return {
    dayNumber,
    week: 1,
    title,
    description: task.description.trim(),
    deliverable,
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

const FILLER_CHANNEL =
  /^(primary|backup|secondary|primary channel|backup channel|n\/a|none|mixed|various)$/i;

function resolveChannel(
  value: string | null | undefined,
  primary: ChannelScore | null,
): string | null {
  const trimmed = value?.trim();
  if (!trimmed || FILLER_CHANNEL.test(trimmed)) return primary?.label ?? null;
  return trimmed;
}

// Small sessions have their own deliverables. Compressing a two-hour task
// into a smaller estimate would leave the work and its proof unchanged.
export function shortWeek(primary: ChannelScore | null, intake: Intake): CampaignDay[] {
  const excerpt = (text: string, limit: number) =>
    text.length <= limit ? text : text.slice(0, limit - 1).replace(/\s+\S*$/, '') + '…';
  const audience = excerpt(intake.idealUsers.trim() || intake.audience.trim(), 100);
  const problem = excerpt(intake.problem.trim().replace(/[.!?]+$/, ''), 140);
  const beforeLaunch = intake.stage === 'NOT_LAUNCHED';
  const direct = primary?.channel === 'cold_email' || primary?.channel === 'linkedin';
  const channel = primary?.label ?? 'your chosen channel';
  const session = (
    dayNumber: number,
    title: string,
    description: string,
    deliverable: string,
    whyThisTask: string,
    checks: Check[] = [],
  ): CampaignDay => ({
    dayNumber,
    week: 1,
    title,
    description,
    deliverable,
    whyThisTask,
    channel,
    proofType: checks.length ? 'TEXT' : 'SCREENSHOT',
    checks,
    estimatedHours: 0.5,
    unverifiable: !checks.length,
  });
  return [
    session(
      1,
      'Find five potential users',
      direct
        ? `Search public business directories for “${audience}”. Save five relevant profiles or websites.`
        : `Look for “${audience}” on ${channel} if you have access, or use public directories. Save five relevant discussions or profiles and check the rules before contacting anyone.`,
      'Five distinct public links',
      'Start with people who have a reason to care about the problem.',
      [{ type: 'min_urls', count: 5 }],
    ),
    session(
      2,
      'Write one question for each person',
      `For each example, write a question about this problem in their words. Your starting point is “${problem}”. Ask about the last time it happened.`,
      'Five questions without personal details',
      'Specific questions make it easier to tell whether your idea would help.',
    ),
    session(
      3,
      'Start a conversation',
      direct
        ? 'Choose two people. Use an appropriate business contact channel to ask your question once. Keep drafts unsent where contact is unwelcome.'
        : 'Answer two questions where community rules allow it. Share something useful and ask how the person solves the problem today. Save a draft if replies are closed.',
      'A note on what you sent or drafted',
      'A small first round gives you a chance to improve the next one.',
    ),
    session(
      4,
      'Review what you heard',
      'Summarize one response and the workaround it describes. If nobody replied, find a public example and rewrite one question.',
      'The workaround and one better question',
      'Real examples show how people solve this today.',
      [{ type: 'min_words', count: 15 }],
    ),
    session(
      5,
      beforeLaunch ? 'Check your idea against one example' : 'Offer a small test',
      beforeLaunch
        ? 'Choose a real example from day one. Sketch how your idea would help with that exact situation. Name one assumption you still need to check.'
        : 'If someone asked for help, invite them to try one part of your product. Otherwise draft the invitation and keep it unsent.',
      beforeLaunch ? 'One example and the assumption to test' : 'One invitation, sent or drafted',
      beforeLaunch
        ? 'A concrete example gives you a way to test the idea before building.'
        : 'A specific trial takes less time to evaluate than a full product tour.',
    ),
    session(
      6,
      'Try the revised question',
      'Personalize three questions. Check the channel rules and only share where welcome. Keep drafts if access is restricted. Skip anyone who declined.',
      'A note on the questions you tried or saved',
      'Comparing the two rounds helps you choose which question to keep.',
    ),
    session(
      7,
      'Choose one change for next week',
      'Record how many people you found, contacted and heard back from. Include zeroes. Pick one change to test where people dropped off.',
      'Your counts and one change to test',
      'A specific next test is useful even when nobody replied.',
      [{ type: 'min_words', count: 15 }],
    ),
  ];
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

  const isDirectOutbound =
    primary?.channel === 'cold_email' ||
    primary?.channel === 'linkedin' ||
    primary?.label.toLowerCase().includes('outbound');

  if (isDirectOutbound) {
    return [
      day(
        1,
        'Find 20 potential customers',
        `Search directories, Maps, or ${channel} to identify 20 people or organizations matching ${who}. Collect their website URLs or profiles. Do not send messages today.`,
        '20 target website URLs or directory entries',
        `Targeted outbound starts with specific, verifiable businesses rather than a general category.`,
        'TEXT',
        [{ type: 'min_urls', count: 20 }],
        2,
      ),
      day(
        2,
        'Identify decision-makers at each target',
        `Identify the specific decision-maker (owner, team lead or manager) for each of yesterday's 20 targets. Keep names and contact details private. Record just the role and type of contact channel.`,
        '20 roles and channel types, with no names or contact details',
        'Outreach to a named role beats generic inbox emails that get deleted by front-desk staff.',
        'TEXT',
        [{ type: 'min_words', count: 100 }],
        2,
      ),
      day(
        3,
        'Contact the first 10 decision-makers',
        `Send a personalized 1-on-1 message via ${channel} to the first 10 contacts. Mention a detail about their work and ask an open question about how they currently handle the problem.`,
        'Screenshots of 10 personalized outreach messages sent',
        'Personalized 1-on-1 outreach asking about their workflow earns real conversations.',
        'SCREENSHOT',
        [],
        2,
      ),
      day(
        4,
        'Contact the remaining 10 decision-makers',
        `Send a personalized 1-on-1 message via ${channel} to the remaining 10 contacts. Keep the focus on understanding their current workflow rather than pitching.`,
        'Screenshots of 10 personalized outreach messages sent',
        'Completing outreach to 20 targets gives you enough volume to test message resonance.',
        'SCREENSHOT',
        [],
        2,
      ),
      day(
        5,
        'Converse and learn workflow challenges',
        'Talk to anyone who responded. Ask what tools or workarounds they currently use, why they fail, and what objections they have. Record the main themes. If there are no replies, review your opening lines and write two possible revisions.',
        'Conversation notes or a review of unanswered messages',
        'Listening before offering demos gives you the exact language your buyers use.',
        'TEXT',
        [{ type: 'min_words', count: 150 }],
        1.5,
      ),
      day(
        6,
        'Send call invites and follow-up with contacts',
        'Send a proposed 15-minute call time or scheduling link to anyone who showed interest. If nobody has agreed to a call yet, send a polite follow-up to unread contacts and document the objections or reasons given.',
        'Written notes on scheduling links sent, call outcomes, or objections logged',
        'You control whether you invite interested leads and follow up; you do not control whether strangers agree to a call today. Documenting the outcome keeps the week moving.',
        'TEXT',
        [{ type: 'min_words', count: 100 }],
        1.5,
      ),
      day(
        7,
        'Audit your outreach conversion funnel',
        'Review the people you found, messages you sent, replies, conversations and demos. Identify where drop-offs occurred and write the single change for next week.',
        'Your funnel breakdown and the single change you will test next',
        'Measuring where the outreach funnel leaked tells you whether to change the target list, the message, or the pitch.',
        'TEXT',
        [{ type: 'min_words', count: 150 }],
        1,
      ),
    ];
  }

  return [
    day(
      1,
      'Find 20 people talking about this problem',
      `Search ${channel} using the search phrases on your People page. Collect links to 20 people or threads where somebody actively describes this problem or complains about current workarounds. Do not pitch anybody today.`,
      '20 URLs, one per line',
      `You cannot talk to ${who} as an abstract category. Today turns the category into 20 specific people or discussions you can point at.`,
      'TEXT',
      host
        ? [
            { type: 'min_urls', count: 20 },
            { type: 'urls_on_host', value: host, count: 12 },
          ]
        : [{ type: 'min_urls', count: 20 }],
      2,
    ),
    day(
      2,
      'Leave 10 genuinely useful public replies',
      `Go to 10 of yesterday's threads on ${channel}. Leave an honest, peer-level comment that actually solves their question or shares an insight. Do NOT drop links or pitch your product.`,
      '10 public comment URLs',
      'Follow community rules. A helpful reply can start a conversation without a sales pitch.',
      'TEXT',
      host
        ? [
            { type: 'min_urls', count: 10 },
            { type: 'urls_on_host', value: host, count: 6 },
          ]
        : [{ type: 'min_urls', count: 10 }],
      2,
    ),
    day(
      3,
      'Start 5 direct conversations',
      'Reach out directly to 5 people who posted or engaged on those threads. Reference what they specifically said and ask an open question about how they currently handle the problem.',
      'Private notes on five conversation starters',
      'Starting 5 genuine 1-on-1 conversations about their workflow beats sending 50 blast messages that get ignored.',
      'SCREENSHOT',
      [],
      1.5,
    ),
    day(
      4,
      'Talk to respondents and learn what they struggle with',
      'Have conversations with anyone who replied. Ask what tools they tried, why they stopped, and what their current workaround costs them. Summarize what you heard. If nobody replied, review your questions and write two possible revisions.',
      'Conversation notes or a review of unanswered messages',
      'Listening before pitching prevents you from building features nobody asked for and gives you the exact vocabulary your buyers use.',
      'TEXT',
      [{ type: 'min_words', count: 150 }],
      1.5,
    ),
    day(
      5,
      'Invite 3 relevant people to try it',
      'Pick 3 people who expressed clear interest or frustration in their conversations. Invite them to try your product. If nobody has shown interest, draft three invitations and keep them unsent.',
      'Three personal invitations sent or drafted',
      'A relevant invitation connects the product to something the person has already described.',
      'SCREENSHOT',
      [],
      1,
    ),
    day(
      6,
      'Follow up with everyone who showed interest',
      'Review the thread first. If a follow-up is welcome, send one short note. Otherwise record why you chose to stop.',
      'A record of follow-ups or decisions to stop',
      'Respect a decline and avoid repeated reminders.',
      'SCREENSHOT',
      [],
      1,
    ),
    day(
      7,
      'Audit your conversion funnel and decide next move',
      'Review your numbers across the week: how many you found, contacted, engaged, and invited to try it (e.g. 20 found → 10 contacted → 5 replied → 2 tried). Identify the bottleneck and write the single change you will test next week.',
      'Your funnel conversion breakdown and the single change you will test next',
      'A week without an audit is a week you cannot learn from. Measuring where the funnel leaked tells you whether to change the message, the channel, or the product.',
      'TEXT',
      [{ type: 'min_words', count: 150 }],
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
