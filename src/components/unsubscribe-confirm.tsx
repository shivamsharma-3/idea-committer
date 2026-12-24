'use client';

import * as React from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';

export function UnsubscribeConfirm({ token, label }: { token: string; label: string }) {
  const [status, setStatus] = React.useState<'idle' | 'working' | 'done' | 'error'>('idle');

  async function confirm() {
    setStatus('working');
    try {
      const response = await fetch(`/api/unsubscribe?token=${encodeURIComponent(token)}`, {
        method: 'POST',
      });
      if (!response.ok) {
        setStatus('error');
        return;
      }
      setStatus('done');
    } catch {
      setStatus('error');
    }
  }

  if (!token) {
    return (
      <div>
        <h1 className="display text-[1.75rem]">This link is invalid</h1>
        <p className="mt-3 text-[0.9375rem] text-muted-foreground">
          Open the link from the bottom of one of our emails and it will work.
        </p>
      </div>
    );
  }

  if (status === 'done') {
    return (
      <div>
        <h1 className="display text-[1.75rem]">Emails stopped</h1>
        <p className="mt-3 leading-relaxed text-muted-foreground">
          You’ve turned off {label}. Your sprint schedule hasn’t changed.
        </p>
        <Link
          href="/notifications"
          className="mt-6 inline-block text-[0.875rem] underline decoration-border underline-offset-4"
        >
          Manage notifications
        </Link>
      </div>
    );
  }

  return (
    <div>
      <h1 className="display text-[1.75rem]">Stop {label}?</h1>
      <p className="mt-3 leading-relaxed text-muted-foreground">
        Your sprint will keep running. Deadlines stay the same, and you’ll still get sign-in links
        and sprint confirmations.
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
