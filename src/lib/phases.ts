import { Phase } from '@prisma/client';

/**
 * The graduated-brutality curve, in one place.
 *
 * Every consequence in the product keys off phase, so the boundaries and the
 * rules they imply live here rather than being re-derived at each call site.
 */

export const PHASE_ORDER: Phase[] = [
  Phase.HONEYMOON,
  Phase.BUILDING,
  Phase.GRIND,
  Phase.FINISH_LINE,
];

export const PHASE_LABEL: Record<Phase, string> = {
  HONEYMOON: 'Honeymoon',
  BUILDING: 'Building',
  GRIND: 'The Grind',
  FINISH_LINE: 'The Finish Line',
};

/**
 * What each phase is for, in the user's terms.
 *
 * Written to be read before day one. Someone who can see that the last quarter
 * is acquisition, and that the middle is meant to be the hard part, is
 * following a shape they understand. Someone who only ever sees today's task
 * is following orders - and quits on day nine without knowing why the work
 * suddenly got heavier.
 */
export const PHASE_PURPOSE: Record<Phase, string> = {
  HONEYMOON:
    'Small, finishable days while the habit forms. Everything here is visibly done inside an hour, deliberately - momentum is the only thing being built.',
  BUILDING:
    'Real work starts. Multi-step days that leave something behind which did not exist before, while the routine is still new enough to need protecting.',
  GRIND:
    'The longest stretch and the hardest. This is where the thing actually gets made, where proof is checked most strictly, and where nearly everyone who quits, quits.',
  FINISH_LINE:
    'No building. Every day here puts it in front of people who could pay: launches, posts, outreach, listings. A finished thing nobody has seen is not finished.',
};

/** Cumulative upper bound of each phase, as a fraction of total tasks. */
const PHASE_BOUNDS: Array<{ phase: Phase; upTo: number }> = [
  { phase: Phase.HONEYMOON, upTo: 0.1 },
  { phase: Phase.BUILDING, upTo: 0.3 },
  { phase: Phase.GRIND, upTo: 0.75 },
  { phase: Phase.FINISH_LINE, upTo: 1 },
];

/**
 * How many tasks each phase gets, given `total`.
 *
 * The proportions are the intent; one task per phase is the guarantee. Reading
 * the bounds directly, as this used to, silently deleted the Honeymoon from
 * any plan shorter than ten days: a seven-day sprint opened in BUILDING, with
 * standard proof strictness and no gentle start at all. Invisible in the code,
 * extremely visible on day one - and the new seven-day option would have made
 * it the common case rather than the edge case.
 */
export function phaseCounts(total: number): Record<Phase, number> {
  const counts: Record<Phase, number> = {
    HONEYMOON: 0,
    BUILDING: 0,
    GRIND: 0,
    FINISH_LINE: 0,
  };
  if (total <= 0) return counts;

  if (total <= PHASE_ORDER.length) {
    // Fewer days than phases: drop from the front, because a plan with no
    // Finish Line ships nothing to anybody.
    for (let i = 0; i < total; i += 1) {
      counts[PHASE_ORDER[PHASE_ORDER.length - total + i]!] += 1;
    }
    return counts;
  }

  let previous = 0;
  for (const { phase, upTo } of PHASE_BOUNDS) {
    const boundary = Math.round(upTo * total);
    counts[phase] = Math.max(1, boundary - previous);
    previous += counts[phase];
  }

  // Rounding plus the per-phase floor can overshoot or undershoot. Settle the
  // difference against the Grind, which is the phase meant to absorb it.
  const drift = total - PHASE_ORDER.reduce((sum, phase) => sum + counts[phase], 0);
  counts[Phase.GRIND] = Math.max(1, counts[Phase.GRIND] + drift);

  // If the Grind alone could not absorb it, trim from the back until it fits.
  let over = PHASE_ORDER.reduce((sum, phase) => sum + counts[phase], 0) - total;
  for (let i = PHASE_ORDER.length - 1; i >= 0 && over > 0; i -= 1) {
    const phase = PHASE_ORDER[i]!;
    const take = Math.min(over, counts[phase] - 1);
    counts[phase] -= take;
    over -= take;
  }

  return counts;
}

/**
 * Which phase task `index` (0-based) falls in, given `total` tasks.
 * Guarantees at least one task per phase whenever there are enough days.
 */
