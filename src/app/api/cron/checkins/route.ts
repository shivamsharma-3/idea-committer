import { SprintStatus, TaskStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { fail, handler, ok } from '@/lib/api';
import { checkBearer } from '@/lib/crypto';
import { env } from '@/lib/env';
import { sendEmail } from '@/lib/email/client';
import { dailyTaskEmail } from '@/lib/email/templates';
import { taskDeadline } from '@/lib/sprint';
import { sprintTime } from '@/lib/task-display';
import { PHASE_LABEL } from '@/lib/phases';
import { canRemind, inDeliveryWindow, reminderAt } from '@/lib/reminders';
import { track } from '@/lib/analytics';
import { reportError } from '@/lib/observability';

export const runtime = 'nodejs';
export const maxDuration = 300;
export const dynamic = 'force-dynamic';

// Daily and recovery messages share a task key, even when preferences change.
export const GET = handler(async (req) => {
  if (!checkBearer(req.headers.get('authorization'), env.cronSecret)) {
    return fail(401, 'unauthorized', 'Bad cron secret.');
  }

  const now = new Date();

  const sprints = await prisma.sprint.findMany({
    // currentDay > 0 means the plan is fully written. A sprint whose plan is
    // still expanding has no day 1 to send or sweep.
    where: {
      user: { bannedAt: null },
      status: SprintStatus.ACTIVE,
      currentDay: { gt: 0 },
      plan: { isNot: null },
    },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          marketingOptOut: true,
          recoveryOptOut: true,
          dailyOptOut: true,
          remindersMutedUntil: true,
          reminderMinute: true,
        },
      },
      tasks: {
        where: {
          status: {
            in: [
              TaskStatus.UNLOCKED,
              TaskStatus.IN_PROGRESS,
              TaskStatus.DISPUTED,
              TaskStatus.LOCKED,
            ],
          },
        },
        orderBy: { dayNumber: 'asc' },
        take: 2,
        select: {
          id: true,
          dayNumber: true,
          dueAt: true,
          status: true,
          taskTitle: true,
          taskDescription: true,
          phase: true,
          deliverable: true,
          estimatedHours: true,
          aiRecommended: true,
          toolPaid: true,
          toolFree: true,
          toolPaidUrl: true,
          toolFreeUrl: true,
        },
      },
    },
  });

  let considered = 0;
  let sent = 0;
  let skipped = 0;
  const failures: string[] = [];

  for (const sprint of sprints) {
    try {
      const recovery = sprint.consecutiveMisses >= 2 && canRemind(sprint.user, 'recovery', now);
      if (sprint.reviewOpenedAt || (!recovery && !canRemind(sprint.user, 'daily', now))) {
        skipped++;
        continue;
      }
      const task = sprint.tasks[0];
      if (!task?.dueAt || task.status === 'LOCKED' || task.dueAt > now) continue;
      const target = reminderAt(task.dueAt, sprint.timezone, sprint.user.reminderMinute);
      const deadline = taskDeadline(sprint, task, sprint.tasks[1]);
      if (!inDeliveryWindow(now, target, deadline, sprint.timezone)) continue;
      considered++;

      const isLastDay = task.dayNumber >= sprint.totalDuration;
      const scope = recovery ? 'recovery' : 'daily';
      const content = dailyTaskEmail({
        recovery,
        deadline: deadline ? sprintTime(deadline, sprint.timezone) : null,
        dayNumber: task.dayNumber,
        totalDays: sprint.totalDuration,
        phaseLabel: PHASE_LABEL[task.phase],
        taskTitle: task.taskTitle,
        taskDescription: task.taskDescription,
        deliverable: task.deliverable,
        estimatedHours: task.estimatedHours,
        tool: task.aiRecommended === 'PAID' ? task.toolPaid : task.toolFree,
        toolUrl: task.aiRecommended === 'PAID' ? task.toolPaidUrl : task.toolFreeUrl,
        webUrl: `${env.appUrl}/sprint/day/${task.dayNumber}`,
        userId: sprint.user.id,
      });

      const result = await sendEmail({
        to: sprint.user.email,
        content,
        kind: recovery ? 'recovery_task' : isLastDay ? 'final_checkin' : 'daily_task',
        // Keyed on the task, not the date: a re-dated task after a skip still
        // gets exactly one email, and a second cron pass gets none.
        idempotencyKey: `task:${task.id}`,
        userId: sprint.user.id,
        sprintId: sprint.id,
        dayNumber: task.dayNumber,
        unsubscribeScope: scope,
        scheduledFor: target,
        quietHoursTimezone: sprint.timezone,
      });

      if (result.status === 'sent') {
        sent += 1;
        await track('checkin_sent', {
          userId: sprint.user.id,
          sprintId: sprint.id,
          props: { dayNumber: task.dayNumber, final: isLastDay, recovery },
        });
      } else if (result.status === 'failed') {
        failures.push(sprint.id);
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
