import { TaskStatus, type Sprint } from '@prisma/client';
import { prisma } from './prisma';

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
