'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { StallReason } from '@prisma/client';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { OptionCard } from '@/components/ui/option-card';
import { STALL_LABEL } from '@/lib/blockers';

/**
 * "You got stuck. Why?"
 *
 * This replaces the version of this screen that said "Sprint failed." Nothing
 * here is an appeal and nothing needs approving: whatever they pick, the plan
 * changes and the sprint survives. The reason is a diagnosis, not a defence,
 * and it is never graded — grading somebody's explanation for stopping is how
 * a commitment device turns into something people lie to.
 */

const BLURB: Record<StallReason, string> = {
  TOO_DIFFICULT: 'The work needed something you have not got yet.',
  NOT_ENOUGH_TIME: 'The days asked for more than you actually had.',
  WRONG_TASK: 'What it told you to do was not the right next thing.',
  IDEA_CHANGED: 'You are building something different now.',
  EXTERNAL_BLOCKER: 'Something outside this got in the way.',
  LOST_MOTIVATION: 'It stopped feeling worth doing.',
};

const ORDER: StallReason[] = [
  StallReason.NOT_ENOUGH_TIME,
  StallReason.TOO_DIFFICULT,
  StallReason.WRONG_TASK,
  StallReason.EXTERNAL_BLOCKER,
  StallReason.LOST_MOTIVATION,
  StallReason.IDEA_CHANGED,
];

type Diagnosis = {
  observedLoad: number | null;
  committedLoad: number | null;
  overweightDays: number;
  daysLeft: number;
};

type Plan = {
  kind: 'rescope' | 'lighten' | 'pause' | 'shorten' | 'restart' | 'none';
  note: string;
  removed?: number[];
  newTotal?: number;
  days?: number;
};

export function StallPanel({ missedDays }: { missedDays: number }) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [reason, setReason] = React.useState<StallReason | null>(null);
  const [note, setNote] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<{ plan: Plan; diagnosis: Diagnosis } | null>(null);

  async function submit() {
    if (!reason || busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch('/api/l2/sprint/stall', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason, note: note.trim() || undefined }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        setError(body?.message ?? 'That did not go through. Try again in a moment.');
        return;
      }
      setResult(body);
    } catch {
      setError('The network dropped. Nothing changed.');
    } finally {
      setBusy(false);
    }
  }

  // ---- After ------------------------------------------------------------
  if (result) {
    const { plan, diagnosis } = result;
    return (
      <div className="mt-8 rounded-lg border-l-2 border-primary bg-primary/[0.05] p-5">
        <p className="text-[0.8125rem] uppercase tracking-[0.07em] text-primary">
          The plan changed
        </p>

        {/*
          The sentence that does the work. It names a number the person can
          check against their own experience, which is the difference between
          a diagnosis and a consolation.
        */}
        <p className="mt-2.5 text-[1.0625rem] leading-relaxed">
          You did not fail the idea. The plan failed.
        </p>

        {diagnosis.committedLoad !== null && diagnosis.observedLoad !== null && (
          <p className="mt-2.5 text-[0.9375rem] leading-relaxed text-muted-foreground">
            The days you finished averaged about {diagnosis.observedLoad} minutes, against the{' '}
            {diagnosis.committedLoad} you committed to.
            {diagnosis.overweightDays > 0 &&
              ` ${diagnosis.overweightDays} of the days still ahead were heavier again.`}
          </p>
        )}

        <p className="mt-3 text-[0.9375rem] leading-relaxed">{plan.note}</p>

        {plan.kind === 'rescope' || plan.kind === 'shorten' ? (
          <p className="mt-3 text-[0.9375rem] leading-relaxed">
            {plan.removed && plan.removed.length > 0
              ? `${plan.removed.length} ${plan.removed.length === 1 ? 'day was' : 'days were'} cut and everything left was re-dated from today. The sprint is now ${plan.newTotal} days.`
              : `Everything left was re-dated from today. The sprint is now ${plan.newTotal} days.`}
          </p>
        ) : null}

        {plan.kind === 'pause' && (
          <p className="mt-3 text-[0.9375rem] leading-relaxed">
            The clock is stopped for up to {plan.days} days. Nothing counts against you until you
            start again.
          </p>
        )}

        <Button className="mt-5" onClick={() => router.refresh()}>
          <span className="cta-fill" aria-hidden />
          <span data-label>See the new plan</span>
        </Button>
      </div>
    );
  }

  // ---- Before -----------------------------------------------------------
  return (
    <div className="mt-8 rounded-lg border-l-2 border-ochre bg-ochre/[0.06] p-5">
      <p className="text-[0.8125rem] uppercase tracking-[0.07em] text-ochre">
        {missedDays} {missedDays === 1 ? 'day' : 'days'} without proof
      </p>

      <p className="mt-2.5 max-w-[54ch] text-[1.0625rem] leading-relaxed">
        You got stuck. What happened?
      </p>
      <p className="mt-2 max-w-[54ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
        Whatever you pick, the sprint keeps going and the remaining days are rebuilt around the
        answer. Nothing here counts against you, and submitting proof for the open day also closes
        this.
      </p>

      {!open ? (
        <Button variant="outline" className="mt-4" onClick={() => setOpen(true)}>
          Tell it what happened
        </Button>
      ) : (
        <>
          <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
            {ORDER.map((key) => (
              <OptionCard
                key={key}
                selected={reason === key}
                onClick={() => setReason(key)}
                title={STALL_LABEL[key]}
                body={BLURB[key]}
              />
            ))}
          </div>

          <Textarea
            rows={2}
            className="mt-4"
            aria-label="Additional context (optional)"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Anything else worth knowing (optional)"
          />

          {error && <p className="mt-3 text-[0.875rem] leading-relaxed text-clay">{error}</p>}

          <Button className="mt-4" disabled={!reason || busy} onClick={submit}>
            <span className="cta-fill" aria-hidden />
            <span data-label>{busy ? 'Rebuilding the plan…' : 'Rebuild the plan'}</span>
          </Button>
        </>
      )}
    </div>
  );
}
