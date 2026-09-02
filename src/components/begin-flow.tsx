'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { OptionCard } from '@/components/ui/option-card';
import { Hourglass } from '@/components/ui/loader';
import { getSessionId } from '@/lib/session-id';
import { DURATION_CHOICES, SERIOUSNESS, TIME_BUDGETS } from '@/lib/phases';
import { COMMITMENT_LABELS, type CommitmentDimension } from '@/lib/scoring';
import { cn } from '@/lib/utils';

/**
 * Onboarding.
 *
 * Four questions, one screen each, and no dashboard until they are answered.
 * A dashboard is a summary of work that exists; showing one to somebody who
 * has not started anything is showing them an empty room and asking them to
 * furnish it. The first thing this product should ever ask is the only thing
 * it needs to know.
 *
 * The order is not arbitrary. WHAT comes first because it is the only question
 * the person already has an answer to. HOW SERIOUS comes second because every
 * default after it - the length, the privacy, whether quitting costs anything -
 * is derived from it. TIME and DEADLINE come last because they are the two
 * that constrain the plan, and they are much easier to answer honestly once
 * you have already said out loud what you are doing and why.
 */

type Seriousness = keyof typeof SERIOUSNESS;

type CommitmentPayload = {
  scores: Record<CommitmentDimension, number>;
  confidence: number;
  weakest: CommitmentDimension;
  biggestUnknown: string;
  firstMove: string;
};

const ORDER: CommitmentDimension[] = [
  'demand',
  'feasibility',
  'time',
  'evidence',
  'motivation',
];

const STEPS = ['What', 'How serious', 'Time', 'Deadline'] as const;

