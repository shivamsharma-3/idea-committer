'use client';

import * as React from 'react';
import { AlertTriangle } from 'lucide-react';
import { PLAYBOOKS } from '@/lib/acquire/playbooks';
import type { ChannelId } from '@/lib/acquire/channels';
import { cn } from '@/lib/utils';

/**
 * How the channel actually works, including the part that gets you banned.
 *
 * The ban rule is given its own treatment rather than being a bullet among
 * bullets. It is the only item on the page with a consequence that cannot be
 * undone - somebody who breaks it loses access to the exact community their
 * buyers are in, permanently, and usually silently.
 *
 * All nine are available rather than only the two they scored into. The content
 * is static and costs nothing to serve, and somebody whose primary channel is
 * not working needs to be able to read about the next one without starting
 * over.
 */

const LABELS: Array<{ id: ChannelId; label: string }> = [
  { id: 'reddit', label: 'Reddit' },
  { id: 'linkedin', label: 'LinkedIn' },
  { id: 'communities', label: 'Communities' },
  { id: 'cold_email', label: 'Cold email' },
  { id: 'x', label: 'X / Twitter' },
  { id: 'product_hunt', label: 'Product Hunt' },
  { id: 'seo', label: 'SEO' },
  { id: 'youtube', label: 'YouTube' },
  { id: 'partners', label: 'Partnerships' },
];

export function PlaybookPanel({ primary }: { primary: ChannelId | null }) {
  const [active, setActive] = React.useState<ChannelId>(primary ?? 'reddit');
  const book = PLAYBOOKS[active];

  return (
    <section>
      <p className="eyebrow">How the channel works</p>
      <h2 className="display-lower mt-3 text-[1.375rem]">Written down, not improvised.</h2>

      <div
        role="tablist"
        aria-label="Channel"
        className="mt-5 flex flex-wrap gap-x-1.5 gap-y-1.5"
      >
        {LABELS.map(({ id, label }) => (
          <button
            key={id}
            role="tab"
            type="button"
            aria-selected={active === id}
            onClick={() => setActive(id)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 font-mono text-[0.6875rem] uppercase tracking-[0.1em] transition-colors',
              active === id
                ? 'border-primary bg-primary/15 text-primary font-semibold shadow-xs'
                : 'border-border/70 text-muted-foreground hover:border-border hover:text-foreground',
            )}
          >
            <span>{label}</span>
            {id === primary && (
              <span className="rounded-full bg-primary/25 px-1.5 py-0.5 text-[0.5625rem] font-bold tracking-normal text-primary">
                Primary
              </span>
            )}
          </button>
        ))}
      </div>

      <div className="mt-5 surface p-5 sm:p-6">
        <p className="max-w-[62ch] text-[1.0625rem] leading-relaxed">{book.premise}</p>

        {/* The one item with an irreversible consequence. */}
        <div className="mt-5 rounded-lg border-l-4 border-amber-500/80 bg-amber-500/[0.07] px-5 py-4 dark:bg-amber-500/[0.05]">
          <p className="font-mono text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-amber-600 dark:text-amber-400 inline-flex items-center gap-2">
            <AlertTriangle className="size-4 shrink-0 text-amber-500" aria-hidden />
            What gets you banned
          </p>
          <p className="mt-2 max-w-[62ch] text-[0.9375rem] leading-relaxed text-foreground/90 font-medium">
            {book.banRule}
          </p>
        </div>

        <div className="mt-6">
          <p className="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-muted-foreground">
            The first three moves
          </p>
          <ol className="mt-3 space-y-2.5">
            {book.firstMoves.map((move, index) => (
              <li key={move} className="flex gap-3">
                <span className="stat shrink-0 text-[0.8125rem] tabular-nums text-muted-foreground">
                  {index + 1}
                </span>
                <span className="max-w-[60ch] text-[0.9375rem] leading-relaxed">{move}</span>
              </li>
            ))}
          </ol>
        </div>

        <dl className="mt-6 grid gap-x-10 gap-y-4 border-t pt-5 sm:grid-cols-2">
          <div>
            <dt className="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-muted-foreground">
              A good week
            </dt>
            <dd className="mt-1.5 text-[0.9375rem] leading-relaxed">{book.goodWeek}</dd>
          </div>
          <div>
            <dt className="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-muted-foreground">
              How people waste a month
            </dt>
            <dd className="mt-1.5 text-[0.9375rem] leading-relaxed text-muted-foreground">
              {book.commonFailure}
            </dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-muted-foreground">
              When this is the wrong channel
            </dt>
            <dd className="mt-1.5 max-w-[62ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
              {book.wrongWhen}
            </dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
