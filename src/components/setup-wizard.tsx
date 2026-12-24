'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, Check, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { OptionCard } from '@/components/ui/option-card';
import { formatMinuteLabel } from '@/lib/time';

export type AntiCharityOption = {
  id: string;
  name: string;
  description: string;
  category: string;
};

export type WizardDraft = {
  sprintId: string;
  commitment: string;
  scheduleType: 'DAILY' | 'WEEKDAY' | 'CUSTOM';
  customDays: number[];
  timezone: string;
  checkinMinute: number;
  intensityLevel: 'PRIVATE' | 'ACCOUNTABLE' | 'PUBLIC';
  displayName: string;
  /** Only asked for on a paid sprint, which does not exist yet. */
  antiCharityId: string | null;
  setupStep: number;
  /** Set when onboarding already answered the commitment question. */
  fromOnboarding: boolean;
  detectTimezone: boolean;
  /** The deadline chosen in onboarding, shown on review. */
  targetDays: number | null;
  /** Emailed to the partner in Accountable mode. */
  partnerEmail: string;
};

/**
 * The steps, and the two that are conditional.
 *
 * Step 1 is skipped when onboarding already asked what they are building -
 * asking the same question twice, four screens apart, is the single most
 * common way a funnel reads as unfinished.
 *
 * Step 4 is skipped always, for now. It picks an anti-charity for a deposit
 * that cannot be taken: paid sprints do not exist, and the hosting plan this
 * runs on forbids them. A required question whose own hint says it does
 * nothing is worse than no question - it teaches people that the form is
 * padding, right before the screen where the answers start to matter.
 */
const STEP_TITLES: Record<number, string> = {
  1: 'Your commitment',
  2: 'Check-in style',
  3: 'Who sees it',
  4: 'Anti-charity',
  5: 'Review',
};

/** Good enough to catch a typo before an invite is sent to nobody. */
function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
}

const DAY_LABELS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// Half-hour slots from 05:00 to 22:00. Outside that is quiet hours anyway.
const TIME_SLOTS = Array.from({ length: 35 }, (_, i) => 300 + i * 30);

