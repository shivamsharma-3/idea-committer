'use client';

import * as React from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { RANGES, RANGE_LABEL, type Range } from '@/lib/range';
import { cn } from '@/lib/utils';

/**
 * The window every flow figure is read through.
 *
 * Kept in the URL rather than in component state so a particular view is a
 * link - "here is the last 24 hours" is a thing you can paste to yourself
 * tomorrow, and a refresh does not silently reset to the default.
 *
 * The whole page is a server component, so changing this re-queries rather
 * than filtering in the browser. That matters: filtering client-side would
 * mean shipping every row to the page and then hiding most of them.
 */
export function RangePicker({ current }: { current: Range }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = React.useTransition();

  function select(range: Range) {
    const next = new URLSearchParams(params.toString());
    // The default is not worth carrying in the URL.
    if (range === '7d') next.delete('range');
    else next.set('range', range);
    const query = next.toString();
    startTransition(() => router.push(query ? `${pathname}?${query}` : pathname));
  }

  return (
    <div
      role="group"
      aria-label="Time range"
      className={cn(
        'inline-flex items-center rounded-lg border border-border bg-card p-0.5',
        pending && 'opacity-60',
      )}
    >
      {RANGES.map((range) => {
        const active = range === current;
        return (
          <button
            key={range}
            type="button"
            onClick={() => select(range)}
            aria-pressed={active}
            title={RANGE_LABEL[range]}
            className={cn(
              'rounded-md px-2.5 py-1 font-mono text-[0.6875rem] uppercase tracking-[0.12em] transition-colors',
              active
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {range}
          </button>
        );
      })}
    </div>
  );
}
