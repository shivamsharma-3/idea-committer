'use client';

import * as React from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';

/**
 * The warning the spec requires before a check-in unsubscribe: "This will pause
 * your sprint." Stated once, factually, with an equally weighted way out.
 */
export function UnsubscribeConfirm({ token }: { token: string }) {
  const [status, setStatus] = React.useState<'idle' | 'working' | 'done' | 'error'>('idle');
  const [paused, setPaused] = React.useState(false);

  async function confirm() {
    setStatus('working');
    try {
      const response = await fetch(`/api/unsubscribe?token=${encodeURIComponent(token)}`, {
        method: 'POST',
      });
      const data = await response.json();
      if (!response.ok) {
        setStatus('error');
        return;
      }
      setPaused(Boolean(data.paused));
      setStatus('done');
    } catch {
      setStatus('error');
    }
  }

  if (!token) {
    return (
      <div>
        <h1 className="display text-[1.75rem]">That link is incomplete</h1>
        <p className="mt-3 text-[0.9375rem] text-muted-foreground">
          Open the link from the bottom of one of our emails and it will work.
        </p>
      </div>
    );
  }

  if (status === 'done') {
    return (
      <div>
        <h1 className="display text-[1.75rem]">Done</h1>
        <p className="mt-3 text-[0.9375rem] leading-relaxed text-muted-foreground">
          {paused
            ? 'The check-in emails have stopped and your sprint is paused. It is not cancelled and nothing was lost. Check in from the dashboard any time and it picks up from where it was.'
            : 'You will not get those emails again.'}
        </p>
        <Link
          href="/dashboard"
          className="mt-6 inline-block text-[0.875rem] underline decoration-border underline-offset-4"
        >
          Go to my sprint
        </Link>
      </div>
    );
  }

  return (
    <div>
      <h1 className="display text-[1.75rem]">Stop the check-in emails?</h1>
      <p className="mt-3 text-[0.9375rem] leading-relaxed text-muted-foreground">
        This will pause your sprint. Paused is a state, not a failure: your commitment, your
        check-ins and your day count all stay exactly as they are, and one check-in from the
        dashboard starts them again.
      </p>

      <div className="mt-7 flex flex-wrap items-center gap-4">
        <Button variant="outline" onClick={confirm} disabled={status === 'working'}>
          {status === 'working' ? 'Stopping…' : 'Stop the emails'}
        </Button>
        <Link
          href="/dashboard"
          className="text-[0.875rem] text-muted-foreground underline decoration-border underline-offset-4 transition-colors hover:text-foreground"
        >
          Keep them
        </Link>
      </div>

      {status === 'error' && (
        <p className="mt-5 text-[0.8125rem] text-destructive" role="alert">
          That link did not work. It may have been generated for an account that no longer exists.
        </p>
      )}
    </div>
  );
}
