import { CampaignPricing, CampaignStage } from '@prisma/client';

/**
 * Which channel to use, decided by arithmetic rather than by a model.
 *
 * Two reasons it is not a model call. The obvious one is cost: the daily token
 * allowance is shared with plan generation, scoring, proof review and research,
 * and channel choice is asked once per campaign by every user.
 *
 * The better one is that a model is worse at this. Channel fit is a function of
 * a handful of facts we already collected - is the buyer publicly identifiable,
 * does anybody pay, how much, does the person have an audience yet - and those
 * facts combine the same way every time. A model asked the same question twice
 * gives two answers, and a channel recommendation that moves between refreshes
 * is not a recommendation.
 *
 * The output is deliberately ONE primary and ONE backup. Ten scored channels is
 * the failure mode: it looks thorough, and it is how somebody ends up doing a
 * bad job of nine things instead of a real job of one.
 */

export type ChannelId =
  | 'reddit'
  | 'linkedin'
  | 'x'
  | 'cold_email'
  | 'communities'
  | 'product_hunt'
  | 'seo'
  | 'youtube'
  | 'partners';

export type ChannelScore = {
  channel: ChannelId;
  label: string;
  /** How well this channel's population matches the stated audience. */
  fit: number;
  /** Can you reach them without already having an audience? */
  reach: number;
  /** Lower is more work. Scored so higher is always better, like the rest. */
  effort: number;
  cost: number;
  /** How fast a first real conversation is plausible. */
  speed: number;
  total: number;
  why: string;
};

type Signals = {
  /** B2B buyers are individually identifiable; consumers usually are not. */
  b2b: boolean;
  /** Anybody paying anything. Changes which channels can justify their cost. */
  paid: boolean;
  /** A recurring price funds slower channels that compound. */
  recurring: boolean;
  /** Developers and designers cluster in public places with searchable text. */
  technical: boolean;
  /** Already has users, so has something to point at and people to ask. */
  hasUsers: boolean;
};

/*
 * Stems, with a leading word boundary only.
 *
 * These were written with a trailing \b as well, which silently made both of
 * them permanently false: "freelanc" followed by \b cannot match "freelance",
 * because the next character is a letter. Every audience therefore scored as
 * consumer and non-technical, and a B2B subscription and a free consumer app
 * got byte-identical channel recommendations - a horoscope with arithmetic
 * behind it.
 */
const B2B =
  /\b(freelanc|agenc|consult|founder|solopreneur|solo preneur|smb|small business|startup|team|manager|owner|recruiter|realtor|coach|accountant|lawyer|dentist|clinic|salon|contractor|landlord|shop owner|b2b|saas)/i;
const TECHNICAL =
  /\b(developer|dev\b|engineer|programmer|coder|designer|indie hacker|maker|devops|data scientist|technical|sysadmin)/i;

function read(input: Intake): Signals {
  const who = `${input.audience} ${input.idealUsers}`;
  return {
    b2b: B2B.test(who),
    paid: input.pricing !== CampaignPricing.FREE,
    recurring: input.pricing === CampaignPricing.SUBSCRIPTION,
    technical: TECHNICAL.test(who),
    hasUsers: input.stage === CampaignStage.SOME_USERS ||
      input.stage === CampaignStage.PAYING ||
      input.stage === CampaignStage.GROWING,
  };
}

export type Intake = {
  audience: string;
  idealUsers: string;
  problem: string;
  alternative: string;
  pricing: CampaignPricing;
  stage: CampaignStage;
  userCount: number;
};

/**
 * Each channel scores itself against the signals.
 *
 * The numbers are opinions, but they are opinions written down once and applied
 * consistently, which is the whole advantage over asking a model per user. The
 * `why` line is what the person actually reads, so it names the specific reason
 * this channel suits THEM rather than describing the channel in general.
 */
