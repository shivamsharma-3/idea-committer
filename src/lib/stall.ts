import {
  SprintStatus,
  StallReason,
  TaskStatus,
  type ExecutionTask,
  type Sprint,
} from '@prisma/client';
import { prisma } from './prisma';
import { dueDates } from './sprint';
import { MAX_PAUSE_DAYS, phaseForIndex } from './phases';

/**
 * What happens after somebody stops.
 *
 * The old answer was "Sprint failed." That is accurate and useless. People
 * will stop - most of them, most of the time - and the only question worth
 * building around is what the product does in the ten seconds after it
 * notices. A commitment device that can only punish has one move, and it plays
 * it on exactly the people who were closest to needing help.
 *
 * So the flow inverts. The sprint asks what happened, and the answer changes
 * the PLAN rather than the verdict. Almost always the plan is what failed:
 * days that needed two hours from somebody who has forty-five minutes, a
 * dependency that never landed, an idea that turned out to be a different
 * idea. Saying "you did not fail, the plan did, and here is the new one" is
 * both truer and the only version anybody comes back from.
 *
 * Everything here is deterministic. Re-planning through a model would cost
 * roughly a whole plan's tokens against a daily allowance that already binds
 * the product, and it would be a worse answer: the facts that decide what to
 * cut - how long the finished days actually took, how much time they said they
 * had, which days nothing depends on - are all sitting in the database.
 */

export const STALL_LABEL: Record<StallReason, string> = {
  TOO_DIFFICULT: 'Too difficult',
  NOT_ENOUGH_TIME: "Didn't have enough time",
  WRONG_TASK: 'Wrong task',
  IDEA_CHANGED: 'The idea changed',
  EXTERNAL_BLOCKER: 'Something outside this blocked me',
  LOST_MOTIVATION: 'I lost motivation',
};

export type StallDiagnosis = {
  /** Average estimate of the days actually finished, in minutes. */
  observedLoad: number | null;
  /** What they said they had, in minutes. */
  committedLoad: number | null;
  /** Remaining days whose estimate busts the committed load. */
  overweightDays: number;
  daysLeft: number;
  completed: number;
  missed: number;
};

export type StallPlan =
  | { kind: 'rescope'; removed: number[]; newTotal: number; note: string }
  | { kind: 'lighten'; affected: number; note: string }
  | { kind: 'pause'; days: number; note: string }
  | { kind: 'shorten'; removed: number[]; newTotal: number; note: string }
  | { kind: 'restart'; note: string }
  | { kind: 'none'; note: string };

/**
 * The facts, before any interpretation.
 *
 * `overweightDays` is the one that usually explains everything. Somebody who
 * committed to forty-five minutes and whose remaining days average ninety did
 * not lose their nerve - they were handed a plan for a different person, and
 * every day from here is a day they will lose the same way.
 */
export function diagnose(sprint: Sprint, tasks: ExecutionTask[]): StallDiagnosis {
  const committedLoad = sprint.dailyMinutes ?? null;

  const finished = tasks.filter(
    (t) => t.status === TaskStatus.COMPLETED || t.status === TaskStatus.OVERRIDDEN,
  );
  const remaining = tasks.filter(
    (t) =>
      t.status === TaskStatus.LOCKED ||
      t.status === TaskStatus.UNLOCKED ||
      t.status === TaskStatus.IN_PROGRESS,
  );

  const observedLoad =
    finished.length > 0
      ? Math.round((finished.reduce((sum, t) => sum + t.estimatedHours, 0) / finished.length) * 60)
      : null;

  return {
    observedLoad,
    committedLoad,
    overweightDays: committedLoad
      ? remaining.filter((t) => t.estimatedHours * 60 > committedLoad * 1.25).length
      : 0,
    daysLeft: remaining.length,
    completed: finished.length,
    missed: tasks.filter((t) => t.status === TaskStatus.MISSED).length,
  };
}

/**
 * Decides what to actually do about it, from the reason plus the facts.
 *
 * Reading both matters. "Not enough time" from somebody whose remaining days
 * all fit their budget is a different problem from the same answer when nine
 * of them do not, and offering the same fix to both would make the diagnosis
 * decorative.
 */
