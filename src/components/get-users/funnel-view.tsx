'use client';

import * as React from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { diagnoseFunnel, type Funnel } from '@/lib/acquire/funnel';
import { cn } from '@/lib/utils';

/**
 * Seven numbers, and the sentence they add up to.
 *
 * Computed in the browser, deliberately. There is no model and no server call
 * here - it is arithmetic over seven integers - so the conclusion updates as
 * the person types, and they can see the diagnosis change when they correct a
 * number they guessed. A tool that makes you submit a form to be told something
 * it could have said instantly is hiding how little is happening.
 */

const FIELDS: Array<{ key: keyof Funnel; label: string; hint: string }> = [
  { key: 'found', label: 'Found', hint: 'Prospects or practices identified as a fit' },
  { key: 'contacted', label: 'Contacted', hint: 'You actually sent a personalized message' },
  { key: 'replied', label: 'Replied', hint: 'They answered at all' },
  { key: 'conversations', label: 'Conversation', hint: 'Back-and-forth dialogue about their problem' },
  { key: 'trials', label: 'Demo booked', hint: 'Discovery call or product walkthrough scheduled' },
  { key: 'active', label: 'Tried it', hint: 'Piloted the tool or completed live onboarding' },
  { key: 'paying', label: 'Paying', hint: 'Became a paying customer' },
];

export function FunnelView({ initial }: { initial?: Partial<Funnel> }) {
  const [funnel, setFunnel] = React.useState<Funnel>({
    found: initial?.found ?? 0,
    contacted: initial?.contacted ?? 0,
    replied: initial?.replied ?? 0,
    conversations: initial?.conversations ?? 0,
    trials: initial?.trials ?? 0,
    active: initial?.active ?? 0,
    paying: initial?.paying ?? 0,
  });

  const result = React.useMemo(() => diagnoseFunnel(funnel), [funnel]);
  const widest = Math.max(...result.stages.map((s) => s.value), 1);

  return (
    <div>
      <p className="eyebrow">Where people are dropping out</p>
      <h1 className="display mt-5 text-[clamp(1.75rem,5vw,2.75rem)] leading-tight">
        Seven numbers.
      </h1>
      <p className="mt-4 max-w-[52ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
        Rough is fine. The ratios matter and the exact counts do not, and it updates as you type.
      </p>

      <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {FIELDS.map((field) => (
          <div key={field.key}>
            <label
              htmlFor={field.key}
              className="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-muted-foreground"
            >
              {field.label}
            </label>
            <Input
              id={field.key}
              type="number"
              min={0}
              value={String(funnel[field.key])}
              onChange={(event) =>
                setFunnel((prev) => ({
                  ...prev,
                  [field.key]: Math.max(0, Number(event.target.value) || 0),
                }))
              }
              className="mt-1.5 stat tabular-nums"
            />
            <p className="mt-1 text-[0.75rem] leading-snug text-muted-foreground">{field.hint}</p>
          </div>
        ))}
      </div>

      {/* ---- The shape ----------------------------------------------------- */}
      <ol className="mt-10 space-y-1.5">
        {result.stages.map((stage) => {
          const isBottleneck = result.bottleneck === stage.key;
          return (
            <li key={stage.key} className="relative">
              <span
                aria-hidden
                className={cn(
                  'absolute inset-y-0 left-0 rounded-sm',
                  isBottleneck ? 'bg-clay/20' : 'bg-primary/12',
                )}
                style={{ width: `${Math.max(1.5, (stage.value / widest) * 100)}%` }}
              />
              <span className="relative flex items-baseline justify-between gap-4 px-3 py-2">
                <span className={cn('text-[0.9375rem]', isBottleneck && 'text-clay')}>
                  {stage.label}
                </span>
                <span className="flex shrink-0 items-baseline gap-4">
                  {stage.rate !== null && (
                    <span className="stat text-[0.75rem] tabular-nums text-muted-foreground">
                      {Math.round(stage.rate * 100)}%
                    </span>
                  )}
                  <span className="stat w-10 text-right text-[0.9375rem] tabular-nums">
                    {stage.value.toLocaleString("en-US")}
                  </span>
                </span>
              </span>
            </li>
          );
        })}
      </ol>

      {/* ---- The conclusion ------------------------------------------------ */}
      <section
        className={cn(
          'mt-8 border-l-2 px-5 py-4',
          result.productProblem ? 'border-clay bg-clay/[0.06]' : 'border-primary bg-primary/[0.05]',
        )}
      >
        <p className="text-[1.0625rem] leading-relaxed">{result.headline}</p>
        <p className="mt-2.5 max-w-[62ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
          {result.detail}
        </p>
        <p className="mt-4 max-w-[62ch] text-[0.9375rem] leading-relaxed">
          <span className="font-medium">Do this next: </span>
          {result.action}
        </p>
      </section>

      <p className="mt-6 text-[0.875rem]">
        <Link href="/get-users/people" className="link">
          Track these people by name instead
        </Link>
        <span className="mx-3 text-muted-foreground">·</span>
        <Link href="/get-users/dashboard" className="link">
          This week&rsquo;s read
        </Link>
      </p>

      {result.productProblem && (
        <p className="mt-4 max-w-[62ch] text-[0.8125rem] leading-relaxed text-muted-foreground">
          This is the one conclusion a marketing tool will not give you, because the answer is to
          stop marketing. More outreach on top of a leak makes the leak bigger, not the total.
        </p>
      )}
    </div>
  );
}
