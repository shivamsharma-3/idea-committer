import {
  Phase,
  Pace,
  SprintStatus,
  TaskStatus,
  type ExecutionPlan,
  type ExecutionTask,
  type Prisma,
  type Sprint,
} from '@prisma/client';
import { prisma } from './prisma';
import { zonedParts, zonedTimeToUtc } from './time';
import { MAX_RESUBMISSIONS, outcomeForMiss, phaseForIndex, REVIEW_WINDOW_HOURS } from './phases';
import type { GeneratedTask, PlanInput, PlanOutline } from './plan';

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

export type Schedule = Pick<Sprint, 'timezone' | 'checkinMinute' | 'scheduleType' | 'customDays'>;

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
  // Advance calendar dates, not 24-hour durations. A late check-in can
  // otherwise skip a day in spring or repeat one in autumn.
  const first = zonedParts(start, schedule.timezone);
  const date = new Date(Date.UTC(first.year, first.month - 1, first.day));
  for (let guard = 0; guard < 400 && dates.length < count; guard += 1) {
    if (isWorkingDay(date.getUTCDay(), schedule)) {
      dates.push(
        zonedTimeToUtc(
          date.getUTCFullYear(),
          date.getUTCMonth() + 1,
          date.getUTCDate(),
          schedule.checkinMinute,
          schedule.timezone,
        ),
      );
    }
    date.setUTCDate(date.getUTCDate() + 1);
  }

  return dates;
}

// ---------------------------------------------------------------------------
// Materialising a plan, in pieces
// ---------------------------------------------------------------------------

/**
 * What is persisted between the outline and the last expansion batch.
 *
 * The plan row exists from the moment the outline lands, holding the outline
 * and the exact inputs it was built from, because expansion runs across
 * several invocations and each one has to reconstruct the same prompt. Version
 * is stamped so a future shape change can be detected rather than misread.
 */
export type PlanDraft = {
  version: 1;
  input: PlanInput;
  outline: PlanOutline;
};

export function readDraft(plan: Pick<ExecutionPlan, 'plan'>): PlanDraft | null {
  const value = plan.plan as unknown;
  if (!value || typeof value !== 'object') return null;
  const draft = value as Partial<PlanDraft>;
  if (draft.version !== 1 || !draft.input || !draft.outline) return null;
  if (!Array.isArray(draft.outline.titles) || draft.outline.titles.length === 0) return null;
  return draft as PlanDraft;
}

/**
 * Opens a plan: the outline is known, no tasks are written yet.
 *
 * The sprint's length is corrected here rather than at the end. Setup assumed
 * 30 days because that is all it knew; the outline is the first thing that
 * knows the real answer, and leaving the correction until the last batch would
 * mean a 21-day sprint spent the whole of generation claiming to be 30.
 *
 * `currentDay` stays 0 deliberately - it is the marker for "this plan is still
 * being written", and every reader that must not act on a half-built plan
 * (the dashboard, both crons) keys off it.
 */
export async function beginPlan(
  sprint: Sprint,
  draft: PlanDraft,
  pace: Exclude<Pace, 'AI_RECOMMENDED'>,
): Promise<{ planId: string; totalTasks: number; created: boolean }> {
  const totalTasks = draft.outline.titles.length;
  const start = sprint.startDate ?? new Date();
  const dates = dueDates(start, totalTasks, sprint);

  // The first outline wins. A late response from another tab must never
  // overwrite its inputs or rewind a sprint that already has open work.
  return prisma.$transaction(async (tx) => {
    const created = await tx.executionPlan.createMany({
      data: [
        {
          sprintId: sprint.id,
          pace,
          totalTasks,
          plan: draft as unknown as Prisma.InputJsonValue,
          rationale: draft.outline.rationale,
        },
      ],
      skipDuplicates: true,
    });
    if (created.count) {
      await tx.sprint.update({
        where: { id: sprint.id, userId: sprint.userId, status: SprintStatus.ACTIVE, currentDay: 0 },
        data: {
          totalDuration: draft.outline.totalDays,
          endDate: dates[dates.length - 1] ?? sprint.endDate,
          currentPhase: Phase.HONEYMOON,
        },
      });
    }
    const plan = await tx.executionPlan.findUniqueOrThrow({
      where: { sprintId: sprint.id },
      select: { id: true, totalTasks: true },
    });
    return { planId: plan.id, totalTasks: plan.totalTasks, created: !!created.count };
  });
}

/**
 * Writes one batch of expanded tasks.
 *
 * `skipDuplicates` against the [sprintId, dayNumber] unique key is what makes
 * the whole chunked scheme safe to retry: a call that timed out after writing
 * its rows but before returning is replayed harmlessly.
 */
