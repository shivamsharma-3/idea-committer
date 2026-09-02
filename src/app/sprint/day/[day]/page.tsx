import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { SprintStatus, TaskStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { TaskConsole } from '@/components/task-console';
import { Prose } from '@/components/prose';
import { stripMarkdown } from '@/lib/prose';
import { describeCheck, readChecks } from '@/lib/verify';
import { dependencyStates, MAX_DEFERS_PER_TASK } from '@/lib/defer';
import { MAX_SKIPS, PHASE_LABEL, rulesFor } from '@/lib/phases';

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
  if (!user) redirect('/register');

  const sprint = await prisma.sprint.findFirst({
    where: { userId: user.id, status: { in: [SprintStatus.ACTIVE, SprintStatus.PAUSED] } },
    orderBy: { createdAt: 'desc' },
  });
  if (!sprint) redirect('/dashboard');

  const task = await prisma.executionTask.findFirst({
    where: { sprintId: sprint.id, dayNumber },
  });
  if (!task) notFound();

  // A locked day is not an error, it is just not today. Saying so beats a 404.
  if (task.status === TaskStatus.LOCKED) {
    return (
      <div className="mx-auto w-full max-w-measure px-4 py-16 sm:px-6">
        <p className="eyebrow">Day {dayNumber}</p>
        <h1 className="display mt-4 text-[clamp(1.75rem,5vw,2.5rem)]">Not yet.</h1>
        <p className="mt-4 text-[0.9375rem] leading-relaxed text-muted-foreground">
          This day unlocks{' '}
          {task.dueAt
            ? task.dueAt.toLocaleString(undefined, {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
                hour: 'numeric',
                minute: '2-digit',
              })
            : 'when the days before it are done'}
          .
        </p>
        <Link
          href="/dashboard"
          className="mt-8 inline-block text-[0.9375rem] underline underline-offset-4"
        >
          Back to your sprint
        </Link>
      </div>
    );
  }

  const resources = (Array.isArray(task.resources) ? task.resources : []) as Resource[];
  const checks = readChecks(task.checks);
  const helpNotes = (Array.isArray(task.helpNotes) ? task.helpNotes : []) as HelpNote[];
  const questionNotes = (Array.isArray(task.questions) ? task.questions : []) as QuestionNote[];
  const dependencies = await dependencyStates(sprint.id, task.dependsOn);
  const tool = task.aiRecommended === 'PAID' ? task.toolPaid : task.toolFree;
  const toolUrl = task.aiRecommended === 'PAID' ? task.toolPaidUrl : task.toolFreeUrl;

  const done = task.status === TaskStatus.COMPLETED || task.status === TaskStatus.OVERRIDDEN;
  const missed = task.status === TaskStatus.MISSED;

  return (
    <div className="mx-auto w-full max-w-measure px-4 py-12 sm:px-6">
      <div className="flex items-baseline justify-between gap-4">
        <p className="eyebrow">
          Day {dayNumber} of {sprint.totalDuration} · {PHASE_LABEL[task.phase]}
        </p>
        <Link
          href="/sprint/plan"
          className="text-[0.8125rem] text-muted-foreground underline-offset-4 hover:underline"
        >
          Where this fits
        </Link>
      </div>

      <h1 className="display-lower mt-4 text-[clamp(1.5rem,4vw,2.25rem)] leading-tight">
        {task.taskTitle}
      </h1>

      <p className="stat mt-4 text-[0.8125rem] text-muted-foreground">
        About {task.estimatedHours} {task.estimatedHours === 1 ? 'hour' : 'hours'}
        {tool && (
          <>
            {' · '}
            {toolUrl ? (
              <a href={toolUrl} target="_blank" rel="noreferrer" className="underline underline-offset-4">
                {tool}
              </a>
            ) : (
              tool
            )}
          </>
        )}
      </p>

      {/*
        Why this day exists, above the instructions rather than below them.

        Somebody who thinks today looks pointless decides that in the first few
        seconds, before reading any steps. An explanation underneath the thing
        it is meant to justify arrives after the decision has been made.
      */}
      {task.whyThisTask && (
        <p className="mt-7 max-w-[60ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
          <span className="text-foreground">Why this one, here: </span>
          {stripMarkdown(task.whyThisTask)}
        </p>
      )}

      {/*
        The dependency chain, stated as fact.

        A missed dependency is the single most useful thing this page can say:
        it explains why today feels impossible without the person having to
        work it out, and it is the difference between a plan and a list of
        tasks that merely happen to be in an order.
      */}
      {dependencies.length > 0 && (
        <ul className="mt-4 space-y-1.5">
          {dependencies.map((dep) => {
            const done =
              dep.status === TaskStatus.COMPLETED || dep.status === TaskStatus.OVERRIDDEN;
            const lost = dep.status === TaskStatus.MISSED;
            return (
              <li key={dep.dayNumber} className="text-[0.875rem] leading-relaxed">
                <span
                  className={
                    lost ? 'text-clay' : done ? 'text-muted-foreground' : 'text-muted-foreground'
                  }
                >
                  Needs day {dep.dayNumber}
                </span>{' '}
                <Link
                  href={`/sprint/day/${dep.dayNumber}`}
                  className="underline decoration-border underline-offset-4 hover:decoration-foreground"
                >
                  {dep.title}
                </Link>
                <span className="text-muted-foreground">
                  {done
                    ? ' — done'
                    : lost
                      ? ' — missed, so parts of today may be blocked'
                      : ' — not finished yet'}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      <Prose text={task.taskDescription} className="mt-8" />

      <div className="mt-8 border-l-2 border-primary bg-muted/40 p-4">
        <p className="text-[0.8125rem] uppercase tracking-[0.07em] text-muted-foreground">
          Done looks like
        </p>
        <p className="mt-1.5 text-[0.9375rem] leading-relaxed">
          {stripMarkdown(task.deliverable)}
        </p>

        {/*
          What a program will check, stated before anything is submitted.
          Checks that surface only in a rejection teach the bar by failing
          people at it.
        */}
        {checks.length > 0 && (
          <p className="mt-3 text-[0.8125rem] leading-relaxed text-muted-foreground">
            <span className="text-foreground">Checked automatically:</span>{' '}
            {checks.map(describeCheck).join('; ')}. Anything these cannot settle is read by
            your coach instead.
          </p>
        )}
      </div>

      {task.aiRecommendationReason && (
        <p className="mt-5 text-[0.875rem] leading-relaxed text-muted-foreground">
          {task.aiRecommendationReason}
        </p>
      )}

      {resources.length > 0 && (
        <section className="mt-8">
          <p className="text-[0.8125rem] uppercase tracking-[0.07em] text-muted-foreground">
            Worth reading first
          </p>
          <ul className="mt-3 space-y-2.5">
            {resources.map((resource, index) => (
              <li key={index}>
                <a
                  href={resource.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[0.9375rem] underline underline-offset-4"
                >
                  {resource.title}
                </a>
                {resource.description && (
                  <p className="text-[0.875rem] text-muted-foreground">{resource.description}</p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {sprint.status === SprintStatus.PAUSED ? (
        /*
          The console would render, take a submission and then be refused by
          the API, which requires an ACTIVE sprint. Saying so up front beats
          letting someone write out their proof and then rejecting it.
        */
        <div className="mt-10 rounded-xl border p-6">
          <p className="eyebrow">Paused</p>
          <p className="mt-3 max-w-[52ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
            You can read the day, but nothing can be submitted while the sprint is paused - and
            nothing is counting against you either. Start again from your sprint page when you
            are ready.
          </p>
          <Link
            href="/dashboard"
            className="mt-5 inline-block text-[0.9375rem] underline underline-offset-4"
          >
            Back to your sprint
          </Link>
        </div>
      ) : missed ? (
        <div className="mt-10 rounded-xl border p-6">
          <p className="eyebrow">This day closed</p>
          <p className="mt-3 text-[0.9375rem] leading-relaxed text-muted-foreground">
            The deadline passed before proof arrived. It stays on the record as it happened - but
            the sprint keeps going, and the next day is what counts now.
          </p>
          {task.proofReviewNote && (
            <p className="mt-4 border-l-2 pl-4 text-[0.875rem] leading-relaxed">
              {task.proofReviewNote}
            </p>
          )}
        </div>
      ) : (
        <TaskConsole
          taskId={task.id}
          dayNumber={dayNumber}
          deliverable={task.deliverable}
          resubmissionsLeft={task.resubmissionsLeft}
          skipsUsed={sprint.skipsUsed}
          maxSkips={MAX_SKIPS}
          done={done}
          userApproach={task.userApproach}
          stuckStyle={rulesFor(task.phase).stuckHelpStyle}
          priorHelp={helpNotes}
          priorQuestions={questionNotes}
          canDefer={task.deferCount < MAX_DEFERS_PER_TASK}
        />
      )}
    </div>
  );
}
