import { recordedProgress } from '@/lib/accountability';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { LockKeyhole, Users, Globe2 } from 'lucide-react';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { Control } from '@/components/accountability/control';
import { Recovery } from '@/components/accountability/recovery';
import { RECOVERY, STALL_LABEL } from '@/lib/blockers';
import type { StallReason } from '@prisma/client';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'My accountability',
  robots: { index: false, follow: false },
};
const status = {
  SETUP: 'Draft',
  ACTIVE: 'Active',
  PAUSED: 'Paused',
  COMPLETED: 'Finished',
  INCOMPLETE: 'Incomplete',
  FAILED: 'Ended early',
  QUIT: 'Stopped',
};
const invitation = {
  INVITED: 'Invitation issued',
  ACCEPTED: 'Accepted',
  DECLINED: 'Declined',
  REVOKED: 'Access closed',
};
export default async function Accountability() {
  const user = await getCurrentUser();
  if (!user) redirect('/register');
  const sprints = await prisma.sprint.findMany({
    where: { userId: user.id, status: { not: 'SETUP' } },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      commitment: true,
      status: true,
      intensityLevel: true,
      currentDay: true,
      quitAt: true,
      tasks: { select: { status: true, missedAt: true } },
      totalDuration: true,
      timezone: true,
      partners: { select: { id: true, email: true, status: true, lastViewedAt: true } },
      quitUndo: { select: { id: true, used: true, expiresAt: true } },
      wallEntry: {
        select: {
          id: true,
          idea: true,
          displayName: true,
          isVisible: true,
          anonymized: true,
          moderation: true,
          helpWanted: true,
          undoneAt: true,
          cameBackAt: true,
          blockerTag: true,
        },
      },
    },
  });
  return (
    <div className="mx-auto w-full max-w-3xl px-5 py-12">
      <Link className="link text-sm" href="/dashboard">
        Back to my sprint
      </Link>
      <h1 className="display mt-6 text-4xl sm:text-5xl">My accountability</h1>
      <p className="mt-3 leading-relaxed text-muted-foreground">
        Review who can see your progress and manage past Wall entries. Your proof stays private.
      </p>
      {!sprints.length && (
        <p className="mt-7 rounded-xl border p-5">
          No sprints yet.{' '}
          <Link className="link" href="/begin">
            Start a sprint
          </Link>
        </p>
      )}
      {sprints.map((s, index) => {
        const entry = s.wallEntry;
        const progress = recordedProgress(s.tasks, s);
        const mode = s.intensityLevel;
        const publicMode = mode === 'PUBLIC';
        const Icon = publicMode ? Globe2 : mode === 'ACCOUNTABLE' ? Users : LockKeyhole;
        const visible =
          entry?.isVisible &&
          !entry.anonymized &&
          !entry.undoneAt &&
          entry.moderation === 'APPROVED';
        const blocker = entry?.blockerTag as StallReason | undefined;
        return (
          <section
            key={s.id}
            className="mt-6 rounded-2xl border bg-card p-5 [overflow-wrap:anywhere] sm:p-7"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="eyebrow flex items-center gap-2">
                <Icon size={15} />
                {mode} · {status[s.status]}
              </p>
              {s.currentDay > 0 && (
                <span className="stat text-sm text-muted-foreground">
                  Day {s.currentDay} / {s.totalDuration}
                </span>
              )}
            </div>
            <h2 className="display mt-4 text-2xl">{s.commitment}</h2>
            {progress.total > 0 && (
              <div className="mt-5">
                <dl className="flex flex-wrap gap-x-7 gap-y-2">
                  {(
                    [
                      ['Proved', progress.completed],
                      ['Skipped', progress.skipped],
                      ['Missed', progress.missed],
                    ] as const
                  ).map(([label, count]) => (
                    <div key={label} className="flex flex-row-reverse items-center gap-2">
                      <dt className="text-sm text-muted-foreground">{label}</dt>
                      <dd className="stat text-lg">{count}</dd>
                    </div>
                  ))}
                </dl>
                <div aria-hidden className="mt-2 flex h-2 overflow-hidden rounded-full bg-muted">
                  {[progress.completed, progress.skipped, progress.missed].map((value, i) => (
                    <span
                      key={i}
                      className={['bg-primary', 'bg-amber-500', 'bg-clay'][i]}
                      style={{ width: (value / progress.total) * 100 + '%' }}
                    />
                  ))}
                </div>
              </div>
            )}
            {index === 0 && s.status === 'QUIT' && (
              <Recovery sprintId={s.id} undo={s.quitUndo} timezone={s.timezone} />
            )}
            <div className="mt-5 border-t pt-5 text-sm leading-relaxed">
              {mode === 'ACCOUNTABLE' ? (
                <>
                  <p>
                    The invitation shares your display name, sprint status and day counts. Anyone
                    with the link can use it until access closes.
                  </p>
                  {!s.partners.length && <p className="mt-3">No invitation is active.</p>}
                  {s.partners.map((p) => (
                    <div
                      key={p.id}
                      className="mt-4 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div>
                        <p className="font-medium">
                          {p.email.slice(0, 1)}•••@{p.email.split('@')[1]} · {invitation[p.status]}
                        </p>
                        {p.lastViewedAt && (
                          <p className="text-muted-foreground">
                            Last opened{' '}
                            {p.lastViewedAt.toLocaleString('en-US', {
                              dateStyle: 'medium',
                              timeStyle: 'short',
                              timeZone: s.timezone,
                            })}{' '}
                            ({s.timezone})
                          </p>
                        )}
                      </div>
                      {['INVITED', 'ACCEPTED'].includes(p.status) && (
                        <Control action="revoke" sprintId={s.id} id={p.id} />
                      )}
                    </div>
                  ))}
                </>
              ) : publicMode ? (
                <>
                  {!entry || entry.undoneAt ? (
                    <p>
                      {s.status === 'ACTIVE' || s.status === 'PAUSED'
                        ? 'If this sprint stops early, your display name, idea, stopping day and reason can appear on the Wall.'
                        : 'No current Wall entry.'}
                    </p>
                  ) : (
                    <>
                      <p className="font-medium">
                        {visible
                          ? 'Published on the Wall'
                          : entry.isVisible && entry.moderation === 'PENDING'
                            ? 'Awaiting review · hidden from the Wall'
                            : 'Off the Wall'}
                      </p>
                      {visible && (
                        <p className="mt-2 text-muted-foreground">
                          {entry.displayName} · {entry.idea}
                          {entry.cameBackAt && ' · Offers closed'}
                        </p>
                      )}
                      <div className="mt-4 flex flex-wrap items-end gap-3">
                        {visible && !entry.cameBackAt && (
                          <Control
                            action={entry.helpWanted ? 'close' : 'open'}
                            id={entry.id}
                            sprintId={s.id}
                          />
                        )}
                        {entry.isVisible && !entry.anonymized && (
                          <Control action="hide" id={entry.id} sprintId={s.id} />
                        )}
                      </div>
                      {blocker && Object.hasOwn(RECOVERY, blocker) && (
                        <p className="mt-4 text-muted-foreground">
                          {STALL_LABEL[blocker]} · {RECOVERY[blocker].step}
                        </p>
                      )}
                    </>
                  )}
                </>
              ) : (
                <p>This sprint is off the Wall. No partner has access.</p>
              )}
            </div>
          </section>
        );
      })}
      <Link href="/wall" className="link mt-8 inline-block text-sm">
        View the public Wall
      </Link>
    </div>
  );
}
