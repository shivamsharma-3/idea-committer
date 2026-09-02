import { IntensityLevel, SprintStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { enforceRateLimit, fail, handler, ok, parseBody } from '@/lib/api';
import { requireUser } from '@/lib/auth';
import { sprintSetupSchema } from '@/lib/validation';
import { zonedParts, zonedTimeToUtc, formatMinuteLabel } from '@/lib/time';
import { assignToCohort } from '@/lib/cohort';
import { sendEmail } from '@/lib/email/client';
import { sprintLaunchedEmail } from '@/lib/email/templates';
import { env, SPRINT_LENGTH_DAYS } from '@/lib/env';
import { track } from '@/lib/analytics';
import { randomToken } from '@/lib/crypto';

export const runtime = 'nodejs';

/** A check-in slot less than this away is too close to schedule for today. */
const MIN_LEAD_MS = 30 * 60_000;

export const POST = handler(async (req) => {
  const user = await requireUser();

  const limited = await enforceRateLimit(req, 'sprint_setup', 10, 3600);
  if (limited) return limited;

  const parsed = await parseBody(req, sprintSetupSchema);
  if (!parsed.ok) return parsed.response;
  const data = parsed.data;

  const running = await prisma.sprint.findFirst({
    where: { userId: user.id, status: { in: [SprintStatus.ACTIVE, SprintStatus.PAUSED] } },
  });
  if (running) {
    return fail(409, 'sprint_running', 'You already have a sprint going.');
  }

  const draft = await prisma.sprint.findFirst({
    where: { userId: user.id, status: SprintStatus.SETUP },
    orderBy: { createdAt: 'desc' },
  });
  if (!draft) return fail(404, 'not_found', 'There is no sprint being set up.');

  const charity = await prisma.antiCharity.findFirst({
    where: { id: data.antiCharityId, isActive: true },
  });
  if (!charity) return fail(400, 'invalid_input', 'That organisation is no longer on the list.');

  // ---- Schedule -----------------------------------------------------------
  // Day 1 is the first day that actually receives a check-in, so the day count
  // and the email count never drift apart.
  const now = new Date();
  const todayParts = zonedParts(now, data.timezone);
  let startDate = zonedTimeToUtc(
    todayParts.year,
    todayParts.month,
    todayParts.day,
    data.checkinMinute,
    data.timezone,
  );

  if (startDate.getTime() - now.getTime() < MIN_LEAD_MS) {
    const tomorrow = zonedParts(new Date(now.getTime() + 86_400_000), data.timezone);
    startDate = zonedTimeToUtc(
      tomorrow.year,
      tomorrow.month,
      tomorrow.day,
      data.checkinMinute,
      data.timezone,
    );
  }

  const lastDayParts = zonedParts(
    new Date(startDate.getTime() + (SPRINT_LENGTH_DAYS - 1) * 86_400_000),
    data.timezone,
  );
  const endDate = zonedTimeToUtc(
    lastDayParts.year,
    lastDayParts.month,
    lastDayParts.day,
    data.checkinMinute,
    data.timezone,
  );

  // ---- Visibility ---------------------------------------------------------
  const cohortId =
    data.intensityLevel === IntensityLevel.COHORT
      ? await assignToCohort(user.id, startDate)
      : null;

  const publicSlug =
    data.intensityLevel === IntensityLevel.PUBLIC
      ? `${slugify(data.displayName ?? 'sprint')}-${randomToken(4).toLowerCase()}`
      : null;

  const sprint = await prisma.sprint.update({
    where: { id: draft.id },
    data: {
      commitment: data.commitment,
      scheduleType: data.scheduleType,
      customDays: data.scheduleType === 'CUSTOM' ? data.customDays : [],
      timezone: data.timezone,
      checkinMinute: data.checkinMinute,
      intensityLevel: data.intensityLevel,
      antiCharityId: charity.id,
      status: SprintStatus.ACTIVE,
      setupStep: 5,
      startDate,
      endDate,
      cohortId,
      publicSlug,
    },
  });

  await prisma.user.update({
    where: { id: user.id },
    data: {
      timezone: data.timezone,
      antiCharityId: charity.id,
      ...(data.displayName ? { displayName: data.displayName } : {}),
      lastActiveAt: new Date(),
    },
  });

  // The library's headline number. Counted at launch rather than at pick, so
  // "12 tried" means twelve people actually started, not twelve who browsed.
  if (sprint.ideaLibraryId) {
    await prisma.ideaLibrary.update({
      where: { id: sprint.ideaLibraryId },
      data: { attemptCount: { increment: 1 } },
    });
  }

  const firstCheckinLabel = describeFirstCheckin(startDate, now, data.timezone, data.checkinMinute);

  await sendEmail({
    to: user.email,
    content: sprintLaunchedEmail({
      commitment: sprint.commitment,
      firstCheckinLabel,
      dashboardUrl: `${env.appUrl}/dashboard`,
      userId: user.id,
    }),
    kind: 'sprint_launched',
    idempotencyKey: `launch:${sprint.id}`,
    userId: user.id,
    sprintId: sprint.id,
    transactional: true,
  });

  await track('l2_sprint_launched', {
    userId: user.id,
    sprintId: sprint.id,
    props: {
      intensity: data.intensityLevel,
      schedule: data.scheduleType,
      commitmentLength: data.commitment.length,
    },
  });

  return ok({ sprintId: sprint.id, startDate, endDate, firstCheckinLabel });
});

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'sprint'
  );
}

function describeFirstCheckin(
  start: Date,
  now: Date,
  timezone: string,
  minute: number,
): string {
  const startDay = zonedParts(start, timezone);
  const today = zonedParts(now, timezone);
  const sameDay =
    startDay.year === today.year && startDay.month === today.month && startDay.day === today.day;
  return `${sameDay ? 'today' : 'tomorrow'} at ${formatMinuteLabel(minute)}`;
}
