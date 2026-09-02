'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Hourglass } from '@/components/ui/loader';

/**
 * Drives plan expansion from wherever the user happens to be looking.
 *
 * This used to live inside the pace form, which meant the only way to watch a
 * plan being built was to sit on a spinner. It is a strip now, so it can sit
 * at the top of the plan itself while the days fill in underneath it.
 *
 * Two jobs: keep calling expand until every day exists, and refresh the server
 * component after each batch so the new days appear. `router.refresh()` is the
 * whole trick - the page is a server component reading straight from the
 * database, so a refresh is all that is needed to render the days that just
 * landed. No duplicate client-side model of the plan, and nothing to keep in
 * sync.
 */
export function PlanProgress({
  done: initialDone,
  total,
}: {
  done: number;
  total: number;
}) {
  const router = useRouter();
  const [done, setDone] = React.useState(initialDone);
  const [stalled, setStalled] = React.useState(false);

  // The server is the source of truth. When a refresh brings in more days,
  // take its number rather than holding a stale local one.
  React.useEffect(() => {
    setDone((current) => (initialDone > current ? initialDone : current));
  }, [initialDone]);

  React.useEffect(() => {
    if (done >= total) return;

    let cancelled = false;
    let lastSeen = done;
    let quiet = 0;

    void (async () => {
      for (let guard = 0; guard < 60 && !cancelled; guard += 1) {
        let payload: { done: number; total: number; state: string } | null = null;

        try {
          const res = await fetch('/api/l2/plan/expand', { method: 'POST' });
          if (res.ok) payload = await res.json();
        } catch {
          // A dropped connection costs one batch. Wait and carry on.
        }

        if (cancelled) return;

        if (payload) {
          setDone(payload.done);
          if (payload.done > lastSeen) {
            lastSeen = payload.done;
            quiet = 0;
            setStalled(false);
            // Bring in the days that just landed.
            router.refresh();
          } else {
            quiet += 1;
          }

          if (payload.state === 'ready') {
            router.refresh();
            return;
          }
        } else {
          quiet += 1;
        }

        // Nothing written two rounds running means the model's per-minute
        // budget is spent. Hammering it just spends the next window on
        // another rejection, so wait one out.
        if (quiet >= 2) {
          setStalled(true);
          await new Promise((r) => setTimeout(r, 45_000));
        }
      }
    })();

    return () => {
      cancelled = true;
    };
    // Deliberately not keyed on `done`: this loop owns its own progress and
    // re-running it on every batch would start a second one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [total, router]);

  if (done >= total) return null;

  return (
    <div className="sticky top-14 z-30 -mx-4 mb-8 border-b bg-background/85 px-4 py-3 backdrop-blur-xl sm:-mx-6 sm:px-6">
      <div className="flex items-center gap-3">
        <Hourglass size={30} value={total > 0 ? done / total : undefined} />
        <div className="min-w-0 flex-1">
          <p className="text-[0.875rem] leading-snug">
            <span className="tabular-nums text-foreground">{done}</span> of{' '}
            <span className="tabular-nums">{total}</span> days written
          </p>
          <p className="text-[0.8125rem] leading-snug text-muted-foreground">
            {stalled
              ? 'Paused a moment - the Architect is rate limited. It picks up on its own.'
              : 'The rest are being written now. You can start day 1 without waiting.'}
          </p>
        </div>
      </div>
    </div>
  );
}
