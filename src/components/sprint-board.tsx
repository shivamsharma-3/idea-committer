'use client';

import * as React from 'react';
import Link from 'next/link';
import { TaskStatus } from '@prisma/client';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { OptionCard } from '@/components/ui/option-card';
import { StallReason } from '@prisma/client';
import { STALL_LABEL } from '@/lib/stall';
import { cn } from '@/lib/utils';

/**
 * The sprint board: every day at a glance, and the quit door.
 *
 * The grid is the honest picture - done, missed, skipped and still to come,
 * all visible at once. Hiding the missed days would make the product a
 * cheerleader, and the whole premise is that it is not one.
 *
 * Quitting lives here rather than on a task, because quitting is a decision
 * about the sprint. It takes a typed reason and a ticked box, which is the
 * amount of friction that separates a bad evening from a decision without
 * becoming a dark pattern.
 */

export type BoardDay = {
  dayNumber: number;
  title: string;
  status: TaskStatus;
  dueAt: string | null;
};

export type SprintBoardProps = {
  days: BoardDay[];
  quitLabel: string;
  undoWindowHours: number;
  currentDay: number;
  paused: boolean;
  /** False once the sprint's single pause has been used. */
  canPause: boolean;
  maxPauseDays: number;
  /** Passed in rather than imported, so the copy cannot drift from BAN_DAYS. */
  /** Null when this sprint's mode carries no lockout. */
  banDays: number | null;
};

const DOT: Record<TaskStatus, string> = {
  COMPLETED: 'bg-primary border-primary',
  OVERRIDDEN: 'bg-primary/40 border-primary/40',
  MISSED: 'bg-destructive/70 border-destructive/70',
  UNLOCKED: 'bg-background border-foreground',
  IN_PROGRESS: 'bg-background border-foreground',
  DISPUTED: 'bg-background border-foreground',
  LOCKED: 'bg-transparent border-border',
};

const OPEN: TaskStatus[] = [TaskStatus.UNLOCKED, TaskStatus.IN_PROGRESS, TaskStatus.DISPUTED];

