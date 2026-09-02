import {
  Phase,
  Pace,
  SprintStatus,
  TaskStatus,
  type ExecutionTask,
  type Prisma,
  type Sprint,
} from '@prisma/client';
import { prisma } from './prisma';
import { addDays, zonedParts, zonedTimeToUtc } from './time';
import { outcomeForMiss, phaseForIndex, REVIEW_WINDOW_HOURS } from './phases';
import type { GeneratedPlan } from './plan';

/**
 * The running sprint: turning a generated plan into dated tasks, and moving
 * that plan forward one day at a time.
 *
 * Everything here is deliberately pure-ish and shared. The hourly sweeper, the
 * check-in mailer and the proof endpoint all need the same answers to "which
 * task is today's" and "what does a miss cost", and three copies of that would
 * drift within a week. The sweeper is the only writer of miss consequences.
 */

// ---------------------------------------------------------------------------
// Scheduling
// ---------------------------------------------------------------------------

export type Schedule = Pick<
  Sprint,
  'timezone' | 'checkinMinute' | 'scheduleType' | 'customDays'
>;

/** Does this local calendar day receive a task at all? */
function isWorkingDay(weekday: number, schedule: Schedule): boolean {
  switch (schedule.scheduleType) {
    case 'DAILY':
      return true;
    case 'WEEKDAY':
      return weekday >= 1 && weekday <= 5;
    case 'CUSTOM':
      return schedule.customDays.includes(weekday);
    default:
      return true;
  }
}

/**
 * The UTC instant each task day is due, in order.
 *
 * Day numbers count *scheduled* days, not calendar days: on a weekday
 * schedule, day 5 is Friday and day 6 is the following Monday. This is the
 * reason `dueAt` is precomputed and stored rather than derived on read - the
 * sweeper would otherwise have to replay the calendar for every sprint on
 * every pass.
 *
 * A hard stop at 400 iterations keeps a pathological CUSTOM schedule (an empty
 * `customDays` that slipped past validation) from spinning forever.
 */
export function dueDates(start: Date, count: number, schedule: Schedule): Date[] {
  const dates: Date[] = [];
  let cursor = start;

  for (let guard = 0; guard < 400 && dates.length < count; guard += 1) {
    const parts = zonedParts(cursor, schedule.timezone);
    if (isWorkingDay(parts.weekday, schedule)) {
      dates.push(
        zonedTimeToUtc(parts.year, parts.month, parts.day, schedule.checkinMinute, schedule.timezone),
      );
    }
    cursor = addDays(cursor, 1);
  }

  return dates;
}

// ---------------------------------------------------------------------------
// Materialising a plan
// ---------------------------------------------------------------------------

/**
 * Writes a generated plan to the database and re-dates the sprint around it.
 *
 * The end date set during setup assumed 30 days because that is all setup
 * knew. The plan decides the real length, so the sprint's `endDate` and
 * `totalDuration` are corrected here. Skipping this is what would make a
 * 21-day sprint keep telling the user it ends on day 30.
 *
 * One transaction: a plan row without its tasks would leave the dashboard
 * permanently on "your plan is not built yet" with no way to retry.
 */
export async function materialisePlan(
  sprint: Sprint,
  generated: GeneratedPlan,
  pace: Exclude<Pace, 'AI_RECOMMENDED'>,
): Promise<{ planId: string; totalTasks: number; endDate: Date }> {
  const start = sprint.startDate ?? new Date();
  const dates = dueDates(start, generated.tasks.length, sprint);
  const endDate = dates[dates.length - 1] ?? start;

  const planId = await prisma.$transaction(async (tx) => {
    const plan = await tx.executionPlan.create({
      data: {
        sprintId: sprint.id,
        pace,
        totalTasks: generated.tasks.length,
        plan: generated as unknown as Prisma.InputJsonValue,
        rationale: generated.rationale,
      },
    });

    await tx.executionTask.createMany({
      data: generated.tasks.map((task, index) => ({
        planId: plan.id,
        sprintId: sprint.id,
        dayNumber: task.dayNumber,
        phase: task.phase,
        taskTitle: task.taskTitle,
        taskDescription: task.taskDescription,
        deliverable: task.deliverable,
        toolFree: task.toolFree,
        toolFreeUrl: task.toolFreeUrl,
        toolPaid: task.toolPaid,
        toolPaidUrl: task.toolPaidUrl,
        aiRecommended: task.aiRecommended,
        aiRecommendationReason: task.aiRecommendationReason,
        resources: task.resources as unknown as Prisma.InputJsonValue,
        estimatedHours: task.estimatedHours,
        dueAt: dates[index] ?? null,
        // Day 1 is available the moment the plan lands; the rest unlock on
        // their own day. Otherwise someone who set up at 9pm stares at a
        // locked screen until tomorrow morning.
        status: index === 0 ? TaskStatus.UNLOCKED : TaskStatus.LOCKED,
      })),
    });

    await tx.sprint.update({
      where: { id: sprint.id },
      data: {
        totalDuration: generated.totalDays,
        currentDay: 1,
        currentPhase: Phase.HONEYMOON,
        endDate,
      },
    });

    return plan.id;
  });

  return { planId, totalTasks: generated.tasks.length, endDate };
}

