'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, ArrowRight, Check, LockKeyhole } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { OptionCard } from '@/components/ui/option-card';
import { Hourglass } from '@/components/ui/loader';
import { getSessionId } from '@/lib/session-id';
import {
  BAN_DAYS,
  MIN_SPRINT_DAYS,
  MAX_SPRINT_DAYS,
  DURATION_CHOICES,
  SERIOUSNESS,
  TIME_BUDGETS,
} from '@/lib/phases';
import type { CommitmentResult } from '@/lib/scoring';
import { cn } from '@/lib/utils';
import { takeIdea } from '@/lib/idea-handoff';
import { FirstDay } from './first-day';

type Seriousness = keyof typeof SERIOUSNESS;
const questions = [
  [
    'Idea',
    'What do you want to build?',
    'In a sentence or two, tell us what you’ll make and who it will help.',
  ],
  [
    'Commitment',
    'How much structure do you want?',
    'Pick the support you need. You can adjust the suggested length and privacy later.',
  ],
  [
    'Time',
    'How much time do you have each day?',
    'Choose a pace you can keep on a busy day. We’ll fit each task into that time.',
  ],
  [
    'Length',
    'How long should your sprint be?',
    'The last few days are for reaching potential users.',
  ],
] as const;

const examples = [
  [
    'Newsletter',
    'I want to send a Friday newsletter with beginner-friendly weekend hikes near my town.',
  ],
  ['App', 'I want to build an app that helps flatmates split grocery bills and see who owes what.'],
  [
    'Service',
    'I want to launch a booking page for my weekend photography sessions for local families.',
  ],
] as const;

type Preview = {
  answers: string;
  scoreId: string;
  commitment: CommitmentResult;
};

