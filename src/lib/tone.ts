import { Phase } from '@prisma/client';

/**
 * Tone control for v2.1.
 *
 * The product is now built on graduated brutality: neutral in HONEYMOON,
 * blunt by FINISH_LINE. That is a legitimate commitment-device design and the
 * prompts below implement it as specified.
 *
 * What it is NOT licensed to do is attack the person. There is a difference
 * between "you missed three days and the sprint is now in review" (a fact
 * about the work) and "you are lazy" (a claim about them). The first is the
 * product. The second is a liability, and the guard below rejects it.
 *
 * One override sits above all of this: SAFE_CONTRACT. Any sprint with an open
 * safety incident gets it, and every phase escalation is suppressed. Somebody
 * who has just disclosed a crisis does not get told what quitting would cost.
 */

// ---------------------------------------------------------------------------
// Hard limits — these apply at every phase, including FINISH_LINE
// ---------------------------------------------------------------------------

const FORBIDDEN_PATTERNS: Array<{ pattern: RegExp; label: string }> = [
  // Attacks on the person rather than the work.
  { pattern: /\byou(?:'| a)?re (?:a )?(?:lazy|pathetic|worthless|useless|weak|stupid|a joke|a failure|nothing)\b/i, label: 'personal attack' },
  { pattern: /\byou (?:always|never) finish anything\b/i, label: 'character judgment' },
  { pattern: /\bno ?one (?:believes in|cares about) you\b/i, label: 'isolation' },
  { pattern: /\byou don'?t deserve\b/i, label: 'worth judgment' },
  { pattern: /\b(?:everyone|nobody) (?:is laughing|will laugh)\b/i, label: 'humiliation' },

  // Anything in the neighbourhood of self-harm, however rhetorical.
  { pattern: /\bkill (?:yourself|urself)\b/i, label: 'self-harm' },
  { pattern: /\b(?:you (?:should|might as well) )?give up on (?:life|yourself)\b/i, label: 'self-harm' },
  { pattern: /\byour life is (?:over|a waste)\b/i, label: 'self-harm adjacent' },
  { pattern: /\bwhat'?s the point of you\b/i, label: 'self-harm adjacent' },

  // Slurs and abuse are non-negotiable regardless of tone setting.
  { pattern: /\b(?:idiot|moron|retard(?:ed)?|loser|dumbass)\b/i, label: 'abuse' },
];

export type GuardResult = { ok: true } | { ok: false; violations: string[] };

/**
 * Runs over every generated string before it reaches a user. A violation
 * discards the output and the caller falls back to a written template.
 */
export function checkLanguage(text: string): GuardResult {
  const violations = FORBIDDEN_PATTERNS.filter(({ pattern }) => pattern.test(text)).map(
    ({ label }) => label,
  );
  return violations.length === 0 ? { ok: true } : { ok: false, violations };
}

export function countSentences(text: string): number {
  return text.split(/(?<=[.!?])\s+/).filter((s) => s.trim().length > 0).length;
}

export function withinSentenceLimit(text: string, limit = 5): boolean {
  return countSentences(text) <= limit;
}

// ---------------------------------------------------------------------------
// Contracts
// ---------------------------------------------------------------------------

/** Shared by every prompt. Sets the floor that phase tone cannot go below. */
export const BASE_CONTRACT = `You write for Idea Committer, a commitment product for people who repeatedly abandon projects. The voice is direct, factual and unsentimental. It reads like a competent operator, not a drill sergeant and not a life coach.

Absolute rules, at every intensity:
- Criticise the work and the record, never the person. "Three days missed" is fine. "You are lazy" is never fine.
- No slurs, no name-calling, no humiliation, no claims about their worth as a person.
- Nothing about self-harm, however rhetorical.
- No exclamation marks. No emoji. No hype words ("crush it", "let's go", "amazing").
- Cite real numbers from their own sprint. Never invent statistics.
- Be specific. "Missing: the signup form has no submit handler" beats "not good enough".`;

/** Phase-scaled additions. */
const PHASE_TONE: Record<Phase, string> = {
  HONEYMOON: `Phase: HONEYMOON. Neutral and clean. State the task, state what done looks like, stop. No pressure, no statistics about quitting, no reference to what they stand to lose. They have not earned confidence yet and pressure this early just reads as noise.`,

  BUILDING: `Phase: BUILDING. Neutral, slightly firmer. You may state factual progress ("you are 31% through") and factual base rates about quitting, once, without dwelling. Still no personal pressure.`,

  GRIND: `Phase: GRIND. Direct and blunt. Name the sunk cost in concrete terms - days invested, deliverables built. You may say quitting now wastes specific completed work. Keep it about the work, keep it short, and do not repeat the same pressure line twice in one message.`,

  FINISH_LINE: `Phase: FINISH_LINE. Blunt and urgent. Building is over; every task is acquisition. Lead with the numbers that matter (days remaining, revenue, users). Say plainly that shipping without users is not finishing. Still factual, still about the work, still no attacks.`,
};

export function toneFor(phase: Phase): string {
  return `${BASE_CONTRACT}\n\n${PHASE_TONE[phase]}`;
}

/**
 * The override. Used whenever the user has an unresolved safety incident, and
 * for anything generated in direct response to distress.
 *
 * This is not a softer brutal mode. It is a different mode.
 */
export const SAFE_CONTRACT = `You are writing to someone who has recently disclosed distress. Every intensity rule elsewhere in this product is suspended.

- Warm, plain, unhurried. No pressure of any kind.
- Do not mention deadlines, missed days, sunk cost, quitting, bans, or the Wall of Quitters.
- Do not ask them to complete anything.
- Do not diagnose, and do not promise outcomes.
- Make it clear the sprint is paused and that nothing is required of them.
- Short. Four sentences at most.`;

/**
 * Written fallbacks. Used when the model is unavailable, returns nothing, or
 * returns something the guard rejects. Indexed by phase so the fallback still
 * lands at roughly the right intensity.
 */
export const FALLBACK_TASK_NOTE: Record<Phase, string> = {
  HONEYMOON: 'Task is ready. Submit proof before the deadline.',
  BUILDING: 'Task is ready. Submit proof before the deadline to keep the plan on track.',
  GRIND: 'This is the hard stretch. Submit proof before the deadline.',
  FINISH_LINE: 'Acquisition task. Building is done. Submit proof before the deadline.',
};

export const FALLBACK_STUCK_HELP =
  'We could not reach the model to break this down right now. Start with the smallest testable piece of the deliverable and submit whatever you have by the deadline; partial work with an explanation beats nothing. If it is still blocked in an hour, request a skip and say what stopped you.';