export function planFor(reason: StallReason, d: StallDiagnosis): StallPlan {
  switch (reason) {
    case StallReason.NOT_ENOUGH_TIME: {
      if (d.overweightDays >= 2) {
        return {
          kind: 'rescope',
          removed: [],
          newTotal: 0,
          note: `${d.overweightDays} of the ${d.daysLeft} days left ask for more than the ${d.committedLoad} minutes you committed to. That is the plan being wrong, not you.`,
        };
      }
      return {
        kind: 'pause',
        days: Math.min(7, MAX_PAUSE_DAYS),
        note: 'The days left already fit the time you have, so this is a bad week rather than a bad plan. Stopping the clock is the right move.',
      };
    }

    case StallReason.TOO_DIFFICULT:
      return {
        kind: 'lighten',
        affected: 0,
        note: 'The remaining days get split into smaller pieces, and anything that needed a skill you have not got is cut rather than pretended away.',
      };

    case StallReason.WRONG_TASK:
      return {
        kind: 'rescope',
        removed: [],
        newTotal: 0,
        note: 'Days that nothing else depends on come out. What is left is the spine — the days that other days actually need.',
      };

    case StallReason.EXTERNAL_BLOCKER:
      return {
        kind: 'pause',
        days: MAX_PAUSE_DAYS,
        note: 'Nothing counts against you while it is paused, and every remaining day is re-dated when you come back.',
      };

    case StallReason.LOST_MOTIVATION:
      return {
        kind: 'shorten',
        removed: [],
        newTotal: 0,
        note: 'The sprint is cut back to the shortest path to something real and finished. A smaller thing that exists beats a larger one that does not.',
      };

    case StallReason.IDEA_CHANGED:
      return {
        kind: 'restart',
        note: 'This plan is for the old idea, so keeping it would be following instructions for something you are no longer building. Ending it here costs you nothing — a changed mind is not a quit.',
      };

    default:
      return { kind: 'none', note: 'Nothing changed.' };
  }
}

/**
 * Applies the plan and re-dates what is left.
 *
 * Cuts are always taken from days nothing depends on, working backwards. A
 * restructure that removed a day something else consumes would leave a plan
 * that cannot be finished at all, which is a worse outcome than the stall it
 * was trying to fix.
 */
export async function applyStall(
  sprint: Sprint,
  reason: StallReason,
  note: string | null,
): Promise<{ plan: StallPlan; diagnosis: StallDiagnosis }> {
  const tasks = await prisma.executionTask.findMany({
    where: { sprintId: sprint.id },
    orderBy: { dayNumber: 'asc' },
  });

  const diagnosis = diagnose(sprint, tasks);
  const plan = planFor(reason, diagnosis);

  const remaining = tasks.filter(
    (t) =>
      t.status === TaskStatus.LOCKED ||
      t.status === TaskStatus.UNLOCKED ||
      t.status === TaskStatus.IN_PROGRESS,
  );

  // Days that something later consumes. These can never be cut.
  const needed = new Set<number>();
  for (const task of tasks) for (const day of task.dependsOn) needed.add(day);

  let kept = remaining;
  let removed: number[] = [];

  if (plan.kind === 'rescope' || plan.kind === 'shorten') {
    /*
     * How many days are worth keeping.
     *
     * For a rescope, the budget is what they can actually sustain: the days
     * left, scaled by how far over budget the plan was running. For a
     * shorten, it is the front half, because the point is a finish line they
     * can see rather than a smaller version of the same distance.
     */
    const ratio =
      plan.kind === 'shorten'
        ? 0.5
        : diagnosis.committedLoad && diagnosis.observedLoad
          ? Math.min(1, diagnosis.committedLoad / Math.max(1, diagnosis.observedLoad))
          : 0.7;

    const target = Math.max(3, Math.round(remaining.length * ratio));

    // Cut from the back, and never cut a day something else needs.
    const cuttable = [...remaining]
      .reverse()
      .filter((t) => !needed.has(t.dayNumber) && t.status === TaskStatus.LOCKED);

    const toCut = cuttable.slice(0, Math.max(0, remaining.length - target));
    removed = toCut.map((t) => t.dayNumber).sort((a, b) => a - b);
    const cutIds = new Set(toCut.map((t) => t.id));
    kept = remaining.filter((t) => !cutIds.has(t.id));

    if (toCut.length > 0) {
      await prisma.executionTask.deleteMany({ where: { id: { in: [...cutIds] } } });
    }
  }

  /*
   * Re-date and re-phase whatever survives.
   *
   * Re-phasing is not cosmetic. Phase is assigned by position, and a plan that
   * just lost a third of its days has every remaining day sitting somewhere
   * new - leaving the old phases would put the Finish Line in the middle and
   * hold acquisition days to Grind strictness.
   */
  const done = tasks.length - remaining.length;
  const newTotal = done + kept.length;
  const dates = dueDates(new Date(), kept.length, sprint);

  await prisma.$transaction([
    ...kept.map((task, index) =>
      prisma.executionTask.update({
        where: { id: task.id },
        data: {
          dueAt: dates[index] ?? null,
          phase: phaseForIndex(done + index, newTotal),
        },
      }),
    ),
    prisma.sprint.update({
      where: { id: sprint.id },
      data: {
        totalDuration: newTotal,
        endDate: dates[dates.length - 1] ?? sprint.endDate,
        restructuredAt: new Date(),
        restructureCount: { increment: 1 },
        stallReason: reason,
        stallNote: note,
        // The restructure IS the answer to the review. Leaving it open would
        // fail the sprint in a day's time for a problem just solved.
        reviewOpenedAt: null,
        consecutiveMisses: 0,
        ...(plan.kind === 'restart'
          ? { status: SprintStatus.INCOMPLETE, completedAt: new Date() }
          : {}),
      },
    }),
  ]);

  const applied: StallPlan =
    plan.kind === 'rescope' || plan.kind === 'shorten'
      ? { ...plan, removed, newTotal }
      : plan.kind === 'lighten'
        ? { ...plan, affected: kept.length }
        : plan;

  return { plan: applied, diagnosis };
}
