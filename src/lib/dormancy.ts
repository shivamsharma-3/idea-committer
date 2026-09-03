import { SprintStatus, TaskStatus, type Sprint } from '@prisma/client';
import { prisma } from './prisma';
import type { MissedStage } from './email/templates';

/**
 * People who stop opening the emails.
 *
 * This is a different failure from quitting, and the product had no answer to
 * it at all. Somebody who forgot kept receiving the same daily task email into
 * a void, accrued misses until the sprint failed, and the first message that
 * acknowledged any of it was "your sprint has ended". The warm re-engagement
 * ladder for exactly this case had been written months earlier and was never
 * called from anywhere.
 *
 * Two things have to be true at once, and they pull against each other:
 *
 *   Coming back has to be easy, because most silence is forgetting rather
 *   than deciding, and somebody returning on day nine should not face a wall
 *   of missed days and a dead sprint.
 *
 *   Silence must not become the CHEAPEST exit. It already was: quitting costs
 *   a lockout and a wall entry, and vanishing cost neither. A design that also
 *   paused the sprint for absentees would have made "just stop opening it" the
 *   dominant strategy, which is the exact behaviour this product exists to
 *   end.
 *
 * So the consequences are untouched. What changes is the message: after the
 * second silent day the daily task email stops and this ladder takes over -
 * shorter, no task, one question - and it says plainly what is coming and how
 * to stop it. Nobody is punished more, and nobody is surprised.
 */

/**
 * How many consecutive silent days each stage speaks at.
 *
 * Front-loaded on purpose. The gap between "missed one day" and "gone" is
 * about seventy-two hours; a message on day five that would have worked on day
 * two is a message to somebody who has already rewritten the story into "I
 * stopped doing that".
 */
const LADDER: Array<{ atMisses: number; stage: MissedStage }> = [
  { atMisses: 2, stage: 'day2' },
  { atMisses: 3, stage: 'day3' },
  { atMisses: 5, stage: 'day5' },
  { atMisses: 7, stage: 'day7' },
  { atMisses: 10, stage: 'dormant' },
];

/** The last rung. After this the product stops emailing about this sprint. */
export const FINAL_STAGE: MissedStage = 'dormant';

/**
 * Which rung this sprint is on, or null when it is not silent.
 *
 * Keyed to CONSECUTIVE misses rather than to time since the last login, so a
 * weekday-only sprint is not called dormant over a normal weekend.
 */
export function stageFor(consecutiveMisses: number): MissedStage | null {
  let found: MissedStage | null = null;
  for (const rung of LADDER) {
    if (consecutiveMisses >= rung.atMisses) found = rung.stage;
  }
  return found;
}

/** True once the ladder has said everything it has to say. */
export function isDormant(consecutiveMisses: number): boolean {
  return stageFor(consecutiveMisses) === FINAL_STAGE;
}

/**
 * Whether somebody is silent rather than struggling.
 *
 * Anyone who has used stuck, a skip, a pause or a dispute in this sprint is
 * present and having a hard time - a different person entirely from one who
 * has stopped opening the email, and the wrong person to send "we missed you"
 * to. They get the review flow, which is built for them.
 */
export async function hasEngaged(sprintId: string): Promise<boolean> {
  const [stuck, skips, proofs] = await Promise.all([
    prisma.stuckDay.count({ where: { task: { sprintId } } }),
    prisma.skipRequest.count({ where: { sprintId } }),
    prisma.proofSubmission.count({ where: { task: { sprintId } } }),
  ]);
  return stuck + skips + proofs > 0;
}

/**
 * Whether a finished sprint should leave a public record.
 *
 * The gap this closes: the wall entry was written only by the quit route, so
 * abandoning a Public sprint by vanishing left no trace while abandoning it
 * honestly did. That made the honest exit the expensive one and turned Public
 * into a promise the product only kept against people who kept their word.
 *
 * This is not a new penalty. It is the consequence they read and chose before
 * day one, applied to the way people actually leave.
 */
export function shouldPublish(sprint: Pick<Sprint, 'intensityLevel'>): boolean {
  return sprint.intensityLevel === 'PUBLIC';
}

/**
 * The line a wall entry needs when nobody wrote a reason, because nobody was
 * there to write one. Said flatly - inventing a motive for somebody's silence
 * would be putting words in their mouth on a public page.
 */
export const SILENT_EXIT_REASON = 'Stopped without saying why.';

/** Where the sprint got to, for the entry and for the closing email. */
export async function progressOf(sprintId: string) {
  const tasks = await prisma.executionTask.findMany({
    where: { sprintId },
    select: { status: true },
  });
  const done = tasks.filter(
    (t) => t.status === TaskStatus.COMPLETED || t.status === TaskStatus.OVERRIDDEN,
  ).length;
  return { done, total: tasks.length };
}

/** Sprints that are silent enough to hear from the ladder instead of a task. */
export async function silentSprints(now: Date) {
  return prisma.sprint.findMany({
    where: {
      status: SprintStatus.ACTIVE,
      currentDay: { gt: 0 },
      consecutiveMisses: { gte: LADDER[0]!.atMisses },
      user: { marketingOptOut: false },
    },
    include: { user: { select: { id: true, email: true } } },
    // A cap, because this runs hourly and email sending is the slow part.
    take: 200,
  });
}
