import { IntensityLevel, SprintStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { enforceRateLimit, fail, handler, ok, parseBody } from '@/lib/api';
import { requireUser } from '@/lib/auth';
import { sprintSetupSchema } from '@/lib/validation';
import { zonedParts, zonedTimeToUtc, formatMinuteLabel } from '@/lib/time';
import { assignToCohort } from '@/lib/cohort';
import { sendEmail } from '@/lib/email/client';
import { sprintLaunchedEmail } from '@/lib/email/templates';
import { env } from '@/lib/env';
import { invitePartner } from '@/lib/partner';
import { MIN_SPRINT_DAYS } from '@/lib/phases';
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

  // Only validated when one was actually sent. A free sprint does not need it,
  // and requiring it was blocking every launch on a choice that changes
  // nothing until paid sprints exist.
  const charity = data.antiCharityId
    ? await prisma.antiCharity.findFirst({ where: { id: data.antiCharityId, isActive: true } })
    : null;
  if (data.antiCharityId && !charity) {
    return fail(400, 'invalid_input', 'That organisation is no longer on the list.');
  }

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

  /*
   * The end date, from the deadline they actually chose.
   *
   * This used to be a fixed thirty days regardless of anything, so a sprint
   * launched with a fourteen-day target announced a date sixteen days past its
   * own last task in the launch email - the very first thing it ever told
   * them. The plan corrects this once the outline lands, but the correction
   * arrives after the email, and the number they remember is the first one.
   */
  const plannedDays = draft.targetDays ?? MIN_SPRINT_DAYS;
  const lastDayParts = zonedParts(
    new Date(startDate.getTime() + (plannedDays - 1) * 86_400_000),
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
      antiCharityId: charity?.id ?? null,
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
      ...(charity ? { antiCharityId: charity.id } : {}),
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

  /*
   * The accountability partner, invited before the launch email goes out.
   *
   * Deliberately not fatal. Somebody who mistyped their friend's address has
   * still started a sprint, and refusing to launch over a bounced invite would
   * throw away the whole setup. The sprint runs; the invite can be re-sent.
   */
  if (data.intensityLevel === IntensityLevel.ACCOUNTABLE && data.partnerEmail) {
    await invitePartner({
      sprintId: sprint.id,
      email: data.partnerEmail,
      sprinterName: user.displayName ?? data.displayName ?? 'Someone you know',
      commitment: sprint.commitment,
      totalDays: plannedDays,
    }).catch(() => null);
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

  /*
   * Two of the six north-star events, both fired here because this is the
   * moment they are both true: an idea has been committed to, and a sprint has
   * started. Everything the product is judged on is the ratio between these
   * and `sprint_completed` further down the line.
   */
  await track('idea_committed', {
    userId: user.id,
    sprintId: sprint.id,
    props: {
      ideaLibraryId: sprint.ideaLibraryId,
      ownIdea: !sprint.ideaLibraryId,
      seriousness: draft.seriousness,
      targetDays: draft.targetDays,
    },
  });

  await track('sprint_started', {
    userId: user.id,
    sprintId: sprint.id,
    props: {
      intensity: data.intensityLevel,
      schedule: data.scheduleType,
      targetDays: draft.targetDays,
      dailyMinutes: draft.dailyMinutes,
    },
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
