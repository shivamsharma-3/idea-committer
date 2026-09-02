import { TaskStatus, type ExecutionTask, type Sprint } from '@prisma/client';
import { prisma } from './prisma';

/**
 * Moving a day later.
 *
 * Not a skip and not a miss: the work still has to happen, it just happens on
 * a different day, and some other day's work happens now instead. That is the
 * honest shape of "I cannot do this one today" for anybody who is not ill -
 * the alternative the product offered before this existed was to burn a skip,
 * which costs a day of the sprint, or to miss it, which costs more.
 *
 * The whole thing turns on dependencies being real. A plan whose days can be
 * reordered freely was never a plan - it was a list, and a list has no
 * accountability in it because nothing was ever actually blocked on anything.
 * So the swap is constrained by what each day genuinely consumes, and a swap
 * that would break the chain is refused with the reason.
 */

export const MAX_DEFERS_PER_TASK = 2;
export const MAX_DEFERS_PER_SPRINT = 4;

export type DeferOutcome =
  | { ok: true; movedTo: number; swappedWith: { dayNumber: number; title: string } }
  | {
      ok: false;
      reason:
        | 'not_deferrable'
        | 'task_limit'
        | 'sprint_limit'
        | 'nothing_eligible'
        | 'blocks_everything';
      message: string;
    };

type Candidate = Pick<
  ExecutionTask,
  'id' | 'dayNumber' | 'taskTitle' | 'dependsOn' | 'status' | 'dueAt' | 'phase'
>;

/**
 * Everything that (transitively) depends on `day`.
 *
 * Deferring past any of these would put a day before the thing it consumes,
 * which is the one reordering that produces an impossible plan rather than
 * merely a rearranged one.
 */
function dependents(day: number, tasks: Candidate[]): Set<number> {
  const found = new Set<number>();
  let changed = true;

  while (changed) {
    changed = false;
    for (const task of tasks) {
      if (found.has(task.dayNumber)) continue;
      if (task.dependsOn.some((d) => d === day || found.has(d))) {
        found.add(task.dayNumber);
        changed = true;
      }
    }
  }
  return found;
}

/**
 * Swaps a day with the earliest later day that can legally take its place.
 *
 * A swap rather than a shift, deliberately. Shifting everything back by one
 * leaves today with nothing to do, which turns "not this one" into a free day
 * off; swapping means the day still asks for something, just something else.
 * That is the difference between rescheduling and quietly not working.
 */
