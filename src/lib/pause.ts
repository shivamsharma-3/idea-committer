import { SprintStatus, type Sprint } from '@prisma/client';
import { prisma } from './prisma';
import { redateRemaining } from './sprint';
import { zonedParts, zonedTimeToUtc } from './time';
import { MAX_PAUSES, MAX_PAUSE_DAYS } from './phases';

/**
 * Pause.
 *
 * Lives here rather than in its route because two things now need it: the
 * button, and a stall diagnosis that concludes the honest fix is stopping the
 * clock. A second copy inside the stall path would have carried its own idea
 * of the ceiling, and the first time either changed one of them would quietly
 * be handing out unlimited pauses.
 *
 * A paused sprint is invisible to both crons: no task emails, no missed-day
 * sweeping, no escalation. Proof cannot be submitted either, because
 * `loadOwnedTask` requires ACTIVE - pausing stops the clock in both
 * directions rather than being a free head start.
 */
export type PauseResult =
  | { ok: true; resumeBy: Date }
  | { ok: false; reason: 'not_active' | 'no_pauses_left' };

export async function pauseSprint(
  sprint: Sprint,
  days = MAX_PAUSE_DAYS,
  note = '',
): Promise<PauseResult> {
  if (sprint.status !== SprintStatus.ACTIVE) return { ok: false, reason: 'not_active' };

  const used = await prisma.analyticsEvent.count({
    where: { sprintId: sprint.id, name: 'sprint_paused' },
  });
  if (used >= MAX_PAUSES) return { ok: false, reason: 'no_pauses_left' };

  const now = new Date();
  const capped = Math.min(Math.max(1, Math.round(days)), MAX_PAUSE_DAYS);
  const resumeBy = new Date(now.getTime() + capped * 86_400_000);

  await prisma.$transaction([
    prisma.sprint.update({
      where: { id: sprint.id },
      // The review closes with the pause. Leaving it open would fail the
      // sprint mid-pause, for days that are no longer counting.
      data: { status: SprintStatus.PAUSED, reviewOpenedAt: null, consecutiveMisses: 0 },
    }),
    prisma.analyticsEvent.create({
      data: {
        name: 'sprint_paused',
        userId: sprint.userId,
        sprintId: sprint.id,
        props: {
          pausedAt: now.toISOString(),
          resumeBy: resumeBy.toISOString(),
          day: sprint.currentDay,
          reason: note.slice(0, 500),
        },
      },
    }),
  ]);

  return { ok: true, resumeBy };
}

/**
 * Resume. Shared by the button and by the lifecycle sweep's auto-resume, which
 * is why the re-dating lives in `redateRemaining` rather than here.
 */
export async function resumeSprint(sprintId: string, userId: string | null, auto: boolean) {
  const sprint = await prisma.sprint.findUnique({ where: { id: sprintId } });
  if (!sprint || sprint.status !== SprintStatus.PAUSED) return null;

  // Restart from the next check-in slot rather than this instant, so the first
  // day back arrives at the time they chose instead of at 3pm on a Tuesday.
  const now = new Date();
  const parts = zonedParts(now, sprint.timezone);
  let from = zonedTimeToUtc(parts.year, parts.month, parts.day, sprint.checkinMinute, sprint.timezone);
  if (from.getTime() <= now.getTime()) {
    const tomorrow = zonedParts(new Date(now.getTime() + 86_400_000), sprint.timezone);
    from = zonedTimeToUtc(
      tomorrow.year,
      tomorrow.month,
      tomorrow.day,
      sprint.checkinMinute,
      sprint.timezone,
    );
  }

  const endDate = await redateRemaining(sprint, from);

  await prisma.$transaction([
    prisma.sprint.update({
      where: { id: sprint.id },
      // consecutiveMisses is cleared: nothing was missed while the clock was
      // stopped, and carrying a streak across a pause would open a review the
      // moment they came back.
      data: { status: SprintStatus.ACTIVE, consecutiveMisses: 0, reviewOpenedAt: null },
    }),
    prisma.analyticsEvent.create({
      data: {
        name: 'sprint_resumed',
        userId,
        sprintId: sprint.id,
        props: { auto, resumedAt: now.toISOString(), endDate: endDate?.toISOString() ?? null },
      },
    }),
  ]);

  return { resumed: true, nextDayAt: from, endDate };
}
