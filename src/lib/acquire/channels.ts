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
  preferred?: boolean;
  why: string;
};

type Signals = {
  /** Corporate B2B buyers findable by professional job title. */
  b2b: boolean;
  /** Solo builders, makers, indie hackers who cluster in forums and social niches. */
  indie: boolean;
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
 * We separate INDIE_BUILDER from corporate B2B. A solo builder or indie hacker
 * is technically a founder, but they do NOT congregate on LinkedIn searching
 * by corporate job titles. Lumping them together previously made LinkedIn the
 * default #2 recommendation for indie hackers, which is absurd.
 */
const INDIE_BUILDER =
  /\b(indie hacker|solo builder|solo maker|side project|bootstrapp|solopreneur|solo preneur|solo founder|indie maker|indiehacker)/i;
const B2B =
  /\b(freelanc|photographer|agenc|consult|founder|smb|small business|startup|team|manager|owner|recruiter|realtor|coach|accountant|lawyer|dentist|clinic|salon|contractor|landlord|shop owner|b2b|enterprise|saas)/i;
const TECHNICAL =
  /\b(developer|dev\b|engineer|programmer|coder|designer|indie hacker|maker|devops|data scientist|technical|sysadmin)/i;

function isLocalService(input: Intake) {
  return /\b(in[- ]person|on[- ]site|neighbou?rhood|pop[- ]up|local pickup|doorstep|house calls?|repotting|photo digitization|bike wash)\b/i.test(
    [input.audience, input.idealUsers, input.problem].join(' '),
  );
}
function read(input: Intake): Signals {
  const who = `${input.audience} ${input.idealUsers} ${input.business?.buyer ?? ''}`;
  const indie = INDIE_BUILDER.test(who);
  return {
    indie,
    b2b: B2B.test(who) && !indie,
    paid: input.pricing !== CampaignPricing.FREE,
    recurring: input.pricing === CampaignPricing.SUBSCRIPTION,
    technical: TECHNICAL.test(who) || indie,
    hasUsers:
      input.stage === CampaignStage.SOME_USERS ||
      input.stage === CampaignStage.PAYING ||
      input.stage === CampaignStage.GROWING,
  };
}

export type Intake = {
  business?: import('./brief').BusinessBrief;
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
    id: 'cold_email',
    label: 'Direct outreach',
    score: (s) => ({
      fit: s.b2b ? 10 : 2,
      reach: s.b2b ? 9 : 2,
      effort: 5,
      cost: s.paid ? 8 : 6,
      speed: s.b2b ? 8 : 4,
      why: s.b2b
        ? 'Find the person responsible for this work on a business website. Ask one specific question about their process.'
        : 'Poor fit: consumer cold email is spam, and it will cost you your domain before it finds you a user.',
    }),
  },
  {
    id: 'linkedin',
    label: 'LinkedIn',
    score: (s) => ({
      fit: s.indie ? 4 : s.b2b ? 9 : 3,
      reach: s.indie ? 4 : s.b2b ? 8 : 3,
      effort: 6,
      cost: 9,
      speed: s.indie ? 4 : 8,
      why: s.indie
        ? 'Weak fit for solo builders: indie hackers congregate in forums, X, and Reddit rather than searching each other on LinkedIn.'
        : s.b2b
          ? 'Your buyer has a professional or corporate title, allowing you to list actual named decision-makers and message them directly.'
          : 'Weak fit: consumers are not findable by job title, which is the only thing LinkedIn is good at.',
    }),
  },
  {
    id: 'reddit',
    label: 'Reddit',
    score: (s) => ({
      fit: s.indie ? 10 : s.technical ? 9 : s.b2b ? 5 : 8,
      reach: s.indie ? 9 : s.b2b ? 6 : 9,
      effort: 6,
      cost: 10,
      speed: s.b2b ? 5 : 8,
      why: s.indie
        ? 'Solo builders and indie hackers actively share their struggles, tools, and side projects in subreddits you can search today.'
        : s.technical
          ? 'Your buyers already discuss this problem publicly, in threads you can search and answer today.'
          : s.b2b
            ? 'Useful for market research and learning how practitioners describe their pain points, rather than direct sales outreach.'
            : 'People post the problem you solve in their own words, so you can find them without an audience.',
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
    id: 'communities',
    label: 'Specialist communities',
    score: (_s, input) => {
      const named = /\b(groups?|forums?|communities|clubs?|meetups?|associations?)\b/i.test(
        input.business?.venue ?? input.idealUsers,
      );
      return {
        fit: named ? 9 : 4,
        reach: named ? 8 : 4,
        effort: 6,
        cost: 9,
        speed: named ? 8 : 4,
        why: named
          ? 'You already have a group to explore. Check its rules and answer a recent question before sharing a link.'
          : 'First confirm that relevant members are active in a group you can join.',
      };
    },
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
      why: 'Find a group that already serves your audience. Offer a useful example its members can try.',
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
    const parts =
      isLocalService(input) && channel.id === 'partners'
        ? {
            fit: 10,
            reach: 9,
            effort: 7,
            cost: 9,
            speed: 9,
            why: 'Ask a nearby club or shop for permission to run one small demonstration. Offer a clear price and a time slot to interested visitors.',
          }
        : channel.score(signals, input);
    const preferred = input.business?.channel === channel.id;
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
      ...(preferred
        ? {
            preferred: true,
            why: 'Your selected channel for ' + input.business!.venue + '. ' + parts.why,
          }
        : {}),
      total: Math.round(total * 10) / 10,
    };
  }).sort((a, b) => b.total - a.total);
}