export function BeginFlow({
  signedIn,
  selected,
  fromDraft,
}: {
  signedIn: boolean;
  selected: { id: string; name: string; description: string } | null;
  fromDraft: boolean;
}) {
  const original = selected ? selected.name + '. ' + selected.description : '';

  const router = useRouter();
  const [step, setStep] = React.useState(0);
  const [idea, setIdea] = React.useState(original);
  React.useEffect(() => {
    if (fromDraft && !selected) {
      const draft = takeIdea();
      if (draft) setIdea(draft);
    }
  }, [fromDraft, selected]);
  const [seriousness, setSeriousness] = React.useState<Seriousness | null>(null);
  const [minutes, setMinutes] = React.useState<number | null>(null);
  const [duration, setDuration] = React.useState<number | 'custom' | null>(null);
  const [customDays, setCustomDays] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [preview, setPreview] = React.useState<Preview | null>(null);
  const ideaRef = React.useRef<HTMLTextAreaElement>(null);
  const headingRef = React.useRef<HTMLHeadingElement>(null);

  const suggested = seriousness && SERIOUSNESS[seriousness].defaultDays;
  const days = duration === 'custom' ? Number(customDays) : (duration ?? suggested);
  const validDays =
    days !== null && Number.isInteger(days) && days >= MIN_SPRINT_DAYS && days <= MAX_SPRINT_DAYS;
  const remaining = Math.max(0, 20 - idea.trim().length);
  const canAdvance = [remaining === 0, !!seriousness, !!minutes, validDays][step];
  const [, title, hint] = questions[step] ?? questions[0];
  const last = step === questions.length - 1;

  React.useEffect(() => {
    if (busy) return;
    headingRef.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [step, busy]);

  function goTo(next: number) {
    setError(null);
    setStep(next);
  }

  async function advance() {
    if (!canAdvance || busy) return;
    if (!last) return goTo(step + 1);
    if (!validDays || !minutes || !seriousness || remaining) return;
    const answers = JSON.stringify({
      idea: idea.trim(),
      ideaLibraryId: selected && idea.trim() === original.trim() ? selected.id : undefined,
      seriousness,
      dailyMinutes: minutes,
      targetDays: days,
      sessionId: getSessionId(),
    });
    // Reopening the same preview after reviewing answers shouldn't spend
    // another request against the hourly scoring limit.
    if (preview?.answers === answers) return goTo(questions.length);
    setBusy(true);
    setError(null);
    try {
      const response = await fetch('/api/l1/score', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: answers,
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.scoreId || !body.commitment) {
        setError(body?.message ?? 'We couldn’t build your preview. Please try again.');
        return;
      }
      setPreview({
        answers,
        scoreId: body.scoreId,
        commitment: body.commitment,
      });
      goTo(questions.length);
    } catch {
      setError('We couldn’t reach the server. Your answers are still here. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  if (busy) {
    return (
      <div role="status" className="flex min-h-[24rem] flex-col items-center justify-center">
        <Hourglass size={64} />
        <p className="mt-6 text-muted-foreground">Preparing your first day…</p>
      </div>
    );
  }

  if (step === questions.length && preview && days && minutes && seriousness) {
    return (
      <FirstDay
        headingRef={headingRef}
        idea={idea.trim()}
        days={days}
        minutes={minutes}
        seriousness={seriousness}
        commitment={preview.commitment}
        signedIn={signedIn}
        onEdit={() => goTo(0)}
        onContinue={() => router.push(`/setup?score=${encodeURIComponent(preview.scoreId)}`)}
      />
    );
  }

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <p className="eyebrow">
          Step {step + 1} of {questions.length}
        </p>
        <p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
          <LockKeyhole aria-hidden className="size-3.5" />
          Private preview
        </p>
      </div>
      <ol
        aria-label="Preview steps"
        className="mt-5 grid grid-cols-[1fr_1.45fr_1fr_1fr] gap-1.5 sm:grid-cols-4 sm:gap-3"
      >
        {questions.map(([label], index) => (
          <li key={label} aria-current={index === step ? 'step' : undefined}>
            <button
              type="button"
              disabled={index >= step}
              onClick={() => goTo(index)}
              className={cn(
                'flex min-h-11 w-full items-center justify-center gap-1 border-t-[3px] text-xs sm:text-sm',
                index <= step
                  ? 'border-primary text-primary'
                  : 'border-border text-muted-foreground',
                index === step && 'font-semibold',
                index < step && 'hover:underline underline-offset-4',
              )}
            >
              {index < step && <Check className="hidden size-3.5 sm:block" />}
              {label}
            </button>
          </li>
        ))}
      </ol>

      <section className="mt-5 sm:mt-8">
        <h1
          id="question"
          ref={headingRef}
          tabIndex={-1}
          className="display text-balance text-[clamp(2rem,5vw,2.75rem)] leading-[1.1] focus-visible:ring-0 focus-visible:ring-offset-0"
        >
          {selected && step === 0 ? 'Make this idea yours' : title}
        </h1>
        <p className="mt-3 text-[.9375rem] leading-relaxed text-muted-foreground">
          {selected && step === 0
            ? 'Keep the idea as written or tailor it to the people you want to reach.'
            : hint}
        </p>
        {selected && step === 0 && (
          <p className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-primary/[.065] px-4 py-3 text-sm font-medium text-primary">
            <span>{idea.trim() === original.trim() ? selected.name : 'Your custom idea'}</span>
            <Link className="underline underline-offset-4" href={'/ideas/'+selected.id}>Business guide</Link>
            <Link className="underline underline-offset-4" href="/ideas">
              Change idea
            </Link>
          </p>
        )}
        <div className="mt-6 grid gap-3">
          {step === 0 && (
            <>
              <Textarea
                ref={ideaRef}
                aria-labelledby="question"
                aria-describedby="length-hint"
                value={idea}
                onChange={(event) => setIdea(event.target.value)}
                rows={selected ? 7 : 4}
                maxLength={500}
                className="rounded-xl p-4 text-base leading-relaxed shadow-sm"
                placeholder="I want to build … for people who …"
              />
              <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
                <span id="length-hint" aria-live="polite">
                  {!idea.trim()
                    ? 'At least 20 characters'
                    : remaining
                      ? `Add ${remaining} more character${remaining === 1 ? '' : 's'}`
                      : 'Ready for the next step'}
                </span>
                <span className="stat">{idea.length}/500</span>
              </div>
              {!selected && (
                <div className="mt-2 flex flex-wrap items-center gap-2 text-[.8125rem]">
                  <span className="w-full text-muted-foreground sm:mr-1 sm:w-auto">
                    Try an example
                  </span>
                  {examples.map(([label, text]) => (
                    <button
                      key={label}
                      type="button"
                      disabled={!!idea.trim() && !examples.some(([, value]) => value === idea)}
                      onClick={() => {
                        setIdea(text);
                        ideaRef.current?.focus();
                      }}
                      className="rounded-full border bg-card px-3 py-2 hover:border-primary hover:text-primary disabled:opacity-50 disabled:hover:border-border disabled:hover:text-foreground"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </>
          )}
          {step === 1 && (
            <>
              {(Object.keys(SERIOUSNESS) as Seriousness[]).map((key) => (
                <OptionCard
                  key={key}
                  selected={seriousness === key}
                  onClick={() => setSeriousness(key)}
                  title={SERIOUSNESS[key].label}
                  body={SERIOUSNESS[key].blurb}
                  badge={`${SERIOUSNESS[key].defaultDays} days`}
                />
              ))}
              <p className="mt-1 text-[.8125rem] leading-relaxed text-muted-foreground">
                With either of the last two options, quitting means waiting{' '}
                <strong className="font-medium text-foreground">{BAN_DAYS} days</strong> before
                starting another sprint, even in private.
              </p>
            </>
          )}
          {step === 2 && (
            <div className="grid gap-3 min-[380px]:grid-cols-2">
              {TIME_BUDGETS.map((budget) => (
                <OptionCard
                  key={budget.minutes}
                  selected={minutes === budget.minutes}
                  onClick={() => setMinutes(budget.minutes)}
                  title={budget.label}
                  body={`Plan for ${budget.minutes} minutes`}
                />
              ))}
            </div>
          )}
          {step === 3 && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                {DURATION_CHOICES.map((choice) => (
                  <OptionCard
                    key={choice}
                    selected={duration !== 'custom' && days === choice}
                    onClick={() => setDuration(choice)}
                    title={`${choice} days`}
                    body={
                      choice === 7
                        ? 'Test one small idea.'
                        : choice === 14
                          ? 'Launch a first version.'
                          : 'Build, test and refine.'
                    }
                    badge={suggested === choice ? 'Suggested' : undefined}
                  />
                ))}
                <OptionCard
                  selected={duration === 'custom'}
                  onClick={() => setDuration('custom')}
                  title="Custom"
                  body="Choose 7 to 45 days."
                />
              </div>
              {duration === 'custom' && (
                <div>
                  <label className="flex items-center gap-4 text-sm">
                    Number of days
                    <Input
                      type="number"
                      inputMode="numeric"
                      min={MIN_SPRINT_DAYS}
                      max={MAX_SPRINT_DAYS}
                      step={1}
                      autoFocus
                      value={customDays}
                      onChange={(event) => setCustomDays(event.target.value)}
                      className="w-24 text-base"
                      aria-invalid={customDays !== '' && !validDays}
                      aria-describedby="day-hint"
                    />
                  </label>
                  <p id="day-hint" role="status" className="mt-2 text-sm text-destructive">
                    {customDays !== '' && !validDays && 'Enter a whole number from 7 to 45.'}
                  </p>
                </div>
              )}
              {validDays && minutes && (
                <p className="mt-1 text-sm text-muted-foreground" role="status">
                  {days} days at {minutes} min/day · About {Math.round((days * minutes) / 6) / 10}{' '}
                  hours in total
                </p>
              )}
            </>
          )}
        </div>
      </section>
      {error && (
        <p role="alert" className="mt-6 border-l-2 border-clay bg-clay/[0.06] px-4 py-3 text-sm">
          {error}
        </p>
      )}
      <div className="mt-5 flex items-center justify-between gap-2 border-t pt-4 sm:mt-8 sm:pt-6">
        <Button
          variant="quiet"
          className="h-12 px-1 sm:px-3"
          asChild={step === 0}
          onClick={step ? () => goTo(step - 1) : undefined}
        >
          {step ? (
            <>
              <ArrowLeft />
              Back
            </>
          ) : (
            <Link href={selected ? '/ideas' : '/'}>
              <ArrowLeft />
              {selected ? 'Library' : 'Home'}
            </Link>
          )}
        </Button>
        <Button size="lg" className="px-4 text-sm sm:px-6" disabled={!canAdvance} onClick={advance}>
          <span data-label>{last ? 'Build my first day' : 'Next'}</span>
          <ArrowRight data-arrow />
        </Button>
      </div>
      {step === 0 && (
        <p className="mt-6 text-center text-[.8125rem] leading-relaxed text-muted-foreground">
          {signedIn
            ? 'Preview day one before you commit.'
            : 'See your first task for free. Sign in by email to create a full plan.'}
          {!selected && (
            <>
              {' '}
              <br />
              Still deciding?{' '}
              <Link href="/ideas" className="link">
                Browse ideas
              </Link>
            </>
          )}
        </p>
      )}
    </>
  );
}
