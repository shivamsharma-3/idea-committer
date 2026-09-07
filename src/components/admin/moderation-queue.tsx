'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

export type QueueItem = {
  id: string;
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
  const [notes, setNotes] = React.useState<Record<string, string>>({});

  async function act(item: QueueItem, action: 'approve' | 'remove' | 'ban' | 'resolve') {
    setBusy(item.id);
    await fetch('/api/admin/flagged', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: item.kind,
        id: item.id,
        action,
        note: notes[item.id] ?? '',
      }),
    });
    setBusy(null);
    router.refresh();
  }

  if (items.length === 0) {
    return (
      <p className="mt-4 text-[0.9375rem] text-muted-foreground">
        Nothing waiting. Flagged content appears here within seconds of being written, and the
        commitment in PART 8 is a decision within 24 hours.
      </p>
    );
  }

  return (
    <ul className="mt-4 space-y-4">
      {items.map((item) => (
        <li key={item.id} className="rounded-lg border border-border bg-card p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={item.kind === 'incident' ? 'accent' : 'outline'}>{item.kind}</Badge>
            {(item.categories || []).map((category) => (
              <Badge key={category} tone="neutral">
                {category}
              </Badge>
            ))}
            <span className="ml-auto text-[0.75rem] tabular-nums text-muted-foreground">
              {item.createdAt ? new Date(item.createdAt).toLocaleString() : ''}
            </span>
          </div>

          <p className="mt-3 text-[0.875rem] font-medium">{item.title}</p>
          <p className="mt-1.5 whitespace-pre-wrap text-[0.875rem] leading-relaxed text-muted-foreground">
            {item.body}
          </p>

          {item.kind === 'flag' && (
            <input
              type="text"
              value={notes[item.id] ?? ''}
              onChange={(event) =>
                setNotes((prev) => ({ ...prev, [item.id]: event.target.value }))
              }
              placeholder="Reason sent to the author if removed"
              className="mt-3 h-9 w-full rounded-md border border-input bg-background px-3 text-[0.8125rem]"
            />
          )}

          <div className="mt-3 flex flex-wrap gap-2">
            {item.kind === 'flag' ? (
              <>
                <Button size="sm" variant="outline" disabled={busy === item.id} onClick={() => act(item, 'approve')}>
                  Approve
                </Button>
                <Button size="sm" variant="outline" disabled={busy === item.id} onClick={() => act(item, 'remove')}>
                  Remove
                </Button>
                <Button size="sm" variant="quiet" disabled={busy === item.id} onClick={() => act(item, 'ban')}>
                  Remove and ban
                </Button>
              </>
            ) : (
              <Button size="sm" variant="outline" disabled={busy === item.id} onClick={() => act(item, 'resolve')}>
                Mark handled
              </Button>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
