'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { IdeaCard, type IdeaCardData } from './idea-card';
import { getSessionId } from '@/lib/session-id';
import { REFINEMENT_PROMPT } from '@/lib/ideas';
import { LoadingPanel } from '@/components/ui/loader';
import { Reveal } from '@/components/ui/reveal';
import { Tilt } from '@/components/ui/tilt';
import { cn } from '@/lib/utils';

/**
 * Tab B. Five questions, one at a time, in a dialog.
 *
 * One at a time rather than a form: a five-field form reads as work, and the
 * whole point of this tab is that the person does not yet know what they want.
 */

const SKILL_OPTIONS = [
  'coding',
  'AI prompts & tools',
  'no-code',
  'writing',
  'design',
  'marketing',
  'sales',
  'video',
  'data',
  'teaching',
  'research',
  'photography',
  'audio',
];

const HOURS = [
  { value: 2, label: '1-2 hours' },
  { value: 4, label: '3-4 hours' },
  { value: 6, label: '5+ hours' },
];

const BUDGETS = [
  { value: 'ZERO', label: '$0' },
  { value: 'UNDER_50', label: 'Under $50' },
  { value: 'UNDER_200', label: '$50-200' },
  { value: 'OVER_200', label: '$200+' },
];

type Answers = {
  skills: string[];
  customSkill: string;
  dailyHours: number | null;
  budget: string;
  enjoys: string;
  problemFocus: string;
};

const EMPTY: Answers = {
  skills: [],
  customSkill: '',
  dailyHours: null,
  budget: '',
  enjoys: '',
  problemFocus: '',
};

