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
import { AlertTriangle } from 'lucide-react';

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
      <section className="mt-10 rounded-2xl border border-border/80 bg-card p-6 sm:p-7 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <h3 className="text-base sm:text-lg font-semibold text-foreground tracking-tight">
              Sprint Roadmap
            </h3>
            <p className="text-[0.8125rem] text-muted-foreground mt-0.5">
              Every day ends in a deliverable. Days unlock one by one as proof is verified.
            </p>
          </div>
          <span className="font-mono text-xs px-3 py-1 rounded-full bg-muted font-medium text-foreground">
            Day {currentDay} of {days.length}
          </span>
        </div>

        <ol className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(2.75rem,1fr))]">
          {days.map((day) => {
            const open = OPEN.includes(day.status);
            const reachable = day.status !== TaskStatus.LOCKED;
            const completed = day.status === TaskStatus.COMPLETED;
            const missed = day.status === TaskStatus.MISSED;
            const skipped = day.status === TaskStatus.OVERRIDDEN;
            const label = `Day ${day.dayNumber}: ${day.title}`;

            const node = (
              <span
                title={label}
                aria-label={label}
                className={cn(
                  'relative flex h-11 sm:h-12 w-full flex-col items-center justify-center rounded-xl border text-xs font-mono transition-all duration-200 select-none',
                  completed && 'bg-primary border-primary text-primary-foreground font-semibold shadow-sm',
                  skipped && 'bg-primary/15 border-primary/30 text-primary font-medium',
                  missed && 'bg-destructive/15 border-destructive/40 text-destructive font-medium',
                  open && 'ring-2 ring-primary ring-offset-2 ring-offset-background bg-primary/10 border-primary text-foreground font-bold shadow-glow',
                  !reachable && 'bg-muted/30 border-border/50 text-muted-foreground/50',
                  reachable && !completed && !open && !missed && !skipped && 'bg-card border-border hover:border-foreground/40 text-foreground',
                )}
              >
                <span>{day.dayNumber}</span>
                {open && (
                  <span className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-primary animate-pulse" />
                )}
              </span>
            );

            return (
              <li key={day.dayNumber}>
                {reachable ? (
                  <Link href={`/sprint/day/${day.dayNumber}`} className="block group">
                    {node}
                  </Link>
                ) : (
                  node
                )}
              </li>
            );
          })}
        </ol>

        <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-border/50 pt-4 text-xs font-mono text-muted-foreground">
          <Legend className="bg-primary border-primary text-primary-foreground" label="Completed" />
          <Legend className="ring-2 ring-primary bg-primary/10 border-primary text-primary" label={`Today (Day ${currentDay})`} />
          <Legend className="bg-primary/20 border-primary/40" label="Skipped" />
          <Legend className="bg-destructive/20 border-destructive/40" label="Missed" />
          <Legend className="bg-muted/40 border-border/60" label="Locked" />
        </div>
      </section>

      {/* ---- Stopping the clock ---------------------------------------------- */}
      <section className="mt-8 rounded-xl border border-border/60 bg-muted/20 p-5">
        {paused ? (
          <div className="rounded-lg border border-primary/40 bg-primary/[0.04] p-5">
            <p className="eyebrow text-primary">Paused</p>
            <p className="mt-2 text-[0.9375rem] leading-relaxed">
              Nothing is running: no emails, no missed days, no clock. When you come back, every
              remaining day is re-dated from your next check-in, so none of this time counts
              against you.
            </p>
            <Button
              className="mt-4"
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
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-muted-foreground">
                Need to step away? You can pause for up to {maxPauseDays} days without penalty.
              </p>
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
                className="font-mono text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline disabled:opacity-50"
              >
                {pausing ? 'Pausing…' : `Pause sprint (up to ${maxPauseDays} days)`}
              </button>
            </div>
          )
        )}

        {error && !quitting && (
          <p role="alert" className="mt-3 text-xs text-destructive">
            {error}
          </p>
        )}
      </section>

      {/* ---- The door out ---------------------------------------------------- */}
      <section className="mt-6 pt-2">
        {!quitting ? (
          <div className="text-right">
            <button
              type="button"
              onClick={() => setQuitting(true)}
              className="font-mono text-xs text-muted-foreground/80 underline-offset-4 hover:text-destructive hover:underline transition-colors"
            >
              {quitLabel}
            </button>
          </div>
        ) : (
          <div className="rounded-2xl border border-destructive/25 bg-card p-6 sm:p-7 text-left shadow-sm">
            <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-wider font-semibold text-destructive">
              <AlertTriangle className="size-4" />
              Ending your sprint
            </div>
            <h2 className="mt-2 text-xl sm:text-2xl font-serif font-normal text-foreground">
              Are you sure you want to stop?
            </h2>
            <p className="mt-2 text-[0.9375rem] leading-relaxed text-muted-foreground">
              {banDays === null
                ? 'You are on a short exploring run, so there is no lockout — you can start something else straight away.'
                : `You cannot start another sprint for ${banDays} days.`}{' '}
              {undoWindowHours > 0
                ? `You will get an email with an undo link that works for ${undoWindowHours} hours.`
                : 'At this stage there is no undo link.'}
            </p>

            <Textarea
              rows={3}
              className="mt-5"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="What made you stop? (at least 10 characters)"
            />
            <p className="mt-2 text-xs text-muted-foreground">
              This is not a hoop. It is the one piece of data that tells the next person why this
              idea is harder than it looks.
            </p>

            {/*
              The bucket, separately from the words.
            */}
            <p className="mt-6 text-[0.875rem] font-medium text-foreground">
              Closest to what happened? <span className="font-normal text-muted-foreground font-mono text-xs">(Optional)</span>
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {(Object.keys(STALL_LABEL) as StallReason[]).map((key) => (
                <OptionCard
                  key={key}
                  selected={blocker === key}
                  onClick={() => setBlocker(blocker === key ? null : key)}
                  title={STALL_LABEL[key]}
                />
              ))}
            </div>

            {/*
              Opt-in, and it produces a relayed email rather than an introduction
            */}
            <div className="mt-5 space-y-3 pt-2">
              <label className="flex cursor-pointer items-start gap-2.5">
                <Checkbox
                  checked={helpWanted}
                  onCheckedChange={(value) => setHelpWanted(value === true)}
                  className="mt-0.5"
                />
                <span className="text-[0.875rem] leading-relaxed text-foreground/90">
                  Let people who have been past this point send me one message.
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    Relayed by email. They never see your address, you never see theirs, and nothing
                    is posted back to the wall.
                  </span>
                </span>
              </label>

              <label className="flex cursor-pointer items-start gap-2.5">
                <Checkbox
                  checked={confirmed}
                  onCheckedChange={(value) => setConfirmed(value === true)}
                  className="mt-0.5"
                />
                <span className="text-[0.875rem] leading-relaxed font-medium text-foreground">
                  {banDays === null
                    ? 'I understand this ends the sprint.'
                    : `I understand this ends the sprint and blocks a new one for ${banDays} days.`}
                </span>
              </label>
            </div>

            {error && (
              <p role="alert" className="mt-4 text-xs text-destructive font-mono">
                {error}
              </p>
            )}

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Button
                variant="outline"
                className={cn(
                  'transition-colors',
                  confirmed && reason.trim().length >= 10
                    ? 'border-destructive/50 text-destructive hover:bg-destructive hover:text-destructive-foreground'
                    : '',
                )}
                disabled={busy || !confirmed || reason.trim().length < 10}
                onClick={quit}
              >
                {busy ? 'Ending…' : 'End my sprint'}
              </Button>
              <Button variant="quiet" onClick={() => setQuitting(false)} disabled={busy}>
                Keep going with sprint
              </Button>
            </div>
            {(!confirmed || reason.trim().length < 10) && (
              <p className="mt-2 text-xs font-mono text-muted-foreground">
                {!confirmed
                  ? 'Confirm the acknowledgement checkbox above to proceed.'
                  : `Please enter at least 10 characters in your explanation (${reason.trim().length}/10).`}
              </p>
            )}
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