// ---------------------------------------------------------------------------
// Reading the current state
// ---------------------------------------------------------------------------

export type SprintProgress = {
  completed: number;
  missed: number;
  remaining: number;
  total: number;
};

export function summarise(tasks: Pick<ExecutionTask, 'status'>[]): SprintProgress {
  let completed = 0;
  let missed = 0;
  for (const task of tasks) {
    if (task.status === TaskStatus.COMPLETED || task.status === TaskStatus.OVERRIDDEN) completed += 1;
    else if (task.status === TaskStatus.MISSED) missed += 1;
  }
  return { completed, missed, remaining: tasks.length - completed - missed, total: tasks.length };
}

/**
 * The task the user is being asked for right now.
 *
 * Preference order matters: an unlocked earlier day beats a later one, so
 * somebody who is behind is pointed at the oldest thing still open rather than
 * at today's, which they cannot sensibly do first.
 */
export async function currentTask(sprintId: string): Promise<ExecutionTask | null> {
  return prisma.executionTask.findFirst({
    where: {
      sprintId,
      status: { in: [TaskStatus.UNLOCKED, TaskStatus.IN_PROGRESS, TaskStatus.DISPUTED] },
    },
    orderBy: { dayNumber: 'asc' },
  });
}

// ---------------------------------------------------------------------------
// Moving the sprint forward
// ---------------------------------------------------------------------------

export type SweepResult = {
  sprintId: string;
  unlocked: number;
  missed: number;
  outcome: 'running' | 'review' | 'failed' | 'completed';
};

/**
 * One sprint's worth of housekeeping. Idempotent: running it twice in the same
 * hour changes nothing the second time, which matters because external
 * schedulers do fire twice.
 *
 * Order is load-bearing. Misses are counted before unlocking, so a task that
 * came due in the same pass is not marked missed the instant it appears.
 */
