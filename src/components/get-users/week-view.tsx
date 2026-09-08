'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowRight, Lock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Hourglass } from '@/components/ui/loader';
import { cn } from '@/lib/utils';

/**
 * The week, and what closes each day of it.
 *
 * Locked days are shown rather than hidden. Somebody deciding whether to start
 * needs to see the shape of the commitment, and a plan that reveals itself one
 * day at a time reads as a trick; what is withheld is the ability to tick day
 * four off before day one is proved, not the knowledge that day four exists.
 */

export type WeekDay = {
  id: string;
  dayNumber: number;
  title: string;
  description: string;
  deliverable: string;
  whyThisTask: string | null;
  channel: string | null;
  proofKind: 'REPO' | 'URL' | 'VIDEO' | 'DOCUMENT' | 'HUMAN';
  checks: unknown;
  estimatedHours: number;
  status: string;
};

const PROOF_LABEL: Record<WeekDay['proofKind'], string> = {
  URL: 'A link we open',
  DOCUMENT: 'Text you paste in',
  HUMAN: 'A screenshot, read by a person',
  REPO: 'A repository we read',
  VIDEO: 'A video we open',
};

/** Chip colour per proof type — keeps the card scannable at a glance. */
const PROOF_CHIP_CLASS: Record<WeekDay['proofKind'], string> = {
  URL: 'border-emerald-500/25 bg-emerald-500/8 text-emerald-600 dark:text-emerald-400',
  DOCUMENT: 'border-blue-500/25 bg-blue-500/8 text-blue-600 dark:text-blue-400',
  HUMAN: 'border-amber-500/25 bg-amber-500/8 text-amber-600 dark:text-amber-400',
  REPO: 'border-purple-500/25 bg-purple-500/8 text-purple-600 dark:text-purple-400',
  VIDEO: 'border-rose-500/25 bg-rose-500/8 text-rose-600 dark:text-rose-400',
};

export function WeekView({ initial, firstGoal }: { initial: WeekDay[]; firstGoal: string | null }) {
  const [days, setDays] = React.useState<WeekDay[]>(initial);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function generate() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch('/api/acquire/plan', { method: 'POST' });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        setError(body?.message ?? 'That did not go through. Try again in a moment.');
        return;
      }
      setDays(body.days ?? []);
    } catch {
      setError('The network dropped. Nothing was lost, so try again.');
    } finally {
      setBusy(false);
    }
  }

  if (busy) {
    return (
      <div className="flex min-h-[24rem] flex-col items-center justify-center text-center">
        <Hourglass size={64} />
        <p className="mt-6 text-[0.9375rem] text-muted-foreground">
          Writing seven days that each leave something behind.
        </p>
      </div>
    );
  }

  if (days.length === 0) {
    return (
      <div>
        <p className="eyebrow">Your week</p>
        <h1 className="display mt-5 text-[clamp(1.75rem,5vw,2.75rem)] leading-tight">
          Seven days, seven artefacts.
        </h1>
        <p className="mt-4 max-w-[52ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
          {firstGoal
            ? `Built around the one objective: ${lowerFirst(firstGoal)}.`
            : 'Built around the objective the diagnosis named.'}{' '}
          Every day ends in something that exists: a list of links, a comment that is really there,
          notes you wrote. Day one opens now; the rest open as you prove them.
        </p>

        {error && (
          <p className="mt-6 max-w-[52ch] border-l-2 border-clay bg-clay/[0.06] px-4 py-3 text-[0.875rem] leading-relaxed">
            {error}
          </p>
        )}

        <div className="mt-8">
          <Button onClick={generate}>
            <span className="cta-fill" aria-hidden />
            <span data-label>Write the week</span>
            <ArrowRight className="size-4" data-arrow />
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <p className="eyebrow">Your week</p>
      <h1 className="display mt-5 text-[clamp(1.75rem,5vw,2.75rem)] leading-tight">
        Seven days, seven artefacts.
      </h1>
      <p className="mt-4 max-w-[54ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
        Day one is open. Each day unlocks when the one before it is proved.
      </p>

      <ol className="mt-10 space-y-3">
        {days.map((day) => {
          const locked = day.status === 'LOCKED';

          return (
            <li
              key={day.id}
              className={cn('surface p-5 sm:p-6', locked && 'opacity-60')}
            >
              {/* ---- Badge row ------------------------------------------ */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-muted-foreground">
                  Day {day.dayNumber}
                </span>
                {day.channel && (
                  <span className="font-mono text-[0.6875rem] uppercase tracking-[0.12em] text-muted-foreground">
                    · {day.channel}
                  </span>
                )}
                <span className="ml-auto font-mono text-[0.6875rem] tabular-nums text-muted-foreground">
                  {day.estimatedHours}h
                </span>
                {locked && (
                  <>
                    <span className="sr-only">Locked</span>
                    <Lock aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                  </>
                )}
              </div>

              {/* ---- Title + description --------------------------------- */}
              <h2 className="display-lower mt-2.5 text-[1.1875rem]">{day.title}</h2>
              <p className="mt-2 max-w-[62ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
                {day.description}
              </p>

              {/* ---- Deliverable callout — the definition of done -------- */}
              <div className="mt-4 border-l-2 border-primary bg-primary/[0.04] px-4 py-3">
                <p className="font-mono text-[0.6rem] uppercase tracking-[0.14em] text-primary">
                  Done when
                </p>
                <p className="mt-0.5 text-[0.9375rem] leading-relaxed text-foreground">
                  {day.deliverable}
                </p>
              </div>

              {/* ---- Proof type chip ------------------------------------- */}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span
                  className={cn(
                    'inline-flex items-center rounded-md border px-2.5 py-0.5 font-mono text-[0.6rem] uppercase tracking-[0.12em]',
                    PROOF_CHIP_CLASS[day.proofKind],
                  )}
                >
                  {PROOF_LABEL[day.proofKind]}
                </span>

                {/* ---- Why this day — collapsed by default ------------- */}
                {day.whyThisTask && (
                  <details className="ml-auto">
                    <summary className="cursor-pointer font-mono text-[0.6875rem] text-muted-foreground hover:text-foreground list-none">
                      Why this day ↓
                    </summary>
                    <p className="mt-2 max-w-[62ch] text-[0.875rem] leading-relaxed text-muted-foreground">
                      {day.whyThisTask}
                    </p>
                  </details>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      {/*
        Said once, plainly, rather than per day.

        Days that end in a DM or an inbox carry no machine check, and the honest
        thing is to say why instead of inventing an assertion that would pass
        without the work. A check that cannot fail is worse than none: it
        teaches people the gate is theatre, and the gate is the product.
      */}
      <p className="mt-8 max-w-[62ch] text-[0.875rem] leading-relaxed text-muted-foreground">
        Days that end in a public link are checked automatically. Days that end in a sent message
        are not. Nothing can verify a DM from the outside, so those go to review with a screenshot
        rather than pretending to be proved.
      </p>

      <p className="mt-6 text-[0.875rem]">
        <Link href="/get-users/dashboard" className="link">
          This week&rsquo;s read
        </Link>
        <span className="mx-3 text-muted-foreground">·</span>
        <Link href="/get-users/people" className="link">
          Your list of people
        </Link>
      </p>
    </div>
  );
}

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1).replace(/\.$/, '');
}