export function phaseForIndex(index: number, total: number): Phase {
  if (total <= 0) return Phase.HONEYMOON;

  const counts = phaseCounts(total);
  let cursor = 0;
  for (const phase of PHASE_ORDER) {
    cursor += counts[phase];
    if (index < cursor) return phase;
  }
  return Phase.FINISH_LINE;
}

/** Task index ranges per phase, used to render the timeline. */
export function phaseRanges(total: number): Array<{ phase: Phase; start: number; end: number }> {
  const ranges: Array<{ phase: Phase; start: number; end: number }> = [];
  for (let i = 0; i < total; i += 1) {
    const phase = phaseForIndex(i, total);
    const last = ranges[ranges.length - 1];
    if (last && last.phase === phase) last.end = i;
    else ranges.push({ phase, start: i, end: i });
  }
  return ranges;
}

// ---------------------------------------------------------------------------
// Consequences
// ---------------------------------------------------------------------------

export type PhaseRules = {
  /** Consecutive misses before the sprint is sent to review. */
  missesBeforeReview: number;
  /** Consecutive misses that fail the sprint outright, no review. */
  missesBeforeFailure: number;
  /** Review is a 48-hour human-ish window rather than an instant verdict. */
  reviewIsGraceful: boolean;
  /** Hours the quit-undo link stays live. Zero means no undo at all. */
  undoWindowHours: number;
  /** How exactly proof must match the deliverable. */
  proofStrictness: 'lenient' | 'standard' | 'exact' | 'evidence-required';
  /** Phase 1-2 open a modal; Phase 3-4 use an inline field. */
  stuckHelpStyle: 'modal' | 'inline';
  /** Label on the quit button. */
  quitLabel: string;
};

const RULES: Record<Phase, PhaseRules> = {
  HONEYMOON: {
    missesBeforeReview: 3,
    missesBeforeFailure: Number.POSITIVE_INFINITY,
    reviewIsGraceful: true,
    undoWindowHours: 24,
    proofStrictness: 'lenient',
    stuckHelpStyle: 'modal',
    quitLabel: 'I want to quit',
  },
  BUILDING: {
    missesBeforeReview: 3,
    missesBeforeFailure: Number.POSITIVE_INFINITY,
    reviewIsGraceful: true,
    undoWindowHours: 24,
    proofStrictness: 'standard',
    stuckHelpStyle: 'modal',
    quitLabel: 'I want to quit (you are almost halfway)',
  },
  GRIND: {
    // Two misses in the Grind opens review immediately; a third ends it.
    missesBeforeReview: 2,
    missesBeforeFailure: 3,
    reviewIsGraceful: false,
    undoWindowHours: 12,
    proofStrictness: 'exact',
    stuckHelpStyle: 'inline',
    quitLabel: 'I want to quit (you have come too far)',
  },
  FINISH_LINE: {
    missesBeforeReview: 2,
    missesBeforeFailure: 3,
    reviewIsGraceful: false,
    undoWindowHours: 0,
    proofStrictness: 'evidence-required',
    stuckHelpStyle: 'inline',
    quitLabel: 'I want to quit',
  },
};

export function rulesFor(phase: Phase): PhaseRules {
  return RULES[phase];
}

/** Phase 4's quit label carries the day count, so it is built per sprint. */
export function quitLabelFor(phase: Phase, daysRemaining: number): string {
  if (phase === Phase.FINISH_LINE) {
    return `I want to quit (${daysRemaining} ${daysRemaining === 1 ? 'day' : 'days'} left. Seriously?)`;
  }
  return RULES[phase].quitLabel;
}

export const MAX_SKIPS = 3;

/**
 * Pausing.
 *
 * One pause, up to two weeks. Both numbers matter: unlimited pausing turns the
 * commitment device into a to-do list you can mute, and a pause you can never
 * take turns one bad fortnight into a failed sprint and a ban. Once is
 * a life event; twice is a habit forming, and the habit is the thing this
 * product exists to break.
 *
 * A paused sprint is swept by nothing and mailed nothing, so the ceiling is
 * also what stops a sprint sitting in limbo forever.
 */
export const MAX_PAUSES = 1;
export const MAX_PAUSE_DAYS = 14;

export const MAX_RESUBMISSIONS = 2;
/**
 * How long quitting locks you out of starting another sprint.
 *
 * Long enough to mean something, short enough to come back from. The ban is
 * what makes the commitment a commitment rather than a preference - but a
 * quarter of a year is punishment rather than friction, and someone who cannot
 * return for three months does not return at all.
 */