export function SetupWizard({
  draft,
  antiCharities,
}: {
  draft: WizardDraft;
  antiCharities: AntiCharityOption[];
}) {
  const router = useRouter();

  /*
   * Which steps this person actually sees, in order. Every navigation goes
   * through this list rather than through step + 1, so a skipped step cannot
   * be reached by the Back button, by the indicator, or by a resumed draft
   * whose stored setupStep points at it.
   */
  const visible = React.useMemo(() => {
    const steps = [1, 2, 3, 5];
    return draft.fromOnboarding ? steps.filter((n) => n !== 1) : steps;
  }, [draft.fromOnboarding]);

  const [step, setStep] = React.useState(
    draft.setupStep === 5 && draft.intensityLevel === 'ACCOUNTABLE' && !draft.partnerEmail
      ? 3
      : visible.includes(draft.setupStep)
        ? draft.setupStep
        : visible[0]!,
  );

  const previousStep = React.useRef(step);
  React.useEffect(() => {
    if (step !== previousStep.current) {
      document.getElementById('setup-heading')?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
      previousStep.current = step;
    }
  }, [step]);

  const position = visible.indexOf(step);
  const isLast = step === visible[visible.length - 1];
  const previous = position > 0 ? visible[position - 1]! : null;
  const nextStep = position < visible.length - 1 ? visible[position + 1]! : null;
  const [state, setState] = React.useState<WizardDraft>(draft);
  const [saving, setSaving] = React.useState(false);
  const [launching, setLaunching] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [rewriting, setRewriting] = React.useState(false);
  const [suggestion, setSuggestion] = React.useState<string | null>(null);

  const timezones = React.useMemo(() => {
    try {
      const supported = (
        Intl as unknown as { supportedValuesOf?: (key: string) => string[] }
      ).supportedValuesOf?.('timeZone');
      if (supported?.length) return [...new Set([state.timezone, 'UTC', ...supported])];
    } catch {
      /* older runtime */
    }
    return [state.timezone, 'UTC'].filter((v, i, a) => a.indexOf(v) === i);
  }, [state.timezone]);

  // Serialize writes so an earlier response can never overwrite a later step.
  // Always save the full editable snapshot. Partner addresses stay in memory.
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const queue = React.useRef(Promise.resolve());
  const revision = React.useRef(0);
  const [saveFailed, setSaveFailed] = React.useState(false);

  const persist = React.useCallback((value: WizardDraft, atStep: number, delay = 0) => {
    if (timer.current) clearTimeout(timer.current);
    const version = ++revision.current;
    setSaving(true);
    setSaveFailed(false);
    const save = () => {
      queue.current = queue.current.then(async () => {
        if (version !== revision.current) return;
        const {
          sprintId,
          commitment,
          scheduleType,
          customDays,
          timezone,
          checkinMinute,
          intensityLevel,
          displayName,
        } = value;
        try {
          const response = await fetch('/api/l2/sprint/draft', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              sprintId,
              commitment,
              scheduleType,
              customDays,
              timezone,
              checkinMinute,
              intensityLevel,
              displayName: intensityLevel === 'PUBLIC' ? displayName : undefined,
              setupStep: atStep,
            }),
            keepalive: true,
            signal: AbortSignal.timeout(12000),
          });
          if (!response.ok) throw new Error('Draft unavailable');
        } catch {
          if (revision.current === version) setSaveFailed(true);
        } finally {
          if (revision.current === version) setSaving(false);
        }
      });
    };
    if (delay) timer.current = setTimeout(save, delay);
    else save();
  }, []);

  React.useEffect(() => {
    if (draft.detectTimezone && draft.timezone === 'UTC') {
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (timezone && timezone !== 'UTC') {
        const initial = { ...draft, timezone };
        setState(initial);
        persist(initial, draft.setupStep);
      }
    }
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [draft, persist]);

  function update(patch: Partial<WizardDraft>) {
    const next = { ...state, ...patch };
    setState(next);
    if (patch.partnerEmail === undefined)
      persist(
        next,
        step,
        patch.commitment !== undefined || patch.displayName !== undefined ? 450 : 0,
      );
  }

  function goTo(next: number) {
    const target = visible.includes(next) ? next : (visible.find((n) => n >= next) ?? visible[0]!);
    setStep(target);
    setError(null);
    persist(state, target);
  }

  function validateStep(current: number): string | null {
    if (current === 1) {
      const length = state.commitment.trim().length;
      if (length < 20) return 'Be a little more specific. At least 20 characters.';
      if (length > 300) return 'Keep your commitment under 300 characters.';
    }
    if (current === 2 && state.scheduleType === 'CUSTOM' && state.customDays.length === 0) {
      return 'Pick at least one day.';
    }
    if (current === 3) {
      if (state.intensityLevel === 'PUBLIC' && !state.displayName.trim()) {
        return 'A public sprint needs a display name.';
      }
      if (state.intensityLevel === 'ACCOUNTABLE' && !isEmail(state.partnerEmail)) {
        return 'Accountable mode needs one email address to send the invite to.';
      }
    }
    return null;
  }

  function next() {
    const problem = validateStep(step);
    if (problem) {
      setError(problem);
      return;
    }
    if (nextStep !== null) goTo(nextStep);
  }

  async function requestRewrite() {
    if (state.commitment.trim().length < 5) return;
    setRewriting(true);
    setSuggestion(null);
    try {
      const response = await fetch('/api/l2/commitment/rewrite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ commitment: state.commitment.trim() }),
      });
      const data = await response.json();
      if (response.ok && data.suggestion) setSuggestion(data.suggestion);
      else setSuggestion(null);
    } catch {
      setSuggestion(null);
    } finally {
      setRewriting(false);
    }
  }

  async function launch() {
    for (const i of visible) {
      const problem = validateStep(i);
      if (problem) {
        goTo(i);
        setError(problem);
        return;
      }
    }

    if (launching) return;
    if (timer.current) clearTimeout(timer.current);
    revision.current++;
    setSaving(false);
    setLaunching(true);
    setError(null);
    try {
      const response = await fetch('/api/l2/sprint/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sprintId: state.sprintId,
          commitment: state.commitment.trim(),
          scheduleType: state.scheduleType,
          customDays: state.customDays,
          timezone: state.timezone,
          checkinMinute: state.checkinMinute,
          intensityLevel: state.intensityLevel,
          displayName: state.intensityLevel === 'PUBLIC' ? state.displayName.trim() : undefined,
          antiCharityId: state.antiCharityId ?? undefined,
          partnerEmail:
            state.intensityLevel === 'ACCOUNTABLE'
              ? state.partnerEmail.trim().toLowerCase()
              : undefined,
        }),
      });
      const data = await response.json();
      if (response.status === 409 && data.error === 'sprint_running') {
        router.replace('/dashboard');
        return;
      }
      if (!response.ok) {
        setError(data.message ?? 'We could not start the sprint. Try again in a moment.');
        setLaunching(false);
        return;
      }
      router.replace('/sprint/pace');
    } catch {
      setError('We could not reach the server. Check your connection and try again.');
      setLaunching(false);
    }
  }

  const selectedCharity = antiCharities.find((c) => c.id === state.antiCharityId);

  return (
    <div>
      <StepIndicator
        step={step}
        visible={visible}
        onSelect={(n) => !launching && visible.indexOf(n) < position && goTo(n)}
      />

      <div key={step} className="mt-7 motion-safe:animate-fade-up sm:mt-10">
        {step === 1 && (
          <StepShell
            title="What exactly will you have done by the end?"
            hint="Be specific. Not “work on my app” but “ship a working prototype with 3 core features”."
          >
            <Textarea
              value={state.commitment}
              onChange={(e) => update({ commitment: e.target.value.slice(0, 300) })}
              placeholder="By the end I will have…"
              rows={4}
              className="text-[1.0625rem] leading-relaxed"
              aria-labelledby="setup-heading"
            />
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={requestRewrite}
                disabled={rewriting || state.commitment.trim().length < 5}
                className="inline-flex items-center gap-1.5 text-[0.8125rem] text-muted-foreground underline decoration-border underline-offset-4 transition-colors hover:text-foreground disabled:opacity-50 disabled:no-underline"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {rewriting ? 'Thinking…' : 'Make this more specific'}
              </button>
              <span className="text-xs tabular-nums text-muted-foreground">
                {state.commitment.trim().length}/300
              </span>
            </div>

            {suggestion && (
              <div className="mt-4 rounded-lg border border-border bg-muted/50 p-4">
                <p className="text-[0.75rem] uppercase tracking-[0.08em] text-muted-foreground">
                  One way to phrase it
                </p>
                <p className="mt-2 text-[0.9375rem] leading-relaxed">{suggestion}</p>
                <div className="mt-3 flex gap-4">
                  <button
                    type="button"
                    onClick={() => {
                      update({ commitment: suggestion.slice(0, 300) });
                      setSuggestion(null);
                    }}
                    className="text-[0.8125rem] font-medium text-foreground underline underline-offset-4"
                  >
                    Use this
                  </button>
                  <button
                    type="button"
                    onClick={() => setSuggestion(null)}
                    className="text-[0.8125rem] text-muted-foreground underline decoration-border underline-offset-4"
                  >
                    Keep mine
                  </button>
                </div>
              </div>
            )}
          </StepShell>
        )}

        {step === 2 && (
          <StepShell
            title="When should the check-in open?"
            hint="Tasks open at your local time. Adjust email timing in Notifications."
          >
            <div className="grid gap-2.5">
              {(
                [
                  ['DAILY', 'Daily', 'A question every day, including weekends.'],
                  ['WEEKDAY', 'Weekdays only', 'Monday to Friday.'],
                  ['CUSTOM', 'Custom', 'Choose your own days.'],
                ] as const
              ).map(([value, title, body]) => (
                <OptionCard
                  key={value}
                  selected={state.scheduleType === value}
                  onClick={() => update({ scheduleType: value })}
                  title={title}
                  body={body}
                />
              ))}
            </div>

            {state.scheduleType === 'CUSTOM' && (
              <div className="motion-safe:animate-fade-up">
                <div className="grid max-w-sm grid-cols-7 gap-1 pt-5">
                  {DAY_LABELS.map((label, index) => {
                    const active = state.customDays.includes(index);
                    return (
                      <button
                        key={index}
                        type="button"
                        aria-pressed={active}
                        aria-label={DAY_NAMES[index]}
                        onClick={() =>
                          update({
                            customDays: active
                              ? state.customDays.filter((d) => d !== index)
                              : [...state.customDays, index].sort(),
                          })
                        }
                        className={cn(
                          'min-h-11 min-w-0 rounded-xl border text-[0.8125rem] transition-colors',
                          active
                            ? 'border-primary bg-primary/10 text-foreground'
                            : 'border-border text-muted-foreground hover:border-input',
                        )}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="mt-8 grid gap-5 sm:grid-cols-2">
              <div>
                <Label htmlFor="checkin-time" className="mb-2 block">
                  Time
                </Label>
                <Select
                  value={String(state.checkinMinute)}
                  onValueChange={(value) => update({ checkinMinute: Number(value) })}
                >
                  <SelectTrigger id="checkin-time">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TIME_SLOTS.map((minute) => (
                      <SelectItem key={minute} value={String(minute)}>
                        {formatMinuteLabel(minute)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="checkin-timezone" className="mb-2 block">
                  Timezone
                </Label>
                <Select
                  value={state.timezone}
                  onValueChange={(value) => update({ timezone: value })}
                >
                  <SelectTrigger id="checkin-timezone">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {timezones.map((tz) => (
                      <SelectItem key={tz} value={tz}>
                        {tz.replace(/_/g, ' ')}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <p className="mt-4 text-[0.8125rem] text-muted-foreground">
              Nothing is sent between 10pm and 7am your time.
            </p>
          </StepShell>
        )}

        {step === 3 && (
          <StepShell
            title="Who can see your progress?"
            hint="Your proof always stays private. This choice is fixed at launch."
          >
            <div className="grid gap-2.5">
              <OptionCard
                selected={state.intensityLevel === 'PRIVATE'}
                onClick={() => update({ intensityLevel: 'PRIVATE' })}
                title="Private"
                badge="Default"
                body="Only you can see your progress and replies."
              />
              <OptionCard
                selected={state.intensityLevel === 'ACCOUNTABLE'}
                onClick={() => update({ intensityLevel: 'ACCOUNTABLE' })}
                title="Accountable"
                body="One partner sees your day, progress and missed days. Your plan and notes stay private."
              />
              <OptionCard
                selected={state.intensityLevel === 'PUBLIC'}
                onClick={() => update({ intensityLevel: 'PUBLIC' })}
                title="Public"
                body="If you stop early, anyone can read your display name, idea, stopping day and reason on the Wall of Quitters."
              />
            </div>

            {state.intensityLevel === 'ACCOUNTABLE' && (
              <div className="motion-safe:animate-fade-up">
                <div className="pt-5">
                  <Label htmlFor="partnerEmail" className="mb-2 block">
                    Who should watch?
                  </Label>
                  <Input
                    id="partnerEmail"
                    type="email"
                    value={state.partnerEmail}
                    onChange={(e) => update({ partnerEmail: e.target.value.slice(0, 160) })}
                    placeholder="a friend or mentor's email"
                  />
                  <p className="mt-2 text-[0.8125rem] leading-relaxed text-muted-foreground">
                    Ask them first. Launching sends one invitation. Anyone with the link can accept
                    and see your display name, sprint status and day counts. Revoke access from your
                    dashboard.
                  </p>
                </div>
              </div>
            )}

            {state.intensityLevel === 'PUBLIC' && (
              <div className="motion-safe:animate-fade-up">
                <div className="pt-5">
                  <Label htmlFor="displayName" className="mb-2 block">
                    Display name
                  </Label>
                  <Input
                    id="displayName"
                    value={state.displayName}
                    onChange={(e) => update({ displayName: e.target.value.slice(0, 60) })}
                    placeholder="Use a nickname if you prefer"
                  />
                </div>
              </div>
            )}
          </StepShell>
        )}

        {step === 4 && (
          <StepShell
            title="Pick your anti-charity"
            hint="Not used in a free sprint. If you ever upgrade to Brutal Mode and do not finish, your deposit goes here. Pick something that genuinely motivates you not to give them money."
          >
            <Select
              value={state.antiCharityId ?? undefined}
              onValueChange={(value) => update({ antiCharityId: value })}
            >
              <SelectTrigger>
                <SelectValue placeholder="Choose an organisation" />
              </SelectTrigger>
              <SelectContent>
                {antiCharities.map((charity) => (
                  <SelectItem key={charity.id} value={charity.id}>
                    {charity.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {selectedCharity && (
              <p className="mt-4 text-[0.875rem] leading-relaxed text-muted-foreground">
                {selectedCharity.description}
              </p>
            )}

            <p className="mt-6 text-[0.8125rem] leading-relaxed text-muted-foreground">
              We ask now so that upgrading later is one click instead of another form. Nothing is
              charged, and no money moves in a free sprint.
            </p>
          </StepShell>
        )}

        {step === 5 && (
          <StepShell
            title="Review your sprint"
            hint="Next, tailor your tasks to your skills and budget."
          >
            <dl className="divide-y divide-border rounded-xl border border-border">
              <ReviewRow
                label="Commitment"
                onEdit={visible.includes(1) ? () => goTo(1) : undefined}
              >
                {state.commitment}
              </ReviewRow>
              <ReviewRow label="Check-ins" onEdit={() => goTo(2)}>
                {state.scheduleType === 'DAILY'
                  ? 'Every day'
                  : state.scheduleType === 'WEEKDAY'
                    ? 'Weekdays'
                    : state.customDays.map((d) => DAY_NAMES[d]).join(', ') || 'No days picked'}
                {' · '}
                {formatMinuteLabel(state.checkinMinute)} {state.timezone.replace(/_/g, ' ')}
              </ReviewRow>
              <ReviewRow label="Visibility" onEdit={() => goTo(3)}>
                {state.intensityLevel === 'PRIVATE'
                  ? 'Private · Only you'
                  : state.intensityLevel === 'ACCOUNTABLE'
                    ? `Accountable · ${state.partnerEmail || 'one person'} can see your progress`
                    : `Public Wall if you stop early · ${state.displayName || 'your display name'}`}
              </ReviewRow>
              {state.targetDays !== null && (
                <ReviewRow label="Deadline">
                  {state.targetDays} days from your first check-in
                </ReviewRow>
              )}
            </dl>

            <div className="mt-8">
              <Button size="lg" onClick={launch} disabled={launching}>
                {launching ? 'Starting…' : 'Launch my sprint'}
              </Button>
              <p className="mt-3.5 text-[0.8125rem] text-muted-foreground">
                Day 1 opens when your plan is ready. Future tasks open at{' '}
                {formatMinuteLabel(state.checkinMinute)} on your scheduled days.
              </p>
            </div>
          </StepShell>
        )}
      </div>

      {error && (
        <p className="mt-6 text-[0.8125rem] text-destructive" role="alert">
          {error}
        </p>
      )}

      {!isLast && (
        <div className="mt-10 flex items-center justify-between">
          {previous !== null ? (
            <Button variant="quiet" onClick={() => goTo(previous)}>
              <ArrowLeft />
              Back
            </Button>
          ) : (
            <span />
          )}
          <Button onClick={next}>
            Next
            <ArrowRight />
          </Button>
        </div>
      )}

      <div role="status" className="mt-4 min-h-6 text-sm text-muted-foreground">
        {saving ? (
          'Saving…'
        ) : saveFailed && !launching ? (
          <>
            Draft not saved.{' '}
            <button type="button" className="link" onClick={() => persist(state, step)}>
              Retry save
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}

function StepIndicator({
  step,
  visible,
  onSelect,
}: {
  step: number;
  visible: number[];
  onSelect: (n: number) => void;
}) {
  const position = visible.indexOf(step);

  return (
    <ol className="flex flex-wrap items-center gap-x-2 gap-y-2">
      {visible.map((n, index) => {
        const label = STEP_TITLES[n]!;
        const done = index < position;
        const current = n === step;
        return (
          <li key={label} className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onSelect(n)}
              disabled={!done}
              aria-current={current ? 'step' : undefined}
              aria-label={`Step ${index + 1} of ${visible.length}, ${label}`}
              className={cn(
                'flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full sm:pl-1 sm:pr-3 text-[0.8125rem] transition-colors',
                done && 'text-muted-foreground hover:text-foreground',
                current && 'text-foreground',
                !done && !current && 'text-muted-foreground',
              )}
            >
              <span
                className={cn(
                  'flex size-8 items-center justify-center rounded-full border text-[0.6875rem] tabular-nums',
                  current && 'border-primary bg-primary text-primary-foreground',
                  done && 'border-primary/40 bg-primary/10 text-primary',
                  !done && !current && 'border-border',
                )}
              >
                {done ? <Check className="h-3 w-3" strokeWidth={3} /> : index + 1}
              </span>
              <span className="hidden sm:inline">{label}</span>
            </button>
            {index < visible.length - 1 && <span className="h-px w-4 bg-border" aria-hidden />}
          </li>
        );
      })}
    </ol>
  );
}

function StepShell({
  title,
  hint,
  children,
}: {
  title: string;
  hint: string;
  children: React.ReactNode;
}) {
  return (
    <section>
      <h1
        id="setup-heading"
        tabIndex={-1}
        className="display text-[clamp(1.75rem,5vw,2.25rem)] leading-tight"
      >
        {title}
      </h1>
      <p className="mt-2.5 max-w-[38rem] text-[0.9375rem] leading-relaxed text-muted-foreground">
        {hint}
      </p>
      <div className="mt-7">{children}</div>
    </section>
  );
}

function ReviewRow({
  label,
  children,
  onEdit,
}: {
  label: string;
  children: React.ReactNode;
  /** Omitted for rows that were settled in onboarding and are not editable here. */
  onEdit?: () => void;
}) {
  return (
    <div className="p-4">
      <dt className="flex items-center justify-between gap-3">
        <span className="text-xs uppercase tracking-[0.08em] text-muted-foreground">{label}</span>
        {onEdit && (
          <button
            type="button"
            onClick={onEdit}
            aria-label={`Edit ${label}`}
            className="min-h-11 px-2 text-sm text-primary underline underline-offset-4"
          >
            Edit
          </button>
        )}
      </dt>
      <dd className="mt-1 text-[0.9375rem] leading-relaxed">{children}</dd>
    </div>
  );
}
