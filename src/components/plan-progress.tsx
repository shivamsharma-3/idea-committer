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
export function PlanProgress({ done: initialDone, total }: { done: number; total: number }) {
  const router = useRouter();
  const [done, setDone] = React.useState(initialDone);
  const [status, setStatus] = React.useState<'writing' | 'waiting' | 'stopped'>('writing');
  const [attempt, setAttempt] = React.useState(0);
  const progress = React.useRef(initialDone);

  React.useEffect(() => {
    progress.current = Math.max(progress.current, initialDone);
    setDone(progress.current);
  }, [initialDone]);

  React.useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let quiet = 0;

    async function expand() {
      try {
        const res = await fetch('/api/l2/plan/expand', {
          method: 'POST',
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if ([401, 403, 404, 409].includes(res.status)) {
          setStatus('stopped');
          return;
        }
        if (!res.ok) throw new Error('Expansion unavailable');
        const batch = await res.json();
        if (controller.signal.aborted) return;
        if (batch.state === 'ready') {
          router.refresh();
          return;
        }
        if (batch.done > progress.current) {
          progress.current = batch.done;
          setDone(batch.done);
          setStatus('writing');
          quiet = 0;
          router.refresh();
        } else quiet++;
      } catch {
        if (controller.signal.aborted) return;
        quiet++;
      }

      // Back off after a quiet batch. Give control back after repeated failures.
      if (quiet >= 4) {
        setStatus('stopped');
        return;
      }
      if (quiet) setStatus('waiting');
      timer = setTimeout(expand, quiet === 0 ? 0 : quiet === 1 ? 3000 : 45000);
    }

    void expand();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [router, attempt]);

  return (
    <div className="sticky top-14 z-30 -mx-4 mb-8 border-b bg-background/85 px-4 py-3 backdrop-blur-xl sm:-mx-6 sm:px-6">
      <div className="flex items-center gap-3">
        <Hourglass size={30} value={total > 0 ? done / total : undefined} />
        <div className="min-w-0 flex-1" role="status">
          <p className="text-[0.875rem] leading-snug">
            <span className="tabular-nums text-foreground">{done}</span> of{' '}
            <span className="tabular-nums">{total}</span> days written
          </p>
          <p className="text-[0.8125rem] leading-snug text-muted-foreground">
            {status === 'stopped'
              ? 'Plan paused. Your progress is saved.'
              : status === 'waiting'
                ? 'Taking longer than usual. We’ll retry automatically.'
                : 'You can leave and return to My sprint.'}
          </p>
        </div>
        {status === 'stopped' && (
          <button
            type="button"
            className="link min-h-11 text-sm"
            onClick={() => {
              setStatus('writing');
              setAttempt((n) => n + 1);
              router.refresh();
            }}
          >
            Try again
          </button>
        )}
      </div>
    </div>
  );
}
