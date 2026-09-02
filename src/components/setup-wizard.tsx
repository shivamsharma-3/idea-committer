'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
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
    visible.includes(draft.setupStep) ? draft.setupStep : visible[0]!,
  );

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
      if (supported?.length) return supported;
    } catch {
      /* older runtime */
    }
    return [state.timezone, 'UTC'].filter((v, i, a) => a.indexOf(v) === i);
  }, [state.timezone]);

  // Autosave. Debounced so typing a commitment is not one request per keystroke.
  const saveTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  // First visit: adopt the browser's timezone rather than making them find it
  // in a list of six hundred. They can still change it on step 2.
  React.useEffect(() => {
    if (draft.timezone !== 'UTC') return;
    try {
      const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (detected && detected !== 'UTC') {
        setState((prev) => ({ ...prev, timezone: detected }));
        void fetch('/api/l2/sprint/draft', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ timezone: detected }),
        });
      }
    } catch {
      /* keep UTC */
    }
  }, [draft.timezone]);

  const persist = React.useCallback(
    (patch: Partial<WizardDraft>, atStep: number) => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(async () => {
        setSaving(true);
        try {
          await fetch('/api/l2/sprint/draft', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ ...patch, setupStep: atStep }),
          });
        } catch {
          // A failed autosave is recoverable: the wizard still holds state, and
          // the next save or the launch call carries everything.
        } finally {
          setSaving(false);
        }
      }, 600);
    },
    [],
  );

  function update(patch: Partial<WizardDraft>) {
    const next = { ...state, ...patch };
    setState(next);
    persist(patch, step);
  }

  function goTo(next: number) {
    /*
     * Snap to a step that is actually shown.
     *
     * Callers ask for a step by its stable number - the Commitment row on the
     * review screen asks for 1 - and some of those numbers are skipped for
     * some people. Clamping to 1..5 instead would have navigated somebody
     * arriving from onboarding to a screen that renders nothing at all.
     */
    const target = visible.includes(next)
      ? next
      : (visible.find((n) => n >= next) ?? visible[visible.length - 1]!);
    setStep(target);
    setError(null);
    persist({}, target);
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function validateStep(current: number): string | null {
    if (current === 1) {
      const length = state.commitment.trim().length;
      if (length < 20) return 'Be a little more specific — at least 20 characters.';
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
        setError(problem);
        goTo(i);
        return;
      }
    }

    setLaunching(true);
    setError(null);
    try {
      const response = await fetch('/api/l2/sprint/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          commitment: state.commitment.trim(),
          scheduleType: state.scheduleType,
          customDays: state.customDays,
          timezone: state.timezone,
          checkinMinute: state.checkinMinute,
          intensityLevel: state.intensityLevel,
          displayName: state.displayName.trim() || undefined,
          antiCharityId: state.antiCharityId ?? undefined,
          partnerEmail:
            state.intensityLevel === 'ACCOUNTABLE'
              ? state.partnerEmail.trim().toLowerCase()
              : undefined,
        }),
      });
      const data = await response.json();
      if (!response.ok) {
        setError(data.message ?? 'We could not start the sprint. Try again in a moment.');
        setLaunching(false);
        return;
      }
      router.push('/dashboard?launched=1');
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
        onSelect={(n) => visible.indexOf(n) < position && goTo(n)}
      />

      <AnimatePresence mode="wait">
        <motion.div
          key={step}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.22, ease: 'easeOut' }}
          className="mt-10"
        >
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
                autoFocus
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
                <span className="text-xs tabular-nums text-muted-foreground/60">
                  {state.commitment.trim().length}/300
                </span>
              </div>

              <AnimatePresence>
                {suggestion && (
                  <motion.div
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="mt-4 rounded-lg border border-border bg-muted/50 p-4"
                  >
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
                  </motion.div>
                )}
              </AnimatePresence>
            </StepShell>
          )}

          {step === 2 && (
            <StepShell
              title="When should the check-in arrive?"
              hint="One task a day, by email, at a time you pick. The whole task is in the email — you only open the site to submit proof."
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

              <AnimatePresence>
                {state.scheduleType === 'CUSTOM' && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className="overflow-hidden"
                  >
                    <div className="flex gap-1.5 pt-5">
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
                              'h-10 w-10 rounded-full border text-[0.8125rem] transition-colors',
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
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="mt-8 grid gap-5 sm:grid-cols-2">
                <div>
                  <Label className="mb-2 block">Time</Label>
                  <Select
                    value={String(state.checkinMinute)}
                    onValueChange={(value) => update({ checkinMinute: Number(value) })}
                  >
                    <SelectTrigger>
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
                  <Label className="mb-2 block">Timezone</Label>
                  <Select
                    value={state.timezone}
                    onValueChange={(value) => update({ timezone: value })}
                  >
                    <SelectTrigger>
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
              title="Who sees your check-ins?"
              hint="This is set before you start and cannot be changed once the sprint is running."
            >
              <div className="grid gap-2.5">
                <OptionCard
                  selected={state.intensityLevel === 'PRIVATE'}
                  onClick={() => update({ intensityLevel: 'PRIVATE' })}
                  title="Private"
                  badge="Default"
                  body="Only you. Your check-ins and your coach's replies are never shown to anyone else."
                />
                <OptionCard
                  selected={state.intensityLevel === 'ACCOUNTABLE'}
                  onClick={() => update({ intensityLevel: 'ACCOUNTABLE' })}
                  title="Accountable"
                  body="One person you name gets a link showing which day you are on, how much is done, and how many days you missed. They never see the plan, your proof, or anything you write."
                />
                <OptionCard
                  selected={state.intensityLevel === 'PUBLIC'}
                  onClick={() => update({ intensityLevel: 'PUBLIC' })}
                  title="Public"
                  body="Posted to a page on this site that anyone can read. Nothing is posted to social media unless you do it yourself."
                />
              </div>

              <AnimatePresence>
                {state.intensityLevel === 'ACCOUNTABLE' && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className="overflow-hidden"
                  >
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
                        They get one invite and a read-only link. We never email them again
                        unless you finish or stop, and they cannot message you through us.
                      </p>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              <AnimatePresence>
                {state.intensityLevel === 'PUBLIC' && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className="overflow-hidden"
                  >
                    <div className="pt-5">
                      <Label htmlFor="displayName" className="mb-2 block">
                        Display name
                      </Label>
                      <Input
                        id="displayName"
                        value={state.displayName}
                        onChange={(e) => update({ displayName: e.target.value.slice(0, 60) })}
                        placeholder="How you want to be shown"
                      />
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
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

              <p className="mt-6 text-[0.8125rem] leading-relaxed text-muted-foreground/80">
                We ask now so that upgrading later is one click instead of another form. Nothing is
                charged, and no money moves in a free sprint.
              </p>
            </StepShell>
          )}

          {step === 5 && (
            <StepShell
              title="Everything look right?"
              hint="You cannot change your commitment or who sees it after you start."
            >
              <dl className="divide-y divide-border rounded-xl border border-border">
                <ReviewRow label="Commitment" onEdit={() => goTo(1)}>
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
                    ? 'Private — only you'
                    : state.intensityLevel === 'ACCOUNTABLE'
                      ? `Accountable — ${state.partnerEmail || 'one person'} can see your progress`
                      : `Public — as ${state.displayName || 'your display name'}`}
                </ReviewRow>
                {state.targetDays !== null && (
                  <ReviewRow label="Deadline">{state.targetDays} days from your first check-in</ReviewRow>
                )}
              </dl>

              <div className="mt-8">
                <Button size="lg" onClick={launch} disabled={launching}>
                  {launching ? 'Starting…' : 'Launch my sprint'}
                </Button>
                <p className="mt-3.5 text-[0.8125rem] text-muted-foreground">
                  Day 1 begins now. Your first check-in arrives at{' '}
                  {formatMinuteLabel(state.checkinMinute)} tomorrow.
                </p>
              </div>
            </StepShell>
          )}
        </motion.div>
      </AnimatePresence>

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

      <p
        className={cn(
          'mt-8 text-[0.75rem] transition-opacity',
          saving ? 'text-muted-foreground opacity-100' : 'text-muted-foreground/0 opacity-0',
        )}
        aria-live="polite"
      >
        Saving…
      </p>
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
              className={cn(
                'flex items-center gap-2 rounded-full py-1 pl-1 pr-3 text-[0.8125rem] transition-colors',
                done && 'text-muted-foreground hover:text-foreground',
                current && 'text-foreground',
                !done && !current && 'text-muted-foreground/45',
              )}
            >
              <span
                className={cn(
                  'flex h-[22px] w-[22px] items-center justify-center rounded-full border text-[0.6875rem] tabular-nums',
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
      <h2 className="display text-[1.5rem] leading-snug">{title}</h2>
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
    <div className="flex items-start justify-between gap-6 p-4">
      <div className="min-w-0">
        <dt className="text-[0.75rem] uppercase tracking-[0.08em] text-muted-foreground">
          {label}
        </dt>
        <dd className="mt-1 text-[0.9375rem] leading-relaxed">{children}</dd>
      </div>
      {onEdit && (
        <button
          type="button"
          onClick={onEdit}
          className="shrink-0 text-[0.8125rem] text-muted-foreground underline decoration-border underline-offset-4 transition-colors hover:text-foreground"
        >
          Edit
        </button>
      )}
    </div>
  );
}
