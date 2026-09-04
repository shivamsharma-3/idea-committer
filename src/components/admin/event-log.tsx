import * as React from 'react';
import type { EventRow } from '@/lib/admin';

/**
 * Everything the product recorded, which until now nothing displayed.
 *
 * Forty-four event types have been written since this shipped - every proof
 * submitted, every day deferred, every plan that failed to generate, every
 * partner invite - each with a timestamp, the user, the sprint and a props
 * blob. All of it was reachable only by querying the database by hand.
 *
 * Two views, because they answer different questions. The tally says what
 * KINDS of thing are happening and in what proportion; the stream says what
 * just happened, in order, which is the one you want when something looks
 * wrong and you need to know what preceded it.
 *
 * Props are rendered because they are where the useful detail lives - which
 * verdict a proof got, which stall reason was picked, how many checks ran.
 * They are written by our own code rather than by users, with one exception
 * noted below.
 */

function ago(date: Date): string {
  const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)}h`;
  return `${Math.floor(seconds / 86_400)}d`;
}

/**
 * Props as a compact one-liner.
 *
 * Truncated hard. A props blob is written by our own code, but `stall_note`
 * and quit reasons can carry a sentence somebody typed, and the event log is
 * not the place to read those - that is what moderation is for. Long values
 * are cut rather than wrapped so one chatty event cannot own the panel.
 */
function summarise(props: unknown): string {
  if (!props || typeof props !== 'object' || Array.isArray(props)) return '';
  const entries = Object.entries(props as Record<string, unknown>)
    .filter(([, value]) => value !== null && value !== undefined && value !== '')
    .slice(0, 4);
  if (entries.length === 0) return '';
  return entries
    .map(([key, value]) => {
      const text = typeof value === 'object' ? JSON.stringify(value) : String(value);
      return `${key}=${text.length > 24 ? `${text.slice(0, 24)}…` : text}`;
    })
    .join(' · ');
}

export function EventLog({
  total,
  byName,
  stream,
}: {
  total: number;
  byName: { name: string; count: number }[];
  stream: EventRow[];
}) {
  if (total === 0) {
    return (
      <p className="mt-4 text-[0.9375rem] text-muted-foreground">
        Nothing recorded in this window. Widen the range, or wait for somebody to do something.
      </p>
    );
  }

  const peak = Math.max(...byName.map((row) => row.count), 1);

  return (
    <div className="mt-4 grid gap-8 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
      {/* ---- What kinds of thing ---------------------------------------- */}
      <div>
        <p className="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-muted-foreground">
          {total.toLocaleString()} events · {byName.length} kinds
        </p>
        <ul className="mt-3 space-y-1">
          {byName.map((row) => (
            <li key={row.name} className="relative">
              {/*
                The bar is the row's own background rather than a separate
                element, so the label sits on it instead of beside it. At this
                width a bar chart with its own axis would leave no room for the
                names, and the names are the point.
              */}
              <span
                aria-hidden
                className="absolute inset-y-0 left-0 rounded-sm bg-primary/12"
                style={{ width: `${Math.max(2, (row.count / peak) * 100)}%` }}
              />
              <span className="relative flex items-baseline justify-between gap-3 px-2 py-1">
                <span className="truncate font-mono text-[0.75rem]">{row.name}</span>
                <span className="stat shrink-0 text-[0.75rem] tabular-nums text-muted-foreground">
                  {row.count.toLocaleString()}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </div>

      {/* ---- What just happened ----------------------------------------- */}
      <div>
        <p className="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-muted-foreground">
          Most recent {stream.length}
        </p>
        <ol className="mt-3 divide-y divide-border/60">
          {stream.map((event) => {
            const detail = summarise(event.props);
            return (
              <li key={event.id} className="flex items-baseline gap-3 py-1.5">
                <span className="stat w-8 shrink-0 text-right text-[0.6875rem] tabular-nums text-muted-foreground">
                  {ago(event.createdAt)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="font-mono text-[0.75rem]">{event.name}</span>
                  {detail && (
                    <span className="ml-2 font-mono text-[0.6875rem] text-muted-foreground">
                      {detail}
                    </span>
                  )}
                </span>
                {/* A short handle rather than the full uuid. Enough to tell two
                    concurrent sprints apart; not enough to be a user list. */}
                {event.sprintId && (
                  <span className="shrink-0 font-mono text-[0.625rem] text-muted-foreground/70">
                    {event.sprintId.slice(0, 6)}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
