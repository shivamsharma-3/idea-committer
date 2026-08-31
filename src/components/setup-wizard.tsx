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
  intensityLevel: 'PRIVATE' | 'COHORT' | 'PUBLIC';
  displayName: string;
  antiCharityId: string | null;
  setupStep: number;
};

const STEPS = [
  'Your commitment',
  'Check-in style',
  'Who sees it',
  'Anti-charity',
  'Review',
] as const;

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
  const [step, setStep] = React.useState(Math.min(Math.max(draft.setupStep, 1), 5));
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
    const target = Math.min(Math.max(next, 1), 5);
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
    if (current === 3 && state.intensityLevel === 'PUBLIC' && !state.displayName.trim()) {
      return 'A public sprint needs a display name.';
    }
    if (current === 4 && !state.antiCharityId) {
      return 'Pick one from the list.';
    }
    return null;
  }

  function next() {
    const problem = validateStep(step);
    if (problem) {
      setError(problem);
      return;
    }
    goTo(step + 1);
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
    for (let i = 1; i <= 4; i += 1) {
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
          antiCharityId: state.antiCharityId,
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
      <StepIndicator step={step} onSelect={(n) => n < step && goTo(n)} />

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
              title="What exactly will you have done by Day 30?"
              hint="Be specific. Not “work on my app” but “ship a working prototype with 3 core features”."
            >
              <Textarea
                value={state.commitment}
                onChange={(e) => update({ commitment: e.target.value.slice(0, 300) })}
                placeholder="By Day 30 I will have…"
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
              hint="One question a day, by email, at a time you pick. You can reply straight to it."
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
                  selected={state.intensityLevel === 'COHORT'}
                  onClick={() => update({ intensityLevel: 'COHORT' })}
                  title="Cohort"
                  body="Shared with up to nine other people who start the same week. First names only. They can react, but they cannot comment or give advice."
                />
                <OptionCard
                  selected={state.intensityLevel === 'PUBLIC'}
                  onClick={() => update({ intensityLevel: 'PUBLIC' })}
                  title="Public"
                  body="Posted to a page on this site that anyone can read. Nothing is posted to social media unless you do it yourself."
                />
              </div>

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
                    : state.intensityLevel === 'COHORT'
                      ? 'Cohort — up to nine others who start this week'
                      : `Public — as ${state.displayName || 'your display name'}`}
                </ReviewRow>
                <ReviewRow label="Anti-charity" onEdit={() => goTo(4)}>
                  {selectedCharity?.name ?? 'Not chosen'}
                </ReviewRow>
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

      {step < 5 && (
        <div className="mt-10 flex items-center justify-between">
          {step > 1 ? (
            <Button variant="quiet" onClick={() => goTo(step - 1)}>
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

function StepIndicator({ step, onSelect }: { step: number; onSelect: (n: number) => void }) {
  return (
    <ol className="flex flex-wrap items-center gap-x-2 gap-y-2">
      {STEPS.map((label, index) => {
        const n = index + 1;
        const done = n < step;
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
                {done ? <Check className="h-3 w-3" strokeWidth={3} /> : n}
              </span>
              <span className="hidden sm:inline">{label}</span>
            </button>
            {n < STEPS.length && <span className="h-px w-4 bg-border" aria-hidden />}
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

function OptionCard({
  selected,
  onClick,
  title,
  body,
  badge,
}: {
  selected: boolean;
  onClick: () => void;
  title: string;
  body: string;
  badge?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={cn(
        'rounded-xl border p-4 text-left transition-colors',
        selected
          ? 'border-primary bg-primary/[0.045]'
          : 'border-border hover:border-input hover:bg-muted/40',
      )}
    >
      <span className="flex items-center gap-2">
        <span
          className={cn(
            'flex h-4 w-4 shrink-0 items-center justify-center rounded-full border',
            selected ? 'border-primary' : 'border-input',
          )}
        >
          {selected && <span className="h-2 w-2 rounded-full bg-primary" />}
        </span>
        <span className="text-[0.9375rem] font-medium">{title}</span>
        {badge && (
          <span className="rounded-full bg-muted px-2 py-0.5 text-[0.6875rem] text-muted-foreground">
            {badge}
          </span>
        )}
      </span>
      <span className="mt-1.5 block pl-6 text-[0.875rem] leading-relaxed text-muted-foreground">
        {body}
      </span>
    </button>
  );
}

function ReviewRow({
  label,
  children,
  onEdit,
}: {
  label: string;
  children: React.ReactNode;
  onEdit: () => void;
}) {
  return (
    <div className="flex items-start justify-between gap-6 p-4">
      <div className="min-w-0">
        <dt className="text-[0.75rem] uppercase tracking-[0.08em] text-muted-foreground">
          {label}
        </dt>
        <dd className="mt-1 text-[0.9375rem] leading-relaxed">{children}</dd>
      </div>
      <button
        type="button"
        onClick={onEdit}
        className="shrink-0 text-[0.8125rem] text-muted-foreground underline decoration-border underline-offset-4 transition-colors hover:text-foreground"
      >
        Edit
      </button>
    </div>
  );
}
