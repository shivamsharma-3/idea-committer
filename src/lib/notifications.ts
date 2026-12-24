import type { User } from '@prisma/client';
import { prisma } from './prisma';
import { awaitingReply } from './acquire/prospects';
import { canRemind, reminderAt, DELIVERY_WINDOW } from './reminders';
import { taskDeadline } from './sprint';
import { estimate, sprintTime } from './task-display';
import { REVIEW_WINDOW_HOURS } from './phases';
import { closedByQuit } from './accountability';

type Notice = {
  kind: 'task' | 'proof' | 'missed' | 'sprint' | 'people';
  title: string;
  detail: string;
  action: string;
  href: string;
  at: Date;
};

// Derive the inbox from the owner's current records. No copies of proof or
// prospect details, and no stale reminders after an undo or a completed day.
export async function getNotifications(user: User) {
  const now = new Date();
  const [sprint, campaign] = await Promise.all([
    prisma.sprint.findFirst({
      where: { userId: user.id, status: { not: 'SETUP' } },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        status: true,
        currentDay: true,
        totalDuration: true,
        timezone: true,
        checkinMinute: true,
        consecutiveMisses: true,
        reviewOpenedAt: true,
        quitAt: true,
        completedAt: true,
        failedAt: true,
        endDate: true,
        createdAt: true,
        updatedAt: true,
        quitUndo: { select: { used: true, expiresAt: true } },
        tasks: {
          orderBy: { dayNumber: 'asc' },
          select: {
            id: true,
            status: true,
            dayNumber: true,
            taskTitle: true,
            estimatedHours: true,
            dueAt: true,
            completedAt: true,
            missedAt: true,
            createdAt: true,
          },
        },
        emailEvents: {
          where: {
            kind: { in: ['daily_task', 'final_checkin', 'recovery_task'] },
            sentAt: { not: null },
          },
          select: { idempotencyKey: true },
        },
      },
    }),
    prisma.campaign.findFirst({
      where: { userId: user.id, status: 'ACTIVE' },
      orderBy: { createdAt: 'desc' },
      select: {
        prospects: {
          where: { stage: 'CONTACTED', repliedAt: null },
          select: { stage: true, contactedAt: true, repliedAt: true },
        },
      },
    }),
  ]);
  const zone = sprint?.timezone ?? user.timezone;
  const format = (date: Date) => sprintTime(date, zone);
  const history: Notice[] = [];
  let focus: Notice | null = null;
  let schedule = 'No tasks scheduled.';
  if (sprint) {
    const summary = '/sprint/summary/' + sprint.id;
    const active = sprint.status === 'ACTIVE';
    const paused = sprint.status === 'PAUSED';
    const tasks = sprint.tasks;
    const open = tasks.find((t) => ['UNLOCKED', 'IN_PROGRESS', 'DISPUTED'].includes(t.status));
    const next = tasks.find((t) => t.status === 'LOCKED');
    if (paused) {
      schedule = 'Reminders resume with your sprint.';
      focus = {
        kind: 'sprint',
        title: 'Your sprint is paused',
        detail: 'Resume when you’re ready to reschedule the remaining days.',
        href: '/dashboard',
        action: 'Review sprint',
        at: sprint.updatedAt,
      };
    } else if (!active) {
      const undo =
        sprint.status === 'QUIT' &&
        sprint.quitUndo &&
        !sprint.quitUndo.used &&
        sprint.quitUndo.expiresAt > now;
      focus = {
        kind: 'sprint',
        title: undo ? 'You can still restore your sprint' : 'Your sprint summary is ready',
        detail: undo
          ? 'Restore by ' + format(sprint.quitUndo!.expiresAt) + '.'
          : 'Review your work and choose what to carry into your next sprint.',
        href: undo ? '/accountability' : summary,
        action: undo ? 'Review options' : 'Open summary',
        at: sprint.quitAt ?? sprint.failedAt ?? sprint.completedAt ?? sprint.updatedAt,
      };
    } else if (sprint.reviewOpenedAt) {
      const end = new Date(sprint.reviewOpenedAt.getTime() + REVIEW_WINDOW_HOURS * 3_600_000);
      focus = {
        kind: 'sprint',
        title: 'What got in the way?',
        detail:
          'Review your plan by ' + format(end) + '. Another missed day can end the sprint sooner.',
        action: 'Adjust my plan',
        href: '/dashboard#review',
        at: sprint.reviewOpenedAt,
      };
      schedule = 'Daily emails are on hold during review.';
    } else if (sprint.currentDay < 1) {
      focus = {
        kind: 'sprint',
        title: 'Finish your plan',
        detail: 'Your first task will appear when the plan is ready.',
        href: '/dashboard',
        action: 'Continue setup',
        at: sprint.createdAt,
      };
    } else {
      if (open) {
        const deadline = taskDeadline(sprint, open, tasks[tasks.indexOf(open) + 1]);
        if (!deadline || deadline > now) {
          focus = {
            kind: 'task',
            title: open.taskTitle,
            detail:
              'Day ' +
              open.dayNumber +
              ' of ' +
              sprint.totalDuration +
              ' · ' +
              estimate(open.estimatedHours) +
              (deadline ? ' · Due ' + format(deadline) : ''),
            href: '/sprint/day/' + open.dayNumber,
            action: 'Open task',
            at: open.dueAt && open.dueAt <= now ? open.dueAt : open.createdAt,
          };
        }
      } else if (next?.dueAt && next.dueAt > now) {
        schedule = 'Day ' + next.dayNumber + ' opens ' + format(next.dueAt) + '.';
      }
      const daily = canRemind(user, 'daily', now);
      const recovery = sprint.consecutiveMisses >= 2 && canRemind(user, 'recovery', now);
      if (!daily && !recovery) schedule = 'Daily task emails are off.';
      else {
        for (const [index, t] of tasks.entries()) {
          if ((!daily && t !== open) || !t.dueAt || (t !== open && t.status !== 'LOCKED')) continue;
          if (sprint.emailEvents.some((e) => e.idempotencyKey === 'task:' + t.id)) continue;
          const target = reminderAt(t.dueAt, zone, user.reminderMinute);
          const deadline = taskDeadline(sprint, t, tasks[index + 1]);
          if (
            target.getTime() + DELIVERY_WINDOW <= now.getTime() ||
            (deadline && (target >= deadline || now >= deadline))
          )
            continue;
          schedule =
            target <= now
              ? 'Day ' + t.dayNumber + ' · The task email window is open.'
              : 'Next task email · Day ' + t.dayNumber + ' · ' + format(target);
          break;
        }
      }
    }
    for (const t of tasks) {
      if (closedByQuit(t, sprint)) continue;
      const done = t.status === 'COMPLETED';
      const at = done ? t.completedAt : t.status === 'MISSED' ? t.missedAt : null;
      if (!at) continue;
      history.push({
        kind: done ? 'proof' : 'missed',
        at,
        title: 'Day ' + t.dayNumber + (done ? ' · Proof accepted' : ' · Check-in missed'),
        detail: t.taskTitle,
        action: 'View day',
        href: active || paused ? '/sprint/day/' + t.dayNumber : summary,
      });
    }
  }
  const waiting = campaign?.prospects.filter((row) => awaitingReply(row, now.getTime())) ?? [];
  if (waiting.length) {
    const at = new Date(Math.max(...waiting.map((r) => r.contactedAt!.getTime())) + 3 * 86_400_000);
    history.push({
      kind: 'people',
      at,
      title: 'Review your follow-ups',
      detail:
        waiting.length +
        (waiting.length === 1 ? ' contact has' : ' contacts have') +
        ' no recorded reply after three days.',
      action: 'Review contacts',
      href: '/get-users/people?view=waiting',
    });
  }
  // A pending follow-up should stay visible even during a long sprint.
  const recent = history
    .sort(
      (a, b) =>
        Number(b.kind === 'people') - Number(a.kind === 'people') ||
        b.at.getTime() - a.at.getTime(),
    )
    .slice(0, 8);
  const isNew = (item: Notice) => !user.notificationsReadAt || item.at > user.notificationsReadAt;
  const unread = recent.filter(isNew).length + (focus && isNew(focus) ? 1 : 0);
  const muted =
    user.remindersMutedUntil && user.remindersMutedUntil > now
      ? format(user.remindersMutedUntil)
      : null;
  const present = (item: Notice) => ({
    ...item,
    at: item.at.toISOString(),
    time: format(item.at),
    unread: isNew(item),
  });
  return {
    focus: focus && present(focus),
    recent: recent.map(present),
    unread,
    muted,
    zone,
    schedule,
    through: now.toISOString(),
    minute: user.reminderMinute,
    options: {
      daily: !user.dailyOptOut,
      recovery: !(user.recoveryOptOut ?? user.marketingOptOut),
      updates: !user.marketingOptOut,
    },
  };
}
