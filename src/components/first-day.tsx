import type { Ref } from 'react';
import { ArrowRight, ChevronDown, Paperclip, Pencil } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { BAN_DAYS, phaseCounts, SERIOUSNESS } from '@/lib/phases';
import {
  COMMITMENT_DIMENSIONS,
  COMMITMENT_LABELS,
  type CommitmentResult,
} from '@/lib/score-display';

type Props = {
  headingRef: Ref<HTMLHeadingElement>;
  idea: string;
  days: number;
  minutes: number;
  seriousness: keyof typeof SERIOUSNESS;
  commitment: CommitmentResult;
  signedIn: boolean;
  onEdit: () => void;
  onContinue: () => void;
};

const proofIdeas = {
  demand: 'A comparison note with pricing links and the customers each offer serves.',
  feasibility: 'A demo link or a short recording of your walkthrough.',
  time: 'A checklist of must-haves and the features you’ll leave for later.',
  evidence: 'A document with anonymized quotes, sources and what you learned.',
  motivation: 'A short note describing the outcome that would make this worthwhile.',
};

export function FirstDay({
  headingRef,
  idea,
  days,
  minutes,
  seriousness,
  commitment,
  signedIn,
  onEdit,
  onContinue,
}: Props) {
  const outreach = phaseCounts(days).FINISH_LINE;
  return (
    <>
      <div className="flex items-center justify-between">
        <p className="eyebrow">Your sprint preview</p>
        <Button variant="quiet" className="h-11 px-1" onClick={onEdit}>
          <Pencil />
          Edit answers
        </Button>
      </div>
      <h1
        ref={headingRef}
        tabIndex={-1}
        className="display mt-4 text-4xl leading-tight focus-visible:ring-0 focus-visible:ring-offset-0 sm:text-5xl"
      >
        {days} days, {minutes} minutes a day
      </h1>
      <p className="mt-3 break-words leading-relaxed text-muted-foreground">{idea}</p>

      <section className="mt-7 rounded-2xl border bg-card p-5 shadow-md sm:p-7">
        <h2 className="eyebrow">Day 1 · Suggested task</h2>
        <p className="display mt-4 break-words text-2xl leading-snug sm:text-[1.75rem]">
          {commitment.firstMove}
        </p>
        <div className="mt-5 flex items-start gap-2.5 border-t border-dashed pt-4 text-sm leading-relaxed text-muted-foreground">
          <Paperclip aria-hidden className="mt-1 size-4 shrink-0 text-primary" />
          <p>
            <strong className="font-medium text-foreground">Example proof</strong> ·{' '}
            {proofIdeas[commitment.weakest]}
          </p>
        </div>
      </section>
      <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
        Set your check-in time and privacy next.{' '}
        {SERIOUSNESS[seriousness].bindsToBan
          ? `Quitting after launch starts a ${BAN_DAYS}-day cooldown.`
          : 'You can quit at any time.'}
      </p>
      <Button size="lg" className="mt-4 w-full sm:w-auto" onClick={onContinue}>
        <span data-label>{signedIn ? 'Set up my sprint' : 'Continue with email'}</span>
        <ArrowRight data-arrow />
      </Button>
      <section className="mt-7">
        <h2 className="sr-only">Sprint timeline</h2>
        <div className="flex gap-1" aria-hidden>
          <div className="h-1.5 rounded-full bg-primary" style={{ flex: days - outreach }} />
          <div className="h-1.5 rounded-full bg-ochre" style={{ flex: outreach }} />
        </div>
        <div className="mt-3 flex justify-between gap-4 text-[.8125rem] text-muted-foreground">
          <p>
            Days 1–{days - outreach}
            <span className="mt-1 block font-medium text-foreground">Build and test</span>
          </p>
          <p className="text-right">
            Days {days - outreach + 1}–{days}
            <span className="mt-1 block font-medium text-foreground">Reach potential users</span>
          </p>
        </div>
      </section>

      <details className="group mt-6 border-y">
        <summary className="flex cursor-pointer list-none items-center justify-between py-4 text-sm font-medium hover:text-primary [&::-webkit-details-marker]:hidden">
          Why start here?
          <ChevronDown className="size-4 transition-transform group-open:rotate-180" />
        </summary>
        <p className="text-sm leading-relaxed text-muted-foreground">
          Your biggest unknown · {commitment.biggestUnknown}
        </p>
        <p className="mt-5 text-sm font-medium">Commitment confidence · {commitment.confidence}%</p>
        <dl className="my-3">
          {COMMITMENT_DIMENSIONS.map((key) => (
            <div
              key={key}
              className="grid grid-cols-[minmax(0,9rem)_1fr_3rem] items-center gap-2 py-2 text-[.8125rem]"
            >
              <dt>{COMMITMENT_LABELS[key]}</dt>
              <dd className="h-1.5 rounded-full bg-muted">
                <span
                  className="block h-full rounded-full bg-primary"
                  style={{ width: `${commitment.scores[key] * 10}%` }}
                />
              </dd>
              <dd className="stat text-right">{commitment.scores[key]}/10</dd>
            </div>
          ))}
        </dl>
        <p className="mb-5 text-sm text-muted-foreground">
          These estimates help prioritize what to test. You can start with any score.
        </p>
      </details>
    </>
  );
}
