import type { Metadata } from 'next';
import { partnerView } from '@/lib/partner';
import { Control } from '@/components/accountability/control';
import { ShieldCheck } from 'lucide-react';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Accountability link',
  robots: { index: false, follow: false, nocache: true },
  referrer: 'no-referrer',
};
const status = {
  SETUP: 'Getting ready',
  ACTIVE: 'In progress',
  PAUSED: 'Paused',
  QUIT: 'Stopped early',
  COMPLETED: 'Finished',
  FAILED: 'Ended early',
  INCOMPLETE: 'Ended with unfinished days',
};

export default async function WatchPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const view = await partnerView(token);
  return (
    <div className="mx-auto w-full max-w-2xl px-5 py-14">
      <p className="eyebrow flex items-center gap-2">
        <ShieldCheck size={16} />
        Accountability partner
      </p>
      {!view ? (
        <>
          <h1 className="display mt-5 text-4xl">This link is closed</h1>
          <p className="mt-3 text-muted-foreground">
            No sprint information is available through this link.
          </p>
        </>
      ) : (
        <>
          <h1 className="display mt-5 text-4xl [overflow-wrap:anywhere] sm:text-5xl">
            {view.invited
              ? view.name + ' invited you to follow a sprint'
              : view.name + ' · ' + status[view.status]}
          </h1>
          {view.invited ? (
            <p className="mt-5 leading-relaxed">
              Accept to see day counts and sprint status. The sprint owner can see that you accepted
              and when this link was last opened.
            </p>
          ) : (
            <section className="mesh my-7 rounded-2xl border bg-card p-6">
              <h2 className="display text-3xl">
                {view.currentDay
                  ? 'Day ' + view.currentDay + ' of ' + view.totalDays
                  : 'Waiting for day one'}
              </h2>
              <div className="my-5 h-2 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full bg-primary"
                  style={{
                    width: (view.totalDays ? (100 * view.completed) / view.totalDays : 0) + '%',
                  }}
                />
              </div>
              <dl className="grid grid-cols-3 gap-2">
                {[
                  ['Proved', view.completed],
                  ['Skipped', view.skipped],
                  ['Missed', view.missed],
                ].map(([title, count]) => (
                  <div key={title}>
                    <dt className="text-sm text-muted-foreground">{title}</dt>
                    <dd className="stat mt-1 text-2xl">{count}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
            Anyone with this link can access this view. Keep it private. The commitment, tasks,
            proof and personal notes stay hidden.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            {view.invited && <Control action="accept" token={token} />}
            <Control action="decline" token={token} />
          </div>
        </>
      )}
    </div>
  );
}