const CHANNELS: Array<{
  id: ChannelId;
  label: string;
  score: (s: Signals, i: Intake) => Omit<ChannelScore, 'channel' | 'label' | 'total'>;
}> = [
  {
    id: 'reddit',
    label: 'Reddit',
    score: (s) => ({
      // Reddit is where people complain about problems in public, which is the
      // one thing that matters when you have nobody to talk to yet.
      fit: s.technical ? 9 : s.b2b ? 7 : 8,
      reach: 9,
      effort: 6,
      cost: 10,
      speed: 8,
      why: s.technical
        ? 'Your buyers already discuss this problem publicly, in threads you can search and answer today.'
        : 'People post the problem you solve in their own words, so you can find them without an audience.',
    }),
  },
  {
    id: 'linkedin',
    label: 'LinkedIn',
    score: (s) => ({
      fit: s.b2b ? 9 : 3,
      reach: s.b2b ? 8 : 3,
      effort: 6,
      cost: 9,
      speed: 7,
      why: s.b2b
        ? 'Your buyer has a job title, which means you can list actual named people and message them.'
        : 'Weak fit: consumers are not findable by job title, which is the only thing LinkedIn is good at.',
    }),
  },
  {
    id: 'communities',
    label: 'Niche communities (Discord, Slack, forums)',
    score: (s) => ({
      fit: 8,
      reach: 7,
      effort: 5,
      cost: 10,
      speed: 7,
      why: 'Small rooms where your exact buyer already gathers. Slower to earn a voice in, and far higher signal once you have.',
    }),
  },
  {
    id: 'cold_email',
    label: 'Cold email',
    score: (s) => ({
      fit: s.b2b ? 8 : 2,
      reach: s.b2b ? 7 : 2,
      // List building is real work before a single message goes out.
      effort: 3,
      cost: s.paid ? 7 : 5,
      speed: 5,
      why: s.b2b
        ? 'Works when the buyer is a business, but you build the list first and it is slow to a first reply.'
        : 'Poor fit: consumer cold email is spam, and it will cost you your domain before it finds you a user.',
    }),
  },
  {
    id: 'product_hunt',
    label: 'Product Hunt',
    score: (s) => ({
      fit: s.technical ? 6 : 4,
      // One day, one shot, and it lands on an empty page without an audience.
      reach: s.hasUsers ? 6 : 3,
      effort: 4,
      cost: 9,
      speed: 3,
      why: s.hasUsers
        ? 'A single spike, worth doing once you already have people who will show up for it.'
        : 'One shot with no audience behind it. Launching to nobody is worse than not launching yet.',
    }),
  },
  {
    id: 'x',
    label: 'X / Twitter',
    score: (s) => ({
      fit: s.technical ? 7 : 4,
      // Reach here is a function of an audience you do not have yet.
      reach: s.hasUsers ? 6 : 3,
      effort: 5,
      cost: 10,
      speed: 4,
      why: 'Compounds well and starts at zero. Useful as a place to be seen, not as a way to find your first ten.',
    }),
  },
  {
    id: 'seo',
    label: 'SEO / content',
    score: (s) => ({
      fit: 6,
      reach: 5,
      effort: 3,
      cost: 8,
      // Months, not days. Fine later; useless for a first conversation.
      speed: 1,
      why: 'Months before the first visitor. Worth starting only once you know which words your buyers actually use.',
    }),
  },
  {
    id: 'youtube',
    label: 'YouTube',
    score: () => ({
      fit: 5,
      reach: 4,
      effort: 2,
      cost: 7,
      speed: 2,
      why: 'High effort per unit of reach at this stage. Better once you know the pitch works.',
    }),
  },
  {
    id: 'partners',
    label: 'Partnerships',
    score: (s) => ({
      fit: s.b2b ? 7 : 5,
      reach: s.hasUsers ? 6 : 4,
      effort: 4,
      cost: 9,
      speed: 4,
      why: 'Somebody who already has your audience. Needs something to offer them, which usually means users first.',
    }),
  },
];

/**
 * Weighted so that SPEED TO A FIRST CONVERSATION dominates.
 *
 * At zero users the only thing that matters is talking to somebody this week.
 * Channels that compound beautifully over six months are the right answer to a
 * different question, and recommending one to somebody with no users is how
 * people spend three months writing blog posts nobody reads.
 */
const WEIGHT = { fit: 0.3, reach: 0.25, speed: 0.25, effort: 0.12, cost: 0.08 };

export function scoreChannels(input: Intake): ChannelScore[] {
  const signals = read(input);

  return CHANNELS.map((channel) => {
    const parts = channel.score(signals, input);
    const total =
      parts.fit * WEIGHT.fit +
      parts.reach * WEIGHT.reach +
      parts.speed * WEIGHT.speed +
      parts.effort * WEIGHT.effort +
      parts.cost * WEIGHT.cost;

    return {
      channel: channel.id,
      label: channel.label,
      ...parts,
      total: Math.round(total * 10) / 10,
    };
  }).sort((a, b) => b.total - a.total);
}

/** One to work, one to fall back to. Never a list. */
export function recommend(scores: ChannelScore[]) {
  return { primary: scores[0] ?? null, backup: scores[1] ?? null };
}

// ---------------------------------------------------------------------------
// Where to look
// ---------------------------------------------------------------------------

/**
 * Search strings, built from what they told us.
 *
 * "Post on Reddit" is not advice. A quoted phrase somebody would actually type
 * while having this problem is, and it costs nothing to produce because the
 * person already described the problem and what people do instead.
 */
export function searchQueries(input: Intake): string[] {
  const audience = firstNoun(input.audience);
  const problem = clip(input.problem, 6);
  const alternative = clip(input.alternative, 5);

  return [
    `"${problem}" ${audience}`,
    `${audience} "how do I" ${clip(input.problem, 4)}`,
    alternative ? `"${alternative}" ${audience} frustrating` : '',
    `${audience} "is there a tool" ${clip(input.problem, 3)}`,
    `${audience} "any recommendations" ${clip(input.problem, 3)}`,
    alternative ? `"still using ${alternative}"` : '',
  ].filter(Boolean);
}

/** The audience phrase, minus the filler that makes a search too narrow. */
function firstNoun(audience: string): string {
  return clip(
    audience.replace(/^(for |people who are |anyone who is |mostly )/i, '').split(/[,.(]/)[0]!,
    3,
  );
}

/*
 * Function words a phrase must not end on.
 *
 * Every string here is pasted into a search box, and a fixed word count cuts
 * wherever it lands: "Support leads at B2B SaaS companies" clipped to three
 * words gave "support leads at", and a six-word clip of the problem gave
 * "complaints pile up in slack and". Both are worse than the shorter phrase
 * underneath them - a quoted string ending on a preposition matches nothing,
 * and it reads as though the tool broke. So clip to the budget, then walk back
 * off any hanging connective.
 */
const HANGING = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'so', 'if', 'as', 'at', 'by', 'for', 'from', 'in', 'into',
  'of', 'on', 'to', 'with', 'without', 'that', 'which', 'who', 'when', 'while', 'is', 'are', 'was',
  'were', 'be', 'my', 'our', 'their', 'your', 'its',
]);

function clip(text: string, words: number): string {
  const parts = text
    .toLowerCase()
    .replace(/["'.]/g, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, words);

  // Trailing only. A leading article is harmless in a quoted phrase and load-
  // bearing in one of them: dropping it turned "still using a shared
  // spreadsheet" into "still using shared spreadsheet".
  while (parts.length > 1 && HANGING.has(parts[parts.length - 1]!)) parts.pop();

  return parts.join(' ');
}