export function SprintBoard({
  days,
  quitLabel,
  undoWindowHours,
  currentDay,
  paused,
  canPause,
  maxPauseDays,
  banDays,
}: SprintBoardProps) {
  const [quitting, setQuitting] = React.useState(false);
  const [pausing, setPausing] = React.useState(false);
  const [reason, setReason] = React.useState('');
  const [confirmed, setConfirmed] = React.useState(false);
  const [blocker, setBlocker] = React.useState<StallReason | null>(null);
  const [helpWanted, setHelpWanted] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  // The crisis response, not the pause state. Set when a quit reason trips
  // the self-harm protocol, which pauses the sprint and replaces this screen.
  const [crisis, setCrisis] = React.useState<string | null>(null);

  async function quit() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/l2/sprint/quit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reason: reason.trim(),
          confirm: true,
          blocker: blocker ?? undefined,
          helpWanted,
        }),
      });
      const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;

      if (data && data.paused === true) {
        setCrisis(String(data.message ?? ''));
        return;
      }
      if (!res.ok) {
        setError(String(data?.message ?? 'That did not go through.'));
        return;
      }
      window.location.reload();
    } catch {
      setError('The network dropped. Your sprint is untouched.');
    } finally {
      setBusy(false);
    }
  }

  if (crisis !== null) {
    return (
      <div className="mt-12 rounded-xl border border-primary/40 bg-primary/[0.04] p-6">
        <p className="whitespace-pre-line text-[0.9375rem] leading-relaxed">{crisis}</p>
        <p className="mt-5 text-[0.875rem] text-muted-foreground">
          Your sprint is paused rather than ended. Nothing counts against you.
        </p>
      </div>
    );
  }

  return (
    <>
      <section className="mt-12">
        <p className="text-[0.8125rem] uppercase tracking-[0.07em] text-muted-foreground">
          Every day
        </p>
        <ol className="mt-4 grid gap-1.5 [grid-template-columns:repeat(auto-fill,minmax(2.25rem,1fr))]">
          {days.map((day) => {
            const open = OPEN.includes(day.status);
            const reachable = day.status !== TaskStatus.LOCKED;
            const label = `Day ${day.dayNumber}: ${day.title}`;

            const dot = (
              <span
                title={label}
                aria-label={label}
                className={cn(
                  'flex h-9 w-full items-center justify-center rounded-md border text-[0.75rem] transition-colors',
                  DOT[day.status],
                  day.status === TaskStatus.COMPLETED && 'text-primary-foreground',
                  open && 'ring-2 ring-primary ring-offset-2 ring-offset-background',
                  !reachable && 'text-muted-foreground',
                )}
              >
                {day.dayNumber}
              </span>
            );

            return (
              <li key={day.dayNumber}>
                {reachable ? (
                  <Link href={`/sprint/day/${day.dayNumber}`} className="block">
                    {dot}
                  </Link>
                ) : (
                  dot
                )}
              </li>
            );
          })}
        </ol>

        <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1.5 text-[0.75rem] text-muted-foreground">
          <Legend className="bg-primary border-primary" label="Done" />
          <Legend className="bg-primary/40 border-primary/40" label="Skipped" />
          <Legend className="bg-destructive/70 border-destructive/70" label="Missed" />
          <Legend className="bg-background border-foreground" label={`Today (day ${currentDay})`} />
          <Legend className="bg-transparent border-border" label="To come" />
        </div>
      </section>

      {/* ---- Stopping the clock ---------------------------------------------- */}
      {/*
        Deliberately placed above the quit door and given the friendlier
        framing. Someone reaching for "quit" during a bad fortnight almost
        always wants this instead, and they will not find it if it is hidden
        behind the more dramatic option.
      */}
      <section className="mt-12 border-t pt-8">
        {paused ? (
          <div className="rounded-xl border border-primary/40 bg-primary/[0.04] p-5">
            <p className="eyebrow text-primary">Paused</p>
            <p className="mt-2.5 text-[0.9375rem] leading-relaxed">
              Nothing is running: no emails, no missed days, no clock. When you come back, every
              remaining day is re-dated from your next check-in, so none of this time counts
              against you.
            </p>
            <Button
              className="mt-5"
              disabled={pausing}
              onClick={async () => {
                setPausing(true);
                setError(null);
                try {
                  const res = await fetch('/api/l2/sprint/resume', { method: 'POST' });
                  if (!res.ok) {
                    const data = (await res.json().catch(() => null)) as { message?: string } | null;
                    setError(data?.message ?? 'That did not go through.');
                    return;
                  }
                  window.location.reload();
                } catch {
                  setError('The network dropped. Your sprint is untouched.');
                } finally {
                  setPausing(false);
                }
              }}
            >
              {pausing ? 'Starting again…' : 'Start again'}
            </Button>
          </div>
        ) : (
          canPause && (
            <button
              type="button"
              disabled={pausing}
              onClick={async () => {
                setPausing(true);
                setError(null);
                try {
                  const res = await fetch('/api/l2/sprint/pause', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ reason: '' }),
                  });
                  if (!res.ok) {
                    const data = (await res.json().catch(() => null)) as { message?: string } | null;
                    setError(data?.message ?? 'That did not go through.');
                    return;
                  }
                  window.location.reload();
                } catch {
                  setError('The network dropped. Your sprint is untouched.');
                } finally {
                  setPausing(false);
                }
              }}
              className="text-[0.875rem] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline disabled:opacity-50"
            >
              {pausing ? 'Pausing…' : `Something has happened - pause for up to ${maxPauseDays} days`}
            </button>
          )
        )}

        {error && !quitting && (
          <p role="alert" className="mt-4 text-[0.875rem] text-destructive">
            {error}
          </p>
        )}
      </section>

      {/* ---- The door out ---------------------------------------------------- */}
      <section className="mt-10 border-t pt-8">
        {!quitting ? (
          <button
            type="button"
            onClick={() => setQuitting(true)}
            className="text-[0.875rem] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            {quitLabel}
          </button>
        ) : (
          <div className="rounded-xl border p-5 sm:p-6">
            <h2 className="display text-[1.25rem]">Ending your sprint.</h2>
            <p className="mt-2.5 text-[0.9375rem] leading-relaxed text-muted-foreground">
              {banDays === null
                ? 'You are on a short exploring run, so there is no lockout - you can start something else straight away. '
                : `You cannot start another sprint for ${banDays} days. `}
              {undoWindowHours > 0
                ? `You will get an email with an undo link that works for ${undoWindowHours} hours.`
                : 'At this stage there is no undo link.'}
            </p>

            <Textarea
              rows={3}
              className="mt-5"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="What made you stop?"
            />
            <p className="mt-2 text-[0.8125rem] text-muted-foreground">
              This is not a hoop. It is the one piece of data that tells the next person why this
              idea is harder than it looks.
            </p>

            {/*
              The bucket, separately from the words.

              Free text is what makes an entry worth reading; the category is
              what makes the wall readable as a whole. Without it the page is a
              hundred individual stories and no answer to the question somebody
              browsing it actually has, which is "what stops people".

              Optional, because refusing to let somebody leave until they have
              categorised themselves is a bad last screen.
            */}
            <p className="mt-6 text-[0.875rem]">
              Closest to what happened? <span className="text-muted-foreground">Optional.</span>
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {(Object.keys(STALL_LABEL) as StallReason[]).map((key) => (
                <OptionCard
                  key={key}
                  selected={blocker === key}
                  onClick={() => setBlocker(blocker === key ? null : key)}
                  title={STALL_LABEL[key]}
                  body=""
                />
              ))}
            </div>

            {/*
              Opt-in, and it produces a relayed email rather than an
              introduction: nobody gets anybody's address, and nothing is
              published back onto the wall. Somebody who has just failed in
              public should not also acquire an inbox of strangers.
            */}
            <label className="mt-5 flex cursor-pointer items-start gap-2.5">
              <Checkbox
                checked={helpWanted}
                onCheckedChange={(value) => setHelpWanted(value === true)}
                className="mt-0.5"
              />
              <span className="text-[0.875rem] leading-relaxed">
                Let people who have been past this point send me one message.
                <span className="mt-0.5 block text-[0.8125rem] text-muted-foreground">
                  Relayed by email. They never see your address, you never see theirs, and nothing
                  is posted back to the wall.
                </span>
              </span>
            </label>

            <label className="mt-5 flex cursor-pointer items-start gap-2.5">
              <Checkbox
                checked={confirmed}
                onCheckedChange={(value) => setConfirmed(value === true)}
                className="mt-0.5"
              />
              <span className="text-[0.875rem] leading-relaxed">
                {banDays === null
                  ? 'I understand this ends the sprint.'
                  : `I understand this ends the sprint and blocks a new one for ${banDays} days.`}
              </span>
            </label>

            {error && (
              <p role="alert" className="mt-4 text-[0.875rem] text-destructive">
                {error}
              </p>
            )}

            <div className="mt-6 flex flex-wrap gap-3">
              <Button
                variant="outline"
                disabled={busy || !confirmed || reason.trim().length < 10}
                onClick={quit}
              >
                {busy ? 'Ending…' : 'End my sprint'}
              </Button>
              <Button variant="quiet" onClick={() => setQuitting(false)} disabled={busy}>
                Keep going
              </Button>
            </div>
          </div>
        )}
      </section>
    </>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={cn('h-2.5 w-2.5 rounded-sm border', className)} />
      {label}
    </span>
  );
}
