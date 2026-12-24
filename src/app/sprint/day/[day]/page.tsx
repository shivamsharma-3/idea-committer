import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { SprintStatus, TaskStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { TaskConsole } from '@/components/task-console';
import {
  ArrowLeft,
  ArrowUpRight,
  CalendarClock,
  Clock3,
  LockKeyhole,
  Map,
  Paperclip,
} from 'lucide-react';
import { TaskSteps } from '@/components/task-steps';
import { taskDeadline } from '@/lib/sprint';
import { estimate, proofLabel, taskLabel, sprintTime } from '@/lib/task-display';
import { stripMarkdown } from '@/lib/prose';
import { describeCheck, readChecks } from '@/lib/verify';
import { dependencyStates, MAX_DEFERS_PER_TASK } from '@/lib/defer';
import { MAX_SKIPS, PHASE_LABEL } from '@/lib/phases';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: "Today's task",
  robots: { index: false, follow: false },
};

type Resource = { title: string; url: string; description: string };
type HelpNote = { askedAt: string; block: string; help: string };
type QuestionNote = { askedAt: string; question: string; answer: string; verdict: string };

export default async function DayPage({ params }: { params: Promise<{ day: string }> }) {
  const { day } = await params;
  const dayNumber = Number(day);
  if (!Number.isInteger(dayNumber) || dayNumber < 1) notFound();

  const user = await getCurrentUser();
  if (!user) redirect(`/register?intent=returning&to=/sprint/day/${dayNumber}`);

  const sprint = await prisma.sprint.findFirst({
    where: { userId: user.id, status: { in: [SprintStatus.ACTIVE, SprintStatus.PAUSED] } },
    orderBy: { createdAt: 'desc' },
  });
  if (!sprint) redirect('/dashboard');

  const task = await prisma.executionTask.findFirst({
    where: { sprintId: sprint.id, dayNumber },
  });
  if (!task) notFound();

  const paused = sprint.status === SprintStatus.PAUSED;
  const nav = (
    <div className="flex items-center justify-between gap-4 text-sm font-medium text-primary">
      <Link
        href="/dashboard"
        className="inline-flex min-h-11 items-center gap-2 hover:underline underline-offset-4"
      >
        <ArrowLeft className="size-4" />
        My sprint
      </Link>
      <Link
        href="/sprint/plan"
        className="inline-flex min-h-11 items-center gap-2 hover:underline underline-offset-4"
      >
        <Map className="size-4" />
        Full plan
      </Link>
    </div>
  );

  if (task.status === TaskStatus.LOCKED) {
    return (
      <div className="mx-auto max-w-[44rem] px-5 py-8">
        {nav}
        <section className="mt-6 rounded-2xl border bg-card p-6 shadow-sm sm:p-9">
          <p className="eyebrow flex items-center gap-2">
            <LockKeyhole className="size-4" />
            Day {dayNumber} · Locked
          </p>
          <h1 className="display mt-5 break-words text-4xl leading-tight">
            {stripMarkdown(task.taskTitle)}
          </h1>
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
            {paused
              ? 'This day will be rescheduled when you resume your sprint.'
              : task.dueAt
                ? `Scheduled to open ${sprintTime(task.dueAt, sprint.timezone)}.`
                : 'This task will open at a future check-in.'}
          </p>
          <Link href="/dashboard" className="link mt-6 inline-block">
            Back to your sprint
          </Link>
        </section>
      </div>
    );
  }

  const [dependencies, next] = await Promise.all([
    dependencyStates(sprint.id, task.dependsOn),
    prisma.executionTask.findFirst({
      where: { sprintId: sprint.id, dayNumber: { gt: dayNumber } },
      orderBy: { dayNumber: 'asc' },
      select: { dayNumber: true, taskTitle: true, dueAt: true, status: true },
    }),
  ]);
  const checks = readChecks(task.checks);
  const resources = (Array.isArray(task.resources) ? task.resources : []) as Resource[];
  const paid = task.aiRecommended === 'PAID' && task.toolPaid;
  const tool = paid ? task.toolPaid : task.toolFree;
  const toolUrl = paid ? task.toolPaidUrl : task.toolFreeUrl;
  const closed =
    task.status === TaskStatus.COMPLETED ||
    task.status === TaskStatus.OVERRIDDEN ||
    task.status === TaskStatus.MISSED;
  const active = !closed && !paused;
  const deadline = taskDeadline(sprint, task, next);
  const time = (date: Date) => sprintTime(date, sprint.timezone);

  return (
    <div className="mx-auto w-full max-w-measure px-5 pb-14 pt-5 [overflow-wrap:anywhere] sm:px-6 sm:pt-8">
      {nav}
      <div className="mt-5 border-b pb-6">
        <p className="eyebrow">
          Day {dayNumber} of {sprint.totalDuration} · {PHASE_LABEL[task.phase]}
        </p>
        <h1 className="display mt-4 max-w-[36ch] text-[clamp(2rem,4vw,3rem)] leading-[1.1]">
          {stripMarkdown(task.taskTitle)}
        </h1>
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3 text-[.8125rem] text-muted-foreground">
          <span className="flex items-center gap-2">
            <Clock3 className="size-4" />
            {estimate(task.estimatedHours)} estimated
          </span>
          <span className="flex items-center gap-2">
            <Paperclip className="size-4" />
            {proofLabel[task.proofKind]}
          </span>
          {active && deadline && (
            <span className="flex items-center gap-2">
              <CalendarClock className="size-4" />
              Due {time(deadline)}
            </span>
          )}
          {!active && (
            <span className="font-medium text-primary">
              {closed ? taskLabel[task.status] : 'Paused'}
            </span>
          )}
        </div>
      </div>

      <div className="mt-6 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(24rem,40%)] lg:gap-12">
        <div className="min-w-0">
          <section className="rounded-xl border border-primary/15 bg-primary/[.06] p-5 sm:p-6">
            <h2 className="eyebrow">What to deliver</h2>
            <p className="mt-3 text-base font-medium leading-relaxed">
              {stripMarkdown(task.deliverable)}
            </p>
            {checks.length > 0 && (
              <div className="mt-4 border-t border-primary/15 pt-4 text-sm">
                <h3 className="font-medium text-primary">Automatic checks</h3>
                <ul className="mt-2 list-disc space-y-1 pl-5 leading-relaxed marker:text-primary">
                  {checks.map((check, i) => (
                    <li key={i}>{describeCheck(check)}</li>
                  ))}
                </ul>
              </div>
            )}
            {active && (
              <a
                className="link mt-4 inline-flex items-center gap-2 text-sm lg:hidden"
                href="#proof"
              >
                Go to proof ↓
              </a>
            )}
          </section>
          {task.whyThisTask && (
            <p className="mt-5 text-[.9375rem] leading-relaxed text-muted-foreground">
              {stripMarkdown(task.whyThisTask)}
            </p>
          )}
          {dependencies.length > 0 && (
            <ul className="mt-5 space-y-2 text-sm">
              {dependencies.map((dep) => (
                <li key={dep.dayNumber}>
                  Builds on{' '}
                  <Link href={`/sprint/day/${dep.dayNumber}`} className="link">
                    Day {dep.dayNumber} · {dep.title}
                  </Link>{' '}
                  ({taskLabel[dep.status]})
                </li>
              ))}
            </ul>
          )}
          <TaskSteps key={task.id} text={task.taskDescription} active={active} />
          {(tool || resources.length > 0 || task.aiRecommendationReason) && (
            <section className="mt-7 border-t pt-6">
              <h2 className="display text-2xl">Tools and resources</h2>
              {tool && (
                <p className="mt-4 text-sm">
                  Suggested tool ·{' '}
                  {toolUrl && /^https?:\/\//i.test(toolUrl) ? (
                    <a className="link" href={toolUrl} target="_blank" rel="noreferrer">
                      {tool}
                    </a>
                  ) : (
                    tool
                  )}
                </p>
              )}
              {task.aiRecommendationReason && (
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  {task.aiRecommendationReason}
                </p>
              )}
              <ul className="mt-4 space-y-4 text-sm">
                {resources
                  .filter((resource) => resource && /^https?:\/\//i.test(resource.url))
                  .map((resource, i) => (
                    <li key={i}>
                      <a
                        className="inline-flex items-center gap-1 text-primary underline underline-offset-4"
                        href={resource.url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {resource.title}
                        <ArrowUpRight className="size-4 shrink-0" />
                      </a>
                      {resource.description && (
                        <p className="mt-1 text-muted-foreground">{resource.description}</p>
                      )}
                    </li>
                  ))}
              </ul>
            </section>
          )}
        </div>
        <div id="proof" className="min-w-0 scroll-mt-20">
          <TaskConsole
            key={task.id}
            taskId={task.id}
            dayNumber={dayNumber}
            status={task.status}
            paused={paused}
            proofKind={task.proofKind}
            lastReview={task.proofReviewNote}
            previousType={task.proofType}
            previousContent={task.proofContent}
            minWords={Math.max(0, ...checks.map((c) => (c.type === 'min_words' ? c.count : 0)))}
            next={
              next
                ? {
                    day: next.dayNumber,
                    title: stripMarkdown(next.taskTitle),
                    opens:
                      next.status === TaskStatus.LOCKED && next.dueAt && !paused
                        ? time(next.dueAt)
                        : null,
                  }
                : null
            }
            resubmissionsLeft={task.resubmissionsLeft}
            skipsUsed={sprint.skipsUsed}
            maxSkips={MAX_SKIPS}
            userApproach={task.userApproach}
            priorHelp={(Array.isArray(task.helpNotes) ? task.helpNotes : []) as HelpNote[]}
            priorQuestions={(Array.isArray(task.questions) ? task.questions : []) as QuestionNote[]}
            canDefer={task.deferCount < MAX_DEFERS_PER_TASK}
          />
        </div>
      </div>
    </div>
  );
}
