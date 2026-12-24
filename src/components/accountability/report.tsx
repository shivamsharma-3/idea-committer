'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Flag } from 'lucide-react';

export function Report({ sprintId }: { sprintId: string }) {
  const [state, setState] = useState<'closed' | 'open' | 'busy' | 'done' | 'error'>('closed');
  if (state === 'done')
    return (
      <p role="status" className="mt-3 text-xs text-primary">
        Reported for review.
      </p>
    );
  if (state === 'closed')
    return (
      <button
        onClick={() => setState('open')}
        className="mt-3 flex items-center gap-1 py-1 text-xs text-muted-foreground hover:text-foreground"
      >
        <Flag size={12} />
        Report
      </button>
    );
  return (
    <form
      className="mt-4 space-y-3 border-t pt-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const reason = new FormData(e.currentTarget).get('reason');
        setState('busy');
        try {
          const r = await fetch('/api/report', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ subjectType: 'public_sprint', subjectId: sprintId, reason }),
          });
          setState(r.ok ? 'done' : 'error');
        } catch {
          setState('error');
        }
      }}
    >
      <label className="block text-sm">
        Why report this entry?
        <select
          name="reason"
          className="mt-2 block w-full rounded-lg border bg-background p-2"
          required
          defaultValue=""
        >
          <option value="" disabled>
            Choose a reason
          </option>
          <option value="harassment">Harassment</option>
          <option value="spam">Spam</option>
          <option value="inaccurate">Inaccurate</option>
          <option value="other">Privacy or another concern</option>
        </select>
      </label>
      {state === 'error' && (
        <p role="alert" className="text-sm text-destructive">
          Could not submit. Try again later.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={state === 'busy'}>
          Submit report
        </Button>
        <Button
          size="sm"
          type="button"
          variant="quiet"
          disabled={state === 'busy'}
          onClick={() => setState('closed')}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}
