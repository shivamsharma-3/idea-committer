'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export type QueueItem = {
  id: string;
  wall?: boolean;
  proof?: boolean;
  kind: 'flag' | 'incident' | 'report';
  createdAt: string;
  title: string;
  body: string;
  categories: string[];
};

/**
 * PART 8's second line. Flagged content is held, never shown, until one of
 * these buttons is pressed. Safety incidents sit at the top because a person
 * is meant to have already been paged about them.
 */
export function ModerationQueue({ items }: { items: QueueItem[] }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<string | null>(null);
  const [error, setError] = React.useState('');
  const [done, setDone] = React.useState<string[]>([]);
  const remaining = items.filter((item) => !done.includes(item.id));
  const [notes, setNotes] = React.useState<Record<string, string>>({});

  async function act(item: QueueItem, action: 'approve' | 'remove' | 'ban' | 'resolve') {
    if (busy) return;
    if (action !== 'resolve' || item.kind === 'incident') {
      const question =
        action === 'ban'
          ? 'Remove this proof and restrict the author’s account?'
          : action === 'approve'
            ? 'Approve this item for display?'
            : action === 'remove'
              ? 'Remove this item?'
              : 'Confirm that a person has followed up on this incident?';
      if (!window.confirm(question)) return;
    }
    setError('');
    setBusy(item.id);
    try {
      const response = await fetch('/api/admin/flagged', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: item.kind,
          id: item.id,
          action,
          note: notes[item.id] ?? '',
        }),
      });
      if (!response.ok) {
        setError((await response.json()).message || 'Could not save the decision.');
        return;
      }
      setDone((prev) => [...prev, item.id]);
      router.refresh();
    } catch {
      setError('Could not confirm the decision. Refresh the queue.');
    } finally {
      setBusy(null);
    }
  }

  if (remaining.length === 0) {
    return (
      <p className="mt-4 text-[0.9375rem] text-muted-foreground">No pending items in this batch.</p>
    );
  }

  return (
    <ul className="mt-4 space-y-4">
      {error && (
        <li role="alert" className="text-sm text-destructive">
          {error}
        </li>
      )}
      {remaining.map((item) => (
        <li key={item.id} className="rounded-lg border border-border bg-card p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={item.kind === 'incident' ? 'accent' : 'outline'}>{item.kind}</Badge>
            {(item.categories || []).map((category) => (
              <Badge key={category} tone="neutral">
                {category}
              </Badge>
            ))}
            <span className="ml-auto text-[0.75rem] tabular-nums text-muted-foreground">
              {item.createdAt ? item.createdAt.replace('T', ' ').slice(0, 16) + ' UTC' : ''}
            </span>
          </div>

          <p className="mt-3 break-words text-[0.875rem] font-medium">{item.title}</p>
          <p className="mt-1.5 whitespace-pre-wrap break-words text-[0.875rem] leading-relaxed text-muted-foreground">
            {item.body}
          </p>

          {item.kind === 'flag' && (
            <input
              type="text"
              value={notes[item.id] ?? ''}
              onChange={(event) => setNotes((prev) => ({ ...prev, [item.id]: event.target.value }))}
              aria-label="Review note"
              maxLength={1000}
              placeholder={
                item.proof ? 'Reason sent to the author if removed' : 'Internal review note'
              }
              className="mt-3 h-9 w-full rounded-md border border-input bg-background px-3 text-[0.8125rem]"
            />
          )}

          <div className="mt-3 flex flex-wrap gap-2">
            {item.kind === 'flag' ? (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!!busy}
                  onClick={() => act(item, 'approve')}
                >
                  Approve
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!!busy}
                  onClick={() => act(item, 'remove')}
                >
                  Remove
                </Button>
                {item.proof && (
                  <Button
                    size="sm"
                    variant="quiet"
                    disabled={!!busy}
                    onClick={() => act(item, 'ban')}
                  >
                    Remove and restrict
                  </Button>
                )}
              </>
            ) : (
              <>
                {item.wall && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={!!busy}
                    onClick={() => act(item, 'remove')}
                  >
                    Remove Wall entry
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!!busy}
                  onClick={() => act(item, 'resolve')}
                >
                  Mark handled
                </Button>
              </>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