export async function deferTask(sprint: Sprint, taskId: string): Promise<DeferOutcome> {
  const tasks = await prisma.executionTask.findMany({
    where: { sprintId: sprint.id },
    orderBy: { dayNumber: 'asc' },
    select: {
      id: true,
      dayNumber: true,
      taskTitle: true,
      dependsOn: true,
      status: true,
      dueAt: true,
      phase: true,
    },
  });

  const task = tasks.find((t) => t.id === taskId);
  if (!task) {
    return { ok: false, reason: 'not_deferrable', message: 'No such day.' };
  }
  if (task.status !== TaskStatus.UNLOCKED && task.status !== TaskStatus.IN_PROGRESS) {
    return {
      ok: false,
      reason: 'not_deferrable',
      message: 'Only the day that is currently open can be moved.',
    };
  }

  const deferCount = await prisma.executionTask.aggregate({
    where: { sprintId: sprint.id },
    _sum: { deferCount: true },
  });
  const usedInSprint = deferCount._sum.deferCount ?? 0;

  const current = await prisma.executionTask.findUnique({
    where: { id: taskId },
    select: { deferCount: true },
  });

  if ((current?.deferCount ?? 0) >= MAX_DEFERS_PER_TASK) {
    return {
      ok: false,
      reason: 'task_limit',
      message: `This day has already been moved ${MAX_DEFERS_PER_TASK} times. Moving it again is how it never happens.`,
    };
  }
  if (usedInSprint >= MAX_DEFERS_PER_SPRINT) {
    return {
      ok: false,
      reason: 'sprint_limit',
      message: `You have moved ${MAX_DEFERS_PER_SPRINT} days already, which is the limit for this sprint.`,
    };
  }

  const blocked = dependents(task.dayNumber, tasks);

  /*
   * The earliest later day that:
   *   - is still ahead (locked, not done, not missed),
   *   - does not depend on this day, directly or through a chain,
   *   - has no unmet dependency that this day was going to satisfy.
   *
   * The last condition is the one that matters. Pulling day 9 forward into
   * today's slot is only honest if everything day 9 consumes already exists.
   */
  const done = new Set(
    tasks
      .filter((t) => t.status === TaskStatus.COMPLETED || t.status === TaskStatus.OVERRIDDEN)
      .map((t) => t.dayNumber),
  );

  const candidate = tasks.find(
    (t) =>
      t.dayNumber > task.dayNumber &&
      t.status === TaskStatus.LOCKED &&
      !blocked.has(t.dayNumber) &&
      t.dependsOn.every((d) => done.has(d)),
  );

  if (!candidate) {
    // Distinguishing these two is worth the branch: "everything left needs
    // this first" is a fact about the plan that explains why the button did
    // nothing, and "nothing is left" is a different fact entirely.
    const anyLater = tasks.some(
      (t) => t.dayNumber > task.dayNumber && t.status === TaskStatus.LOCKED,
    );
    return anyLater
      ? {
          ok: false,
          reason: 'blocks_everything',
          message:
            'Every remaining day needs this one first, so there is nothing that could take its place today. If you genuinely cannot do it, use "I am stuck" or a skip.',
        }
      : {
          ok: false,
          reason: 'nothing_eligible',
          message: 'There are no later days left to swap with.',
        };
  }

  /*
   * Swap the positions, not the content.
   *
   * dayNumber carries a unique constraint with sprintId, so the two updates
   * cannot simply be applied in sequence - the first would collide with the
   * row it is about to replace. Parking one on a negative number inside the
   * transaction avoids the collision without dropping the constraint, which
   * is what actually guarantees a sprint can never hold two day 4s.
   */
  const park = -task.dayNumber;

  await prisma.$transaction([
    prisma.executionTask.update({ where: { id: task.id }, data: { dayNumber: park } }),
    prisma.executionTask.update({
      where: { id: candidate.id },
      data: {
        dayNumber: task.dayNumber,
        dueAt: task.dueAt,
        phase: task.phase,
        // The day that moves forward becomes today, and today is open.
        status: TaskStatus.UNLOCKED,
      },
    }),
    prisma.executionTask.update({
      where: { id: task.id },
      data: {
        dayNumber: candidate.dayNumber,
        dueAt: candidate.dueAt,
        phase: candidate.phase,
        status: TaskStatus.LOCKED,
        deferCount: { increment: 1 },
      },
    }),
  ]);

  return {
    ok: true,
    movedTo: candidate.dayNumber,
    swappedWith: { dayNumber: candidate.dayNumber, title: candidate.taskTitle },
  };
}

/**
 * How a day's dependencies are doing, for showing on the day itself.
 *
 * A dependency that is done is reassurance; one that was missed is the single
 * most useful thing the page can say, because it explains why today feels
 * impossible without the person having to work it out.
 */
export type DependencyState = {
  dayNumber: number;
  title: string;
  status: TaskStatus;
};

export async function dependencyStates(
  sprintId: string,
  dependsOn: number[],
): Promise<DependencyState[]> {
  if (dependsOn.length === 0) return [];

  const rows = await prisma.executionTask.findMany({
    where: { sprintId, dayNumber: { in: dependsOn } },
    orderBy: { dayNumber: 'asc' },
    select: { dayNumber: true, taskTitle: true, status: true },
  });

  return rows.map((row) => ({
    dayNumber: row.dayNumber,
    title: row.taskTitle,
    status: row.status,
  }));
}
