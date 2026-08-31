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

/** Cumulative upper bound of each phase, as a fraction of total tasks. */
const PHASE_BOUNDS: Array<{ phase: Phase; upTo: number }> = [
  { phase: Phase.HONEYMOON, upTo: 0.1 },
  { phase: Phase.BUILDING, upTo: 0.3 },
  { phase: Phase.GRIND, upTo: 0.75 },
  { phase: Phase.FINISH_LINE, upTo: 1 },
];

/**
 * Which phase task `index` (0-based) falls in, given `total` tasks.
 * Guarantees at least one task per phase for short plans.
 */
export function phaseForIndex(index: number, total: number): Phase {
  if (total <= 0) return Phase.HONEYMOON;
  if (total < PHASE_ORDER.length) {
    return PHASE_ORDER[Math.min(index, PHASE_ORDER.length - 1)]!;
  }

  const fraction = (index + 1) / total;
  for (const { phase, upTo } of PHASE_BOUNDS) {
    if (fraction <= upTo) return phase;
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
export const MAX_RESUBMISSIONS = 2;
export const BAN_DAYS = 90;
export const EXTENSION_DAYS = 7;
export const REVIEW_WINDOW_HOURS = 48;
/** A suspicious proof gets one hour to be clarified before it counts as missed. */
export const SUSPICION_WINDOW_HOURS = 1;

export const MIN_SPRINT_DAYS = 14;
export const MAX_SPRINT_DAYS = 45;
export const MIN_TASKS = 25;
export const MAX_TASKS = 50;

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