export function IdeaFinder() {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [step, setStep] = React.useState(0);
  const [answers, setAnswers] = React.useState<Answers>(EMPTY);
  const [status, setStatus] = React.useState<'idle' | 'loading' | 'done' | 'error'>('idle');
  const [error, setError] = React.useState<string | null>(null);
  const [ideas, setIdeas] = React.useState<IdeaCardData[]>([]);
  const [refining, setRefining] = React.useState(false);
  const [refinement, setRefinement] = React.useState('');
  const dialogRef = React.useRef<HTMLDivElement>(null);

  const allSkills = React.useMemo(() => {
    const custom = answers.customSkill
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    return [...new Set([...answers.skills, ...custom])];
  }, [answers.skills, answers.customSkill]);

  const canAdvance = [
    allSkills.length > 0,
    answers.dailyHours !== null,
    answers.budget !== '',
    answers.enjoys.trim().length >= 3,
    true, // last question is optional
  ][step];

  React.useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false);
    }
    document.addEventListener('keydown', onKey);
    dialogRef.current?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  async function submit(extraRefinement?: string) {
    setStatus('loading');
    setError(null);

    const response = await fetch('/api/ideas/ai-generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: getSessionId(),
        skills: allSkills,
        dailyHours: answers.dailyHours,
        budget: answers.budget,
        enjoys: answers.enjoys.trim(),
        problemFocus: answers.problemFocus.trim() || undefined,
        refinement: extraRefinement,
        avoid: ideas.map((idea) => idea.name),
      }),
    });

    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      setError(body.message ?? 'That did not work. Try again in a moment.');
      setStatus('error');
      return;
    }

    const body = await response.json();
    setIdeas(body.ideas);
    setStatus('done');
    setRefining(false);
    setRefinement('');
  }

  function choose(idea: IdeaCardData) {
    // A generated idea has no library row, so it travels as text.
    const params = new URLSearchParams({
      s: getSessionId(),
      idea: `${idea.name}. ${idea.description}`,
    });
    router.push(`/score?${params}`);
  }

  function reset() {
    setStep(0);
    setAnswers(EMPTY);
    setIdeas([]);
    setStatus('idle');
    setError(null);
  }

  return (
    <div>
      <div className="card-rich mesh p-6 sm:p-8">
        <h2 className="display-lower text-[1.5rem]">
          Do not know what to build yet?
        </h2>
        <p className="mt-2 max-w-[36rem] text-[0.9375rem] leading-relaxed text-muted-foreground">
          Five questions about what you can actually do, how much time you have, and what you
          would not resent spending a month on. Then three to five ideas built around those
          answers, not around what is trending.
        </p>
        <Button className="mt-5" onClick={() => setOpen(true)}>
          Let AI find your idea
        </Button>
      </div>

      {status === 'done' && ideas.length > 0 && (
        <section className="mt-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="eyebrow">
              {ideas.length} ideas for you
            </h3>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => setRefining((v) => !v)}>
                Regenerate
              </Button>
              <Button variant="quiet" size="sm" onClick={reset}>
                Start over
              </Button>
            </div>
          </div>

          {refining && (
            <div className="mt-4 rounded-xl border bg-card p-4">
              <label htmlFor="refine" className="text-[0.875rem]">
                {REFINEMENT_PROMPT}
              </label>
              <textarea
                id="refine"
                rows={2}
                value={refinement}
                onChange={(event) => setRefinement(event.target.value)}
                className="mt-2 w-full rounded-lg border border-input bg-background p-3 text-[0.875rem]"
              />
              <Button
                size="sm"
                className="mt-2"
                disabled={refinement.trim().length < 3}
                onClick={() => submit(refinement.trim())}
              >
                Try again
              </Button>
            </div>
          )}

          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {ideas.map((idea, index) => (
              <Reveal key={idea.name} delay={index * 60}>
                <Tilt className="h-full">
                  <IdeaCard idea={idea} onChoose={choose} />
                </Tilt>
              </Reveal>
            ))}
          </div>
        </section>
      )}

      {/* ---- Dialog ------------------------------------------------------ */}
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-foreground/25 p-0 backdrop-blur-[3px] sm:items-center sm:p-6"
          style={{ animation: 'fade-in var(--dur-fast) var(--ease-out-quart) both' }}
          onClick={(event) => {
            if (event.target === event.currentTarget) setOpen(false);
          }}
        >
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-label="Find your idea"
            tabIndex={-1}
            className="w-full max-w-[34rem] rounded-2xl border border-border bg-card p-6 shadow-deep outline-none sm:p-7"
            style={{ animation: 'scale-in var(--dur-slow) var(--ease-spring) both' }}
          >
            <div className="flex items-center justify-between">
              <div className="flex gap-1" aria-hidden>
                {[0, 1, 2, 3, 4].map((index) => (
                  <span
                    key={index}
                    className={cn(
                      'h-1 w-6 origin-left rounded-full bg-border',
                      'after:block after:h-full after:rounded-full after:bg-primary',
                      'after:origin-left after:transition-transform after:duration-500',
                      'after:ease-[cubic-bezier(0.16,1,0.3,1)]',
                      index <= step ? 'after:scale-x-100' : 'after:scale-x-0',
                    )}
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close"
                className="grid size-8 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="mt-6 min-h-[13rem]">
              {status === 'loading' ? (
                <LoadingPanel
                  title="Working through your answers"
                  steps={[
                    'Reading what you said you can actually do.',
                    'Ruling out anything that needs more time than you have.',
                    'Ruling out anything that needs money you did not budget.',
                    'Checking each one could reach a first sale inside a sprint.',
                    'Writing up why each one suits you specifically.',
                  ]}
                />
              ) : (
                <>
                  {step === 0 && (
                    <Question title="What can you actually do?" hint="Pick everything that applies.">
                      <div className="flex flex-wrap gap-1.5">
                        {SKILL_OPTIONS.map((skill) => {
                          const selected = answers.skills.includes(skill);
                          return (
                            <button
                              key={skill}
                              type="button"
                              aria-pressed={selected}
                              onClick={() =>
                                setAnswers((prev) => ({
                                  ...prev,
                                  skills: selected
                                    ? prev.skills.filter((s) => s !== skill)
                                    : [...prev.skills, skill],
                                }))
                              }
                              className={cn(
                                'rounded-full border px-3.5 py-1.5 font-mono text-[0.6875rem] uppercase tracking-[0.08em] transition-all duration-200',
                                selected
                                  ? 'border-primary bg-primary text-primary-foreground shadow-glow'
                                  : 'border-border hover:bg-muted',
                              )}
                            >
                              {skill}
                            </button>
                          );
                        })}
                      </div>
                      <input
                        type="text"
                        value={answers.customSkill}
                        onChange={(event) =>
                          setAnswers((prev) => ({ ...prev, customSkill: event.target.value }))
                        }
                        placeholder="Anything else, comma separated"
                        className="mt-3 h-10 w-full rounded-lg border border-input bg-background px-3 text-[0.875rem]"
                      />
                    </Question>
                  )}

                  {step === 1 && (
                    <Question
                      title="How many hours a day, honestly?"
                      hint="The plan is built around this number, so do not round up."
                    >
                      <Choices
                        options={HOURS.map((h) => ({ value: String(h.value), label: h.label }))}
                        value={answers.dailyHours === null ? '' : String(answers.dailyHours)}
                        onChange={(value) =>
                          setAnswers((prev) => ({ ...prev, dailyHours: Number(value) }))
                        }
                      />
                    </Question>
                  )}

                  {step === 2 && (
                    <Question
                      title="Can you spend anything upfront?"
                      hint="Zero is a normal answer and rules almost nothing out."
                    >
                      <Choices
                        options={BUDGETS}
                        value={answers.budget}
                        onChange={(value) => setAnswers((prev) => ({ ...prev, budget: value }))}
                      />
                    </Question>
                  )}

                  {step === 3 && (
                    <Question
                      title="What do you actually enjoy?"
                      hint="Not what looks profitable. What you would still open on a bad day."
                    >
                      <textarea
                        rows={4}
                        value={answers.enjoys}
                        onChange={(event) =>
                          setAnswers((prev) => ({ ...prev, enjoys: event.target.value }))
                        }
                        className="w-full rounded-lg border border-input bg-background p-3.5 text-[0.9375rem]"
                        placeholder="Taking messy things and making them organised. Explaining hard stuff simply."
                      />
                    </Question>
                  )}

                  {step === 4 && (
                    <Question
                      title="Any particular problem or audience?"
                      hint="Optional. Skip it if nothing comes to mind."
                    >
                      <textarea
                        rows={4}
                        value={answers.problemFocus}
                        onChange={(event) =>
                          setAnswers((prev) => ({ ...prev, problemFocus: event.target.value }))
                        }
                        className="w-full rounded-lg border border-input bg-background p-3.5 text-[0.9375rem]"
                        placeholder="Freelance translators. Small veterinary practices. People learning to sail."
                      />
                    </Question>
                  )}
                </>
              )}

              {error && <p className="mt-3 text-[0.8125rem] text-destructive">{error}</p>}
            </div>

            {status !== 'loading' && (
              <div className="mt-6 flex items-center justify-between">
                <Button
                  variant="quiet"
                  size="sm"
                  onClick={() => setStep((s) => Math.max(0, s - 1))}
                  disabled={step === 0}
                >
                  <ArrowLeft className="size-3.5" />
                  Back
                </Button>

                {step < 4 ? (
                  <Button size="sm" disabled={!canAdvance} onClick={() => setStep((s) => s + 1)}>
                    Next
                    <ArrowRight className="size-3.5" />
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    onClick={async () => {
                      await submit();
                      setOpen(false);
                    }}
                  >
                    Find my ideas
                    <ArrowRight className="size-3.5" />
                  </Button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Question({
  title,
  hint,
  children,
}: {
  title: string;
  hint: string;
  children: React.ReactNode;
}) {
  return (
    <div className="animate-fade-up">
      <h3 className="display-lower text-[1.375rem]">{title}</h3>
      <p className="mt-1.5 text-[0.875rem] text-muted-foreground">{hint}</p>
      <div className="mt-4">{children}</div>
    </div>
  );
}

function Choices({
  options,
  value,
  onChange,
}: {
  options: Array<{ value: string; label: string }>;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="grid gap-2">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            'rounded-lg border px-4 py-3 text-left text-[0.9375rem] transition-all duration-200 hover:-translate-y-px',
            value === option.value
              ? 'border-primary bg-primary/5'
              : 'border-border hover:bg-muted',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