export function BeginFlow() {
  const router = useRouter();

  const [step, setStep] = React.useState(0);
  const [idea, setIdea] = React.useState('');
  const [seriousness, setSeriousness] = React.useState<Seriousness | null>(null);
  const [minutes, setMinutes] = React.useState<number | null>(null);
  const [days, setDays] = React.useState<number | null>(null);
  const [customDays, setCustomDays] = React.useState('');
  const [custom, setCustom] = React.useState(false);

  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<{
    scoreId: string;
    commitment: CommitmentPayload;
  } | null>(null);

  const ideaRef = React.useRef<HTMLTextAreaElement>(null);

  /*
   * Each step is a new question, so focus and the viewport both have to move
   * to it. Focus alone is not enough: the browser only scrolls for focus when
   * the target is off-screen, and after answering a short step the new heading
   * is technically visible while sitting above the fold - so the next question
   * appeared half-scrolled with the header floating in the middle of the page.
   */
  const headingRef = React.useRef<HTMLHeadingElement>(null);
  React.useEffect(() => {
    if (step === 0) return;
    headingRef.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [step]);

  const resolvedDays = custom ? Number(customDays) || null : days;

  const canAdvance =
    step === 0
      ? idea.trim().length >= 20
      : step === 1
        ? seriousness !== null
        : step === 2
          ? minutes !== null
          : resolvedDays !== null && resolvedDays >= 1;

  async function submit() {
    if (!canAdvance || busy) return;
    setBusy(true);
    setError(null);

    try {
      const response = await fetch('/api/l1/score', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: getSessionId(),
          idea: idea.trim(),
          seriousness,
          dailyMinutes: minutes,
          targetDays: resolvedDays,
        }),
      });

      const body = await response.json().catch(() => null);

      /*
        The API returns its payload unwrapped - `ok()` is a bare
        NextResponse.json(data), and `fail()` answers {error, message}. There
        is no `data` envelope to reach through, and reaching for one turned a
        perfectly good 200 into "the network dropped out".
      */
      if (!response.ok) {
        setError(body?.message ?? 'That could not be scored right now. Try again in a moment.');
        return;
      }
      setResult({ scoreId: body.scoreId, commitment: body.commitment });
    } catch {
      setError('The network dropped out. Nothing was lost — try again.');
    } finally {
      setBusy(false);
    }
  }

  // ---- The answer -------------------------------------------------------
  if (result) {
    return (
      <CommitmentReadout
        idea={idea.trim()}
        days={resolvedDays ?? 14}
        minutes={minutes ?? 45}
        seriousness={seriousness ?? 'WANT_IT'}
        commitment={result.commitment}
        onContinue={() => router.push(`/register?score=${encodeURIComponent(result.scoreId)}`)}
      />
    );
  }

  if (busy) {
    return (
      <div className="flex min-h-[24rem] flex-col items-center justify-center text-center">
        <Hourglass size={64} />
        <p className="mt-6 text-[0.9375rem] text-muted-foreground">
          Working out what the first day should be.
        </p>
      </div>
    );
  }

  return (
    <div>
      {/* Four questions is short enough that the progress marker can be
          honest about exactly where you are, rather than a percentage bar
          that implies more steps than exist. */}
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[0.6875rem] uppercase tracking-[0.12em]">
        {STEPS.map((label, index) => (
          <li key={label} className="flex items-center gap-2">
            <span
              className={cn(
                index === step
                  ? 'text-foreground'
                  : index < step
                    ? 'text-primary'
                    : 'text-muted-foreground/50',
              )}
            >
              {label}
            </span>
            {index < STEPS.length - 1 && (
              <span aria-hidden className="text-muted-foreground/30">
                /
              </span>
            )}
          </li>
        ))}
      </ol>

      <div className="mt-8">
        {step === 0 && (
          <section>
            <h1
              ref={headingRef}
              tabIndex={-1}
              className="display text-[clamp(1.75rem,5vw,2.75rem)] leading-tight outline-none"
            >
              What have you been meaning to build?
            </h1>
            <p className="mt-4 max-w-[46ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
              In your own words. The thing you keep describing to people and not starting.
            </p>

            <Textarea
              ref={ideaRef}
              value={idea}
              onChange={(event) => setIdea(event.target.value)}
              rows={4}
              maxLength={500}
              autoFocus
              className="mt-6 text-[1.0625rem] leading-relaxed"
              placeholder="I want to launch a website for my photography business."
            />

            <p className="mt-2 flex items-baseline justify-between gap-4 text-[0.8125rem] text-muted-foreground">
              <span>
                {idea.trim().length < 20
                  ? 'A sentence or two. Enough that a stranger would know what it is.'
                  : 'That will do.'}
              </span>
              <span className="stat tabular-nums">{idea.length}/500</span>
            </p>
          </section>
        )}

        {step === 1 && (
          <section>
            <h1
              ref={headingRef}
              tabIndex={-1}
              className="display text-[clamp(1.75rem,5vw,2.75rem)] leading-tight outline-none"
            >
              How serious are you about finishing it?
            </h1>
            <p className="mt-4 max-w-[48ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
              This sets the length, who can see it, and what stopping costs. Answer honestly —
              nothing here is a test, and the softest answer is a real option.
            </p>

            <div className="mt-6 grid gap-3">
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
            </div>
          </section>
        )}

        {step === 2 && (
          <section>
            <h1
              ref={headingRef}
              tabIndex={-1}
              className="display text-[clamp(1.75rem,5vw,2.75rem)] leading-tight outline-none"
            >
              How much time can you actually give it?
            </h1>
            <p className="mt-4 max-w-[48ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
              Not the best day you have ever had. The ordinary one. Every task is written to
              fit inside this, and a plan that busts it is a plan you stop following.
            </p>

            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              {TIME_BUDGETS.map((budget) => (
                <OptionCard
                  key={budget.minutes}
                  selected={minutes === budget.minutes}
                  onClick={() => setMinutes(budget.minutes)}
                  title={budget.label}
                  body={budget.hint}
                />
              ))}
            </div>
          </section>
        )}

        {step === 3 && (
          <section>
            <h1
              ref={headingRef}
              tabIndex={-1}
              className="display text-[clamp(1.75rem,5vw,2.75rem)] leading-tight outline-none"
            >
              When should it be finished?
            </h1>
            <p className="mt-4 max-w-[48ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
              The plan is built to this date. It will scope the work down to fit rather than
              running past it.
            </p>

            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              {DURATION_CHOICES.map((choice) => (
                <OptionCard
                  key={choice}
                  selected={!custom && days === choice}
                  onClick={() => {
                    setCustom(false);
                    setDays(choice);
                  }}
                  title={`${choice} days`}
                  body={
                    choice === 7
                      ? 'One thing, live and in front of people.'
                      : choice === 14
                        ? 'A real first version, launched.'
                        : 'Room for the thing and for finding its first users.'
                  }
                  badge={
                    seriousness && SERIOUSNESS[seriousness].defaultDays === choice
                      ? 'Suggested'
                      : undefined
                  }
                />
              ))}
              <OptionCard
                selected={custom}
                onClick={() => {
                  setCustom(true);
                  setDays(null);
                }}
                title="Custom"
                body="Anything from 7 to 45 days."
              />
            </div>

            {custom && (
              <div className="mt-4 flex items-center gap-3">
                <Input
                  type="number"
                  min={7}
                  max={45}
                  value={customDays}
                  autoFocus
                  onChange={(event) => setCustomDays(event.target.value)}
                  className="w-28"
                  aria-label="Number of days"
                />
                <span className="text-[0.9375rem] text-muted-foreground">days</span>
              </div>
            )}

            {/*
              Said before they commit rather than after.

              Anything outside 7-45 is clamped by the Architect, and finding that
              out on the plan screen - after answering four questions - would
              read as the product ignoring them. Saying it here makes it a
              stated limit instead of a silent override.
            */}
            {custom && customDays !== '' && (Number(customDays) < 7 || Number(customDays) > 45) && (
              <p className="mt-3 text-[0.8125rem] leading-relaxed text-ochre">
                Plans run between 7 and 45 days. Anything shorter cannot hold a Finish Line;
                anything longer stops being a sprint. This will be set to{' '}
                {Math.min(45, Math.max(7, Number(customDays) || 14))} days.
              </p>
            )}
          </section>
        )}
      </div>

      {error && (
        <p className="mt-6 border-l-2 border-clay bg-clay/[0.06] px-4 py-3 text-[0.875rem] leading-relaxed">
          {error}
        </p>
      )}

      <div className="mt-10 flex items-center justify-between gap-4">
        {step > 0 ? (
          <Button variant="quiet" onClick={() => setStep((s) => s - 1)}>
            <ArrowLeft className="size-4" />
            Back
          </Button>
        ) : (
          <Link href="/" className="text-[0.875rem] text-muted-foreground hover:text-foreground">
            Not yet
          </Link>
        )}

        <Button
          disabled={!canAdvance}
          onClick={() => (step === STEPS.length - 1 ? submit() : setStep((s) => s + 1))}
        >
          <span className="cta-fill" aria-hidden />
          <span data-label>{step === STEPS.length - 1 ? 'Build my first day' : 'Next'}</span>
          <ArrowRight className="size-4" data-arrow />
        </Button>
      </div>

      {step === 0 && (
        <p className="mt-8 border-t pt-6 text-[0.8125rem] leading-relaxed text-muted-foreground">
          Nothing to build yet?{' '}
          <Link href="/ideas" className="link">
            Browse ideas people have already researched
          </Link>
          .
        </p>
      )}
    </div>
  );
}