export const BAN_DAYS = 15;
export const EXTENSION_DAYS = 7;
export const REVIEW_WINDOW_HOURS = 48;
/** A suspicious proof gets one hour to be clarified before it counts as missed. */
export const SUSPICION_WINDOW_HOURS = 1;

/**
 * Sprint length.
 *
 * The floor is seven because the deadline is now the sprinter's choice rather
 * than the planner's, and "one week" is the honest answer for a real class of
 * things - a landing page, a first video, five customer interviews. Refusing
 * to plan those, or quietly inflating them to fourteen days to satisfy a
 * constant, is how a plan starts lying on the first screen.
 *
 * The task floor moves with it: a seven-day sprint has seven tasks, not
 * twenty-five. The old MIN_TASKS = 25 was a duration floor wearing a
 * different name.
 */
export const MIN_SPRINT_DAYS = 7;
export const MAX_SPRINT_DAYS = 45;
export const MIN_TASKS = 5;
export const MAX_TASKS = 50;

/** The deadlines offered in onboarding. Custom is clamped to the bounds above. */
export const DURATION_CHOICES = [7, 14, 30] as const;

// ---------------------------------------------------------------------------
// Seriousness
// ---------------------------------------------------------------------------

/**
 * What the sprinter said about themselves in onboarding.
 *
 * This is a self-report, and it is treated as one: it sets the DEFAULTS the
 * first commitment is built from, and it is never used to judge anyone or to
 * gate a feature. Somebody who says they are exploring is not given a softer
 * verdict on their proof - they are given a shorter sprint and a quieter tone,
 * which is a different thing entirely.
 */
export type SeriousnessConfig = {
  label: string;
  /** Shown under the option, in the second person. */
  blurb: string;
  /** Default deadline when they do not pick one. */
  defaultDays: number;
  /** Default privacy. Exploring should not land on the wall by accident. */
  defaultIntensity: 'PRIVATE' | 'ACCOUNTABLE' | 'PUBLIC';
  /** Whether quitting carries the lockout. Exploring is a trial, not a vow. */
  bindsToBan: boolean;
};

export const SERIOUSNESS: Record<'EXPLORING' | 'WANT_IT' | 'COMMITTED', SeriousnessConfig> = {
  EXPLORING: {
    label: 'Just exploring',
    blurb:
      'A short run to find out whether this is real. Nothing is published, and stopping costs you nothing.',
    defaultDays: 7,
    defaultIntensity: 'PRIVATE',
    bindsToBan: false,
  },
  WANT_IT: {
    label: 'I really want this done',
    blurb:
      'A full plan with proof on every day. You can stop, and stopping has a cost you can see in advance.',
    defaultDays: 14,
    defaultIntensity: 'PRIVATE',
    bindsToBan: true,
  },
  COMMITTED: {
    label: "I'm committing to finishing it",
    blurb:
      'The whole mechanism. Someone else can watch, the last quarter is acquisition only, and quitting goes on the record.',
    defaultDays: 30,
    defaultIntensity: 'ACCOUNTABLE',
    bindsToBan: true,
  },
};

/** The daily time budgets offered in onboarding, in minutes. */
export const TIME_BUDGETS = [
  { minutes: 22, label: '15–30 min/day', hint: 'Small, single-step days.' },
  { minutes: 45, label: '30–60 min/day', hint: 'One real deliverable a day.' },
  { minutes: 90, label: '1–2 hours/day', hint: 'Multi-step days from the start.' },
  { minutes: 150, label: '2+ hours/day', hint: 'The plan will assume you mean it.' },
] as const;

/**
 * What a miss costs right now.
 *
 * Returns the action the caller should take. Kept pure so the hourly sweeper
 * and the admin override path cannot disagree about the outcome.
 */
export type MissOutcome =
  | { action: 'warn'; missesLeft: number }
  | { action: 'review'; graceful: boolean }
  | { action: 'fail' };

export function outcomeForMiss(phase: Phase, consecutiveMisses: number): MissOutcome {
  const rules = RULES[phase];

  if (consecutiveMisses >= rules.missesBeforeFailure) {
    return { action: 'fail' };
  }
  if (consecutiveMisses >= rules.missesBeforeReview) {
    return { action: 'review', graceful: rules.reviewIsGraceful };
  }
  return { action: 'warn', missesLeft: rules.missesBeforeReview - consecutiveMisses };
}
