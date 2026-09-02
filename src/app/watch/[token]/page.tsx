import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SprintStatus } from '@prisma/client';
import { partnerView } from '@/lib/partner';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'How it is going',
  // A private link. It should never reach an index, and neither should the
  // referrer when someone clicks away from it.
  robots: { index: false, follow: false, nocache: true },
  referrer: 'no-referrer',
};

const STATUS_LINE: Record<SprintStatus, string> = {
  SETUP: 'Not started yet.',
  ACTIVE: 'Running.',
  PAUSED: 'Paused. Nothing is counting against them while it is.',
  COMPLETED: 'Finished. Every day was proved.',
  INCOMPLETE: 'Reached the end with days unfinished.',
  FAILED: 'Ended early after repeated missed days.',
  QUIT: 'They stopped before the end.',
};

/**
 * The Accountable-mode page.
 *
 * Four numbers and a status line. No plan, no tasks, no proof, nothing they
 * wrote, and no way to reply - which is what makes it something a person can
 * be shown without the sprinter having to think about it again.
 *
 * There is deliberately no encouragement button, no nudge, no "send them a
 * message". Accountability works because somebody knows. It does not require
 * a channel, and a channel is how this becomes another thing to avoid.
 */
export default async function WatchPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const view = await partnerView(token);
  if (!view) notFound();

  const total = view.totalDays || null;
  const percent =
    total && total > 0 ? Math.min(100, Math.round((view.completed / total) * 100)) : 0;

  return (
    <div className="mx-auto w-full max-w-measure px-4 py-14 sm:px-6">
      <p className="eyebrow">Accountability link</p>

      <h1 className="display mt-5 text-[clamp(2rem,6vw,3.25rem)] leading-tight">
        {view.sprinterName}
      </h1>

      <p className="mt-5 max-w-[48ch] border-l-2 border-primary bg-primary/[0.05] px-5 py-4 text-[1.0625rem] leading-relaxed">
        {view.commitment}
      </p>

      <p className="mt-5 text-[0.9375rem] text-muted-foreground">{STATUS_LINE[view.status]}</p>

      {/* ---- The four numbers ---- */}
      <dl className="mt-10 grid grid-cols-2 gap-px overflow-hidden border border-border bg-border sm:grid-cols-4">
        <div className="bg-card p-5">
          <dt className="eyebrow">Day</dt>
          <dd className="stat mt-2 text-[1.75rem] tabular-nums">
            {view.currentDay || '—'}
            {total ? <span className="text-muted-foreground">/{total}</span> : null}
          </dd>
        </div>
        <div className="bg-card p-5">
          <dt className="eyebrow">Complete</dt>
          <dd className="stat mt-2 text-[1.75rem] tabular-nums">{percent}%</dd>
        </div>
        <div className="bg-card p-5">
          <dt className="eyebrow">Delivered</dt>
          <dd className="stat mt-2 text-[1.75rem] tabular-nums">{view.completed}</dd>
        </div>
        <div className="bg-card p-5">
          <dt className="eyebrow">Missed</dt>
          <dd className="stat mt-2 text-[1.75rem] tabular-nums">{view.missed}</dd>
        </div>
      </dl>

      {total ? (
        <div className="mt-6">
          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
            <span
              className="block h-full rounded-full bg-primary"
              style={{ width: `${percent}%` }}
            />
          </div>
          {view.daysLeft !== null && (
            <p className="mt-3 text-[0.8125rem] text-muted-foreground">
              {view.daysLeft === 0
                ? 'Last day.'
                : `${view.daysLeft} ${view.daysLeft === 1 ? 'day' : 'days'} left.`}
            </p>
          )}
        </div>
      ) : null}

      <div className="mt-12 border-t pt-6">
        <p className="max-w-[54ch] text-[0.875rem] leading-relaxed text-muted-foreground">
          This is everything the link shows. You cannot see the plan, what they submitted as
          proof, or anything they wrote — and there is no way to message them from here. If you
          want to say something, say it the way you normally would.
        </p>
        <p className="mt-3 text-[0.875rem] leading-relaxed text-muted-foreground">
          You will not be emailed again unless they finish or stop.
        </p>
      </div>
    </div>
  );
}
