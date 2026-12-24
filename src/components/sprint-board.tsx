'use client';

import * as React from 'react';
import Link from 'next/link';
import { TaskStatus } from '@prisma/client';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { OptionCard } from '@/components/ui/option-card';
import { StallReason } from '@prisma/client';
import { STALL_LABEL, RECOVERY } from '@/lib/blockers';
import { cn } from '@/lib/utils';
import { taskLabel } from '@/lib/task-display';
import { AlertTriangle, ArrowRight, Check, LockKeyhole, Minus, X } from 'lucide-react';

export type BoardDay = {
  dayNumber: number;
  title: string;
  status: TaskStatus;
  opens: string | null;
};

export type SprintBoardProps = {
  wall: { name: string; idea: string; day: number; total: number } | null;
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

const OPEN: TaskStatus[] = [TaskStatus.UNLOCKED, TaskStatus.IN_PROGRESS, TaskStatus.DISPUTED];

export function SprintBoard({
  wall,
  days,
  quitLabel,
  undoWindowHours,
  currentDay,
  paused,
  canPause,
  maxPauseDays,
  banDays,
}: SprintBoardProps) {
  const [expanded, setExpanded] = React.useState(false);
  const start = Math.max(0, Math.min(currentDay - 3, days.length - 7));
  const visible = expanded ? days : days.slice(start, start + 7);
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
          helpWanted: !!wall && helpWanted,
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
      <section className="mt-9">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="display text-[1.75rem]">Daily plan</h2>
          {days.length > 7 && (
            <button
              type="button"
              className="min-h-11 text-sm font-medium text-primary hover:underline"
              aria-expanded={expanded}
              aria-controls="sprint-days"
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? 'Show nearby days' : `Show all ${days.length} days`}
            </button>
          )}
        </div>
        <ol
          id="sprint-days"
          className="divide-y overflow-hidden rounded-2xl border bg-card shadow-sm"
        >
          {visible.map((day) => {
            const open = OPEN.includes(day.status);
            const locked = day.status === TaskStatus.LOCKED;
            const missed = day.status === TaskStatus.MISSED;
            const Icon = open
              ? ArrowRight
              : locked
                ? LockKeyhole
                : missed
                  ? X
                  : day.status === TaskStatus.COMPLETED
                    ? Check
                    : Minus;
            return (
              <li key={day.dayNumber}>
                <Link
                  href={`/sprint/day/${day.dayNumber}`}
                  className={cn(
                    'grid items-center gap-x-3 gap-y-1 px-4 py-4 [grid-template-columns:3.5rem_minmax(0,1fr)] hover:bg-muted/60 focus-visible:ring-inset sm:grid-cols-[5rem_minmax(0,1fr)_auto] sm:gap-x-5 sm:px-6',
                    open && 'bg-primary/[.07]',
                  )}
                >
                  <span className="stat self-start pt-0.5 text-xs text-muted-foreground">
                    Day {day.dayNumber}
                  </span>
                  <span
                    className={cn(
                      'min-w-0 break-words text-sm leading-relaxed',
                      locked ? 'text-muted-foreground' : 'font-medium',
                    )}
                  >
                    {day.title}
                  </span>
                  <span
                    className={cn(
                      'col-start-2 flex items-center gap-2 text-xs sm:col-start-auto',
                      missed
                        ? 'text-destructive'
                        : locked || (paused && open)
                          ? 'text-muted-foreground'
                          : 'text-primary',
                    )}
                  >
                    <Icon className="size-3.5 shrink-0" aria-hidden />
                    {paused && open
                      ? 'Paused'
                      : locked && day.opens
                        ? `Opens ${day.opens}`
                        : taskLabel[day.status]}
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      </section>

      {/* ---- Stopping the clock ---------------------------------------------- */}
      <section
        id="sprint-controls"
        className={cn(
          'mt-6 scroll-mt-20 rounded-xl border border-border/60 bg-muted/20 p-5',
          !canPause && !paused && 'hidden',
        )}
      >
        {paused ? (
          <div className="rounded-lg border border-primary/40 bg-primary/[0.04] p-5">
            <p className="eyebrow text-primary">Paused</p>
            <p className="mt-2 text-[0.9375rem] leading-relaxed">
              Resume to schedule the remaining days from your next check-in.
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
                    const data = (await res.json().catch(() => null)) as {
                      message?: string;
                    } | null;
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
              {pausing ? 'Starting again…' : 'Resume sprint'}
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
                      const data = (await res.json().catch(() => null)) as {
                        message?: string;
                      } | null;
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
              className="font-mono text-xs text-muted-foreground underline-offset-4 hover:text-destructive hover:underline transition-colors"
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
                ? `You can restore this sprint from your dashboard for ${undoWindowHours} hours.`
                : 'This decision is final at this stage.'}
            </p>

            {canPause && !paused && (
              <p className="mt-3 text-sm">
                Need a break?{' '}
                <a href="#sprint-controls" className="link" onClick={() => setQuitting(false)}>
                  Review your pause option
                </a>
              </p>
            )}
            <label htmlFor="quit-reason" className="mt-6 block text-sm font-medium">
              {wall ? 'Public reason for stopping' : 'Reason for stopping'}
            </label>
            <Textarea
              id="quit-reason"
              maxLength={1000}
              rows={3}
              className="mt-2"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="What made you stop? (at least 10 characters)"
            />
            <p className="mt-2 text-xs text-muted-foreground">
              {wall
                ? 'Anyone can read this after review. Leave out contact details and sensitive information.'
                : 'Your reason stays off the Wall and is never shared with a partner.'}
            </p>

            {/*
              The bucket, separately from the words.
            */}
            <p className="mt-6 text-[0.875rem] font-medium text-foreground">
              Closest to what happened?{' '}
              <span className="font-normal text-muted-foreground font-mono text-xs">
                (Optional)
              </span>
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
            {blocker && (
              <p className="mt-4 rounded-lg bg-muted p-4 text-sm">
                <strong>Another option</strong> · {RECOVERY[blocker].step}{' '}
                {RECOVERY[blocker].example}
              </p>
            )}
            {wall && (
              <div className="mt-5 rounded-xl border border-primary/25 bg-primary/[.04] p-4 [overflow-wrap:anywhere]">
                <p className="eyebrow">
                  Wall preview · Day {wall.day} of {wall.total}
                </p>
                <p className="display mt-3 text-2xl">{wall.idea}</p>
                <p className="mt-2 text-sm">{reason.trim() || 'Your reason will appear here.'}</p>
                <p className="mt-3 text-sm text-muted-foreground">
                  {wall.name}
                  {blocker && ' · ' + STALL_LABEL[blocker]}
                </p>
              </div>
            )}
            <div className="mt-5 space-y-3 pt-2">
              {wall && (
                <label className="flex cursor-pointer items-start gap-2.5">
                  <Checkbox
                    checked={helpWanted}
                    onCheckedChange={(value) => setHelpWanted(value === true)}
                    className="mt-0.5"
                  />
                  <span className="text-[0.875rem] leading-relaxed text-foreground/90">
                    Allow visitors to offer help by email.
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      Your email address stays hidden. You can stop offers from Accountability.
                    </span>
                  </span>
                </label>
              )}

              <label className="flex cursor-pointer items-start gap-2.5">
                <Checkbox
                  checked={confirmed}
                  onCheckedChange={(value) => setConfirmed(value === true)}
                  className="mt-0.5"
                />
                <span className="text-[0.875rem] leading-relaxed font-medium text-foreground">
                  {wall && 'I understand my entry can appear on the public Wall. '}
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
              <Button
                variant="quiet"
                onClick={() => {
                  setQuitting(false);
                  setConfirmed(false);
                  setHelpWanted(false);
                }}
                disabled={busy}
              >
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