/**
 * What the four answers bought.
 *
 * The score is shown as the reason for day one, not as a verdict. Someone who
 * reads "68%" and nothing else has been graded; someone who reads "your
 * biggest unknown is whether anyone wants this, so day one is five customer
 * conversations" has been given a plan. The number is the smaller half of this
 * screen on purpose.
 */
function CommitmentReadout({
  idea,
  days,
  minutes,
  seriousness,
  commitment,
  onContinue,
}: {
  idea: string;
  days: number;
  minutes: number;
  seriousness: Seriousness;
  commitment: CommitmentPayload;
  onContinue: () => void;
}) {
  const clamped = Math.min(45, Math.max(7, days));

  return (
    <div>
      <p className="eyebrow">Your first commitment</p>

      <h1 className="display mt-5 text-[clamp(1.75rem,5vw,2.75rem)] leading-tight">
        {clamped} days, {minutes} minutes a day.
      </h1>

      <p className="mt-5 max-w-[52ch] border-l-2 border-primary bg-primary/[0.05] px-5 py-4 text-[1.0625rem] leading-relaxed">
        {idea}
      </p>

      {/* ---- The score ---- */}
      <section className="mt-10">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h2 className="display-lower text-[1.25rem]">Commitment confidence</h2>
          <p className="stat text-[2rem] leading-none tabular-nums">{commitment.confidence}%</p>
        </div>

        <dl className="mt-5">
          {ORDER.map((key) => {
            const value = commitment.scores[key];
            const weakest = key === commitment.weakest;
            return (
              <div
                key={key}
                className="grid grid-cols-[minmax(0,9.5rem)_minmax(0,1fr)_2.5rem] items-center gap-3 border-b border-border/60 py-2.5 last:border-b-0"
              >
                <dt
                  className={cn(
                    'text-[0.875rem]',
                    weakest ? 'text-foreground' : 'text-muted-foreground',
                  )}
                >
                  {COMMITMENT_LABELS[key]}
                </dt>
                <dd className="h-1.5 overflow-hidden rounded-full bg-muted">
                  <span
                    className={cn(
                      'block h-full rounded-full',
                      weakest ? 'bg-ochre' : 'bg-primary/70',
                    )}
                    style={{ width: `${value * 10}%` }}
                  />
                </dd>
                <dd className="stat text-right text-[0.8125rem] tabular-nums text-muted-foreground">
                  {value}/10
                </dd>
              </div>
            );
          })}
        </dl>
      </section>

      {/* ---- What it decides ---- */}
      <section className="mt-8 border-l-2 border-ochre bg-ochre/[0.07] px-5 py-4">
        <p className="eyebrow text-ochre">Your biggest unknown</p>
        <p className="mt-2 text-[0.9375rem] leading-relaxed">{commitment.biggestUnknown}</p>
        <p className="mt-4 text-[0.9375rem] leading-relaxed">
          <span className="font-medium">So day one is:</span> {commitment.firstMove}
        </p>
      </section>

      <p className="mt-6 max-w-[54ch] text-[0.875rem] leading-relaxed text-muted-foreground">
        This score is not a grade and nothing is gated on it. Its only job is deciding what the
        first days point at — the weakest thing on that list is the thing most likely to make
        the rest of the work pointless, so it goes first.
      </p>

      <div className="mt-10 border-t pt-8">
        <p className="text-[0.9375rem] leading-relaxed">
          {SERIOUSNESS[seriousness].defaultIntensity === 'PRIVATE'
            ? 'Nothing is published. You can change that before you start.'
            : 'You can invite one person to watch, or keep it private. You choose before you start.'}
        </p>
        <Button size="lg" className="mt-5" onClick={onContinue}>
          <span className="cta-fill" aria-hidden />
          <span data-label>Write the plan</span>
          <ArrowRight className="size-4" data-arrow />
        </Button>
        <p className="mt-3 font-mono text-[0.6875rem] uppercase tracking-[0.12em] text-muted-foreground">
          Free · Email only · No card
        </p>
      </div>
    </div>
  );
}