export async function sweepSprint(sprint: Sprint, now = new Date()): Promise<SweepResult> {
  const tasks = await prisma.executionTask.findMany({
    where: { sprintId: sprint.id },
    orderBy: { dayNumber: 'asc' },
  });

  if (tasks.length === 0) {
    return { sprintId: sprint.id, unlocked: 0, missed: 0, outcome: 'running' };
  }

  // ---- Misses -------------------------------------------------------------
  // A task is missed once the NEXT task's due time has passed: the user gets
  // the whole of their day, not until the moment the email arrived.
  const newlyMissed: ExecutionTask[] = [];
  for (let i = 0; i < tasks.length; i += 1) {
    const task = tasks[i]!;
    if (task.status !== TaskStatus.UNLOCKED && task.status !== TaskStatus.IN_PROGRESS) continue;

    const deadline = tasks[i + 1]?.dueAt ?? sprint.endDate;
    if (deadline && deadline.getTime() <= now.getTime()) newlyMissed.push(task);
  }

  if (newlyMissed.length > 0) {
    await prisma.executionTask.updateMany({
      where: { id: { in: newlyMissed.map((t) => t.id) } },
      data: { status: TaskStatus.MISSED, missedAt: now },
    });
  }

  // ---- Unlocks ------------------------------------------------------------
  const due = tasks.filter(
    (task) =>
      task.status === TaskStatus.LOCKED &&
      task.dueAt !== null &&
      task.dueAt.getTime() <= now.getTime(),
  );

  if (due.length > 0) {
    await prisma.executionTask.updateMany({
      where: { id: { in: due.map((t) => t.id) } },
      data: { status: TaskStatus.UNLOCKED },
    });
  }

  // ---- Where the sprint stands now ----------------------------------------
  const refreshed = tasks.map((task) => {
    if (newlyMissed.some((m) => m.id === task.id)) return { ...task, status: TaskStatus.MISSED };
    if (due.some((d) => d.id === task.id)) return { ...task, status: TaskStatus.UNLOCKED };
    return task;
  });

  const progress = summarise(refreshed);
  const consecutive = trailingMisses(refreshed);
  const currentIndex = Math.max(0, progress.completed + progress.missed);
  const currentDay = Math.min(
    refreshed.length,
    (refreshed.find(
      (t) => t.status === TaskStatus.UNLOCKED || t.status === TaskStatus.IN_PROGRESS,
    )?.dayNumber ?? refreshed.length),
  );
  const phase = phaseForIndex(Math.min(currentIndex, refreshed.length - 1), refreshed.length);

  let outcome: SweepResult['outcome'] = 'running';
  const update: Prisma.SprintUpdateInput = {
    currentDay,
    currentPhase: phase,
    consecutiveMisses: consecutive,
    totalMisses: progress.missed,
  };

  // ---- Consequences -------------------------------------------------------
  if (newlyMissed.length > 0) {
    const verdict = outcomeForMiss(phase, consecutive);
    if (verdict.action === 'fail') {
      update.status = SprintStatus.FAILED;
      update.failedAt = now;
      outcome = 'failed';
    } else if (verdict.action === 'review' && !sprint.reviewOpenedAt) {
      update.reviewOpenedAt = now;
      outcome = 'review';
    }
  }

  // A review that nobody answered inside the window fails the sprint. Without
  // this the 'review' state is a dead end that never resolves either way.
  if (
    outcome === 'running' &&
    sprint.reviewOpenedAt &&
    now.getTime() - sprint.reviewOpenedAt.getTime() > REVIEW_WINDOW_HOURS * 3_600_000
  ) {
    if (consecutive > 0) {
      update.status = SprintStatus.FAILED;
      update.failedAt = now;
      outcome = 'failed';
    } else {
      // They came back and checked in. Clear it.
      update.reviewOpenedAt = null;
    }
  }

  // ---- Finished -----------------------------------------------------------
  if (outcome === 'running' && progress.remaining === 0) {
    const everythingDone = progress.missed === 0;
    update.status = everythingDone ? SprintStatus.COMPLETED : SprintStatus.INCOMPLETE;
    update.completedAt = now;
    outcome = 'completed';
  }

  await prisma.sprint.update({ where: { id: sprint.id }, data: update });

  return {
    sprintId: sprint.id,
    unlocked: due.length,
    missed: newlyMissed.length,
    outcome,
  };
}

// ---------------------------------------------------------------------------
// Route plumbing
// ---------------------------------------------------------------------------

export type OwnedTask = ExecutionTask & { sprint: Sprint };

/**
 * A task, proved to belong to the caller and to a sprint that is still live.
 *
 * Ownership is checked through the sprint rather than by trusting the task id,
 * so a guessed uuid gets a 404 and not somebody else's plan. Returns a reason
 * rather than throwing, because each caller words the refusal differently.
 */
export async function loadOwnedTask(
  userId: string,
  taskId: string,
): Promise<
  { ok: true; task: OwnedTask } | { ok: false; reason: 'not_found' | 'sprint_over' | 'locked' }
> {
  const task = await prisma.executionTask.findFirst({
    where: { id: taskId, sprint: { userId } },
    include: { sprint: true },
  });

  if (!task) return { ok: false, reason: 'not_found' };
  if (task.sprint.status !== SprintStatus.ACTIVE) return { ok: false, reason: 'sprint_over' };
  if (task.status === TaskStatus.LOCKED) return { ok: false, reason: 'locked' };

  return { ok: true, task };
}

/** Misses since the last completed task. Resets the moment one lands. */
function trailingMisses(tasks: Pick<ExecutionTask, 'status'>[]): number {
  let count = 0;
  for (const task of tasks) {
    if (task.status === TaskStatus.MISSED) count += 1;
    else if (task.status === TaskStatus.COMPLETED || task.status === TaskStatus.OVERRIDDEN) count = 0;
  }
  return count;
}
