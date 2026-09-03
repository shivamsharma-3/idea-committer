import { SprintStatus, TaskStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { fail, handler, ok } from '@/lib/api';
import { checkBearer } from '@/lib/crypto';
import { env } from '@/lib/env';
import { sendEmail } from '@/lib/email/client';
import { dailyTaskEmail, finalCheckinEmail } from '@/lib/email/templates';
import { stageFor } from '@/lib/dormancy';
import { PHASE_LABEL } from '@/lib/phases';
import { minutesSinceLocalMidnight, QUIET_END_MINUTE, QUIET_START_MINUTE } from '@/lib/time';
import { track } from '@/lib/analytics';
import { reportError } from '@/lib/observability';

export const runtime = 'nodejs';
export const maxDuration = 300;
export const dynamic = 'force-dynamic';

/**
 * The daily task email.
 *
 * Runs every quarter hour and asks one question of every live sprint: has this
 * user's chosen check-in minute passed recently, in their own timezone, and do
 * they still have an open task? Everyone picks their own time, so there is no
 * single moment to send at.
 *
 * The window looks BACKWARDS only - a forward-looking one would send tomorrow's
 * task tonight - and it is deliberately much wider than the gap between runs.
 * See WINDOW_MINUTES.
 *
 * Idempotency is delegated to `sendEmail`, which is keyed per task, so the wide
 * window and the repeated runs together still cost exactly one email per day.
 * That is what makes it safe to over-schedule rather than under-schedule.
 */

/**
 * How late a run may be and still send today's mail.
 *
 * Wide on purpose. GitHub's scheduler is best-effort and skips runs entirely
 * under load, and a window only as wide as the gap between runs means one
 * skipped run silently costs somebody their whole day. Duplicates are not the
 * risk here - `sendEmail` is keyed per task - so the window is sized against
 * the scheduler failing, not against it being punctual.
 */
const WINDOW_MINUTES = 120;

/**
 * The minute this sprint's mail may actually go out.
 *
 * Someone who picked 11pm would otherwise never be mailed at all: the cron
 * would match their slot, `sendEmail` would defer it for quiet hours, and by
 * the time quiet hours ended the window would have closed - every night,
 * forever. Their slot is moved to the start of the allowed range instead.
 */
function sendableMinute(checkinMinute: number): number {
  const quiet = checkinMinute >= QUIET_START_MINUTE || checkinMinute < QUIET_END_MINUTE;
  return quiet ? QUIET_END_MINUTE : checkinMinute;
}

export const GET = handler(async (req) => {
  if (!checkBearer(req.headers.get('authorization'), env.cronSecret)) {
    return fail(401, 'unauthorized', 'Bad cron secret.');
  }

  const now = new Date();

  const sprints = await prisma.sprint.findMany({
    // currentDay > 0 means the plan is fully written. A sprint whose plan is
    // still expanding has no day 1 to send or sweep.
    where: { status: SprintStatus.ACTIVE, currentDay: { gt: 0 }, plan: { isNot: null } },
    include: { user: { select: { id: true, email: true, marketingOptOut: true } } },
  });

  let considered = 0;
  let sent = 0;
  let skipped = 0;
  const failures: string[] = [];

  for (const sprint of sprints) {
    try {
      const localMinutes = minutesSinceLocalMidnight(now, sprint.timezone);
      // Modulo, not subtraction: a slot at 23:00 read at 00:30 is 90 minutes
      // late, not 1,350 minutes early.
      const since = (localMinutes - sendableMinute(sprint.checkinMinute) + 1440) % 1440;

      if (since >= WINDOW_MINUTES) continue;

      /*
       * The daily task stands down once the re-engagement ladder is speaking.
       *
       * Somebody who has missed several days in a row has already not read
       * this exact email several times. Sending it again alongside a "we
       * missed you" is two emails a day to a person who is reading neither,
       * and it is how a product that meant well ends up in a spam folder -
       * taking every other sprinter's daily task with it.
       *
       * The lifecycle sweep owns the message from here.
       */
      if (stageFor(sprint.consecutiveMisses)) {
        skipped += 1;
        continue;
      }

      considered += 1;

      const task = await prisma.executionTask.findFirst({
        where: {
          sprintId: sprint.id,
          status: { in: [TaskStatus.UNLOCKED, TaskStatus.IN_PROGRESS] },
        },
        orderBy: { dayNumber: 'asc' },
      });

      if (!task) {
        skipped += 1;
        continue;
      }

      const isLastDay = task.dayNumber >= sprint.totalDuration;
      const webUrl = `${env.appUrl}/sprint/day/${task.dayNumber}`;

      const content = isLastDay
        ? finalCheckinEmail({
            commitment: sprint.commitment,
            totalDays: sprint.totalDuration,
            webUrl,
            userId: sprint.user.id,
          })
        : dailyTaskEmail({
            dayNumber: task.dayNumber,
            totalDays: sprint.totalDuration,
            phaseLabel: PHASE_LABEL[task.phase],
            taskTitle: task.taskTitle,
            taskDescription: task.taskDescription,
            deliverable: task.deliverable,
            estimatedHours: task.estimatedHours,
            tool: task.aiRecommended === 'PAID' ? task.toolPaid : task.toolFree,
            toolUrl: task.aiRecommended === 'PAID' ? task.toolPaidUrl : task.toolFreeUrl,
            webUrl,
            userId: sprint.user.id,
          });

      const result = await sendEmail({
        to: sprint.user.email,
        content,
        kind: isLastDay ? 'final_checkin' : 'daily_task',
        // Keyed on the task, not the date: a re-dated task after a skip still
        // gets exactly one email, and a second cron pass gets none.
        idempotencyKey: `task:${task.id}`,
        userId: sprint.user.id,
        sprintId: sprint.id,
        dayNumber: task.dayNumber,
        unsubscribeScope: 'checkins',
        quietHoursTimezone: sprint.timezone,
      });

      if (result.status === 'sent') {
        sent += 1;
        await track('checkin_sent', {
          userId: sprint.user.id,
          sprintId: sprint.id,
          props: { dayNumber: task.dayNumber, final: isLastDay },
        });
      } else {
        skipped += 1;
      }
    } catch (error) {
      // One broken sprint must not stop the other 200.
      reportError(error, { scope: 'cron.checkins', tags: { sprintId: sprint.id } });
      failures.push(sprint.id);
    }
  }

  await prisma.analyticsEvent.create({
    data: {
      name: 'checkin_sent',
      props: {
        run: true,
        live: sprints.length,
        considered,
        sent,
        skipped,
        failed: failures.length,
      },
    },
  });

  return ok({ live: sprints.length, considered, sent, skipped, failed: failures.length });
});
