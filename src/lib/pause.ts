import { SprintStatus } from '@prisma/client';
import { prisma } from './prisma';
import { redateRemaining } from './sprint';
import { zonedParts, zonedTimeToUtc } from './time';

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