export async function appendTasks(
  sprint: Sprint,
  planId: string,
  tasks: GeneratedTask[],
  totalTasks: number,
): Promise<number> {
  if (tasks.length === 0) return 0;

  const start = sprint.startDate ?? new Date();
  const dates = dueDates(start, totalTasks, sprint);

  const { count } = await prisma.executionTask.createMany({
    data: tasks.map((task) => ({
      planId,
      sprintId: sprint.id,
      dayNumber: task.dayNumber,
      phase: task.phase,
      taskTitle: task.taskTitle,
      taskDescription: task.taskDescription,
      deliverable: task.deliverable,
      whyThisTask: task.whyThisTask,
      dependsOn: task.dependsOn,
      proofKind: task.proofKind,
      toolFree: task.toolFree,
      toolFreeUrl: task.toolFreeUrl,
      toolPaid: task.toolPaid,
      toolPaidUrl: task.toolPaidUrl,
      aiRecommended: task.aiRecommended,
      aiRecommendationReason: task.aiRecommendationReason,
      resources: task.resources as unknown as Prisma.InputJsonValue,
      checks: task.checks as unknown as Prisma.InputJsonValue,
      estimatedHours: task.estimatedHours,
      dueAt: dates[task.dayNumber - 1] ?? null,
      resubmissionsLeft: MAX_RESUBMISSIONS,
      // Day 1 is available the moment the plan opens; the rest unlock on their
      // own day. Otherwise somebody who set up at 9pm stares at a locked
      // screen until tomorrow morning.
      status: task.dayNumber === 1 ? TaskStatus.UNLOCKED : TaskStatus.LOCKED,
    })),
    skipDuplicates: true,
  });

  return count;
}

/**
 * Closes a plan once every task exists. Idempotent, and the only writer of the
 * `currentDay > 0` marker that makes the sprint visible to the rest of the app.
 */
export async function finishPlan(sprintId: string, totalTasks: number) {
  const written = await prisma.executionTask.count({ where: { sprintId } });
  if (written < totalTasks) return false;

  const started = await prisma.sprint.updateMany({
    where: { id: sprintId, currentDay: 0, status: SprintStatus.ACTIVE },
    data: { currentDay: 1, currentPhase: Phase.HONEYMOON },
  });
  if (started.count) return 'started' as const;
  return (await prisma.sprint.count({ where: { id: sprintId, currentDay: { gt: 0 } } }))
    ? ('ready' as const)
    : false;
}

/** Which day numbers still have no row. Drives the next expansion window. */
export async function missingDays(sprintId: string, totalTasks: number): Promise<number[]> {
  const rows = await prisma.executionTask.findMany({
    where: { sprintId },
    select: { dayNumber: true },
  });
  const have = new Set(rows.map((r) => r.dayNumber));
  const missing: number[] = [];
  for (let day = 1; day <= totalTasks; day += 1) if (!have.has(day)) missing.push(day);
  return missing;
}

/**
 * Re-dates every day that has not happened yet, starting from `from`.
 *
 * This is what makes a pause survivable. Days carry a stored `dueAt`, and the
 * sweeper marks a day missed once the next one's deadline has passed - so
 * resuming after a fortnight without re-dating would hand back a sprint with
 * fourteen days already lost and a review window open. The pause would cost
 * more than never pausing.
 *
 * Completed, skipped and missed days keep their real dates: what happened,
 * happened. Only the future moves.
 */
export async function redateRemaining(sprint: Sprint, from: Date): Promise<Date | null> {
  const open = await prisma.executionTask.findMany({
    where: {
      sprintId: sprint.id,
      status: { in: [TaskStatus.LOCKED, TaskStatus.UNLOCKED, TaskStatus.IN_PROGRESS] },
    },
    orderBy: { dayNumber: 'asc' },
    select: { id: true },
  });

  if (open.length === 0) return sprint.endDate;

  const dates = dueDates(from, open.length, sprint);

  await prisma.$transaction([
    ...open.map((task, index) =>
      prisma.executionTask.update({
        where: { id: task.id },
        data: { dueAt: dates[index] ?? null },
      }),
    ),
    prisma.sprint.update({
      where: { id: sprint.id },
      data: { endDate: dates[dates.length - 1] ?? sprint.endDate },
    }),
  ]);

  return dates[dates.length - 1] ?? sprint.endDate;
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
    if (task.status === TaskStatus.COMPLETED || task.status === TaskStatus.OVERRIDDEN)
      completed += 1;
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

/** dueAt is the opening check-in. A day closes at the next check-in,
 * including a full local day for the final task across a DST change. */
export function taskDeadline(
  sprint: Pick<Sprint, 'timezone' | 'endDate'>,
  task: Pick<ExecutionTask, 'dueAt'>,
  next?: Pick<ExecutionTask, 'dueAt'> | null,
) {
  if (next || !task.dueAt) return next?.dueAt ?? sprint.endDate;
  const parts = zonedParts(task.dueAt, sprint.timezone);
  return zonedTimeToUtc(
    parts.year,
    parts.month,
    parts.day + 1,
    parts.hour * 60 + parts.minute,
    sprint.timezone,
  );
}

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

    const deadline = taskDeadline(sprint, task, tasks[i + 1]);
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
  const open = refreshed.find(
    (task) =>
      task.status === TaskStatus.UNLOCKED ||
      task.status === TaskStatus.IN_PROGRESS ||
      task.status === TaskStatus.DISPUTED,
  );
  const next = refreshed.find((task) => task.status === TaskStatus.LOCKED);
  const currentDay = open?.dayNumber ?? next?.dayNumber ?? refreshed.length;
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
    else if (task.status === TaskStatus.COMPLETED || task.status === TaskStatus.OVERRIDDEN)
      count = 0;
  }
  return count;
}