/** One to work, one to fall back to. Never a list. */
export function recommend(scores: ChannelScore[]) {
  // A high reach score cannot compensate for an audience mismatch.
  const suitable = [
    ...scores.filter((s) => s.preferred),
    ...scores.filter((choice) => !choice.preferred && choice.fit >= 5),
  ];
  return { primary: suitable[0] ?? null, backup: suitable[1] ?? null };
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
function cleanQueryText(text: string): string {
  return text
    .trim()
    .replace(/^["'`]+|["'`]+$/g, '')
    .replace(/^(they use|people use|users use|i use|mostly|currently using|still using)\s+/i, '')
    .replace(/[,;.:]+$/, '')
    .trim();
}

export function searchQueries(input: Intake): string[] {
  const audience = firstNoun(input.audience);
  if (isLocalService(input))
    return [
      audience + ' local clubs',
      audience + ' workshops near me',
      audience + ' neighborhood events',
      audience + ' independent stores',
    ];
  const problem = clip(cleanQueryText(input.problem), 6);
  const shortProblem = clip(cleanQueryText(input.problem), 4);
  const alt = clip(cleanQueryText(input.alternative), 4);

  const queries: string[] = [
    ...(input.business
      ? [
          clip(input.business.buyer, 5) + ' ' + shortProblem,
          clip(input.business.venue, 6) + ' ' + shortProblem,
        ]
      : []),
    `"how do I" ${problem}`,
    `"${problem}" ${audience}`,
    `"is there a tool for" ${shortProblem}`,
    `"any recommendations" ${shortProblem}`,
  ];

  if (alt && alt.length > 2) {
    queries.push(`"alternative to ${alt}" ${audience}`);
    queries.push(`"frustrated with ${alt}"`);
  } else {
    queries.push(`"anyone else struggle with" ${problem}`);
    queries.push(`"${shortProblem}" site:reddit.com`);
  }

  return queries.filter(Boolean);
}

/** The audience phrase, minus the filler that makes a search too narrow. */
function firstNoun(audience: string): string {
  return clip(
    audience
      .replace(/^(for |people who are |anyone who is |mostly |solo |indie )/i, '')
      .split(/[,.(]/)[0]!,
    2,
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
  'a',
  'an',
  'the',
  'and',
  'or',
  'but',
  'so',
  'if',
  'as',
  'at',
  'by',
  'for',
  'from',
  'in',
  'into',
  'of',
  'on',
  'to',
  'with',
  'without',
  'that',
  'which',
  'who',
  'when',
  'while',
  'is',
  'are',
  'was',
  'were',
  'be',
  'my',
  'our',
  'their',
  'your',
  'its',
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
