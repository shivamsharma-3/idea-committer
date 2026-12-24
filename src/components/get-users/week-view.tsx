'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowRight, Lock, CheckCircle2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Hourglass } from '@/components/ui/loader';
import { useRouter } from 'next/navigation';
import { reviewEvidence } from '@/lib/acquire/evidence';
import { readWeekDraft, storeWeekDraft, clearWeekDraft } from '@/lib/week-draft';
import { estimate } from '@/lib/task-display';

/**
 * The week, and what closes each day of it.
 *
 * Locked days are shown rather than hidden. Somebody deciding whether to start
 * needs to see the shape of the commitment, and a plan that reveals itself one
 * day at a time reads as a trick; what is withheld is the ability to tick day
 * four off before day one is proved, not the knowledge that day four exists.
 */

export type WeekDay = {
  id: string;
  dayNumber: number;
  title: string;
  description: string;
  deliverable: string;
  whyThisTask: string | null;
  channel: string | null;
  proofKind: 'REPO' | 'URL' | 'VIDEO' | 'DOCUMENT' | 'HUMAN';
  checks: unknown;
  estimatedHours: number;
  status: string;
  proofContent: string | null;
  proofReviewNote: string | null;
};

type Resources = { links: string[]; funnel: import('@/lib/acquire/funnel').Funnel };
export function WeekView({
  campaignId,
  initial,
  firstGoal,
  links,
  funnel,
}: Resources & { campaignId: string; initial: WeekDay[]; firstGoal: string | null }) {
  const router = useRouter();
  const [days, setDays] = React.useState(initial);
  const [pace, setPace] = React.useState<'short' | 'full'>('short');
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const [feedback, setFeedback] = React.useState('');
  const current = days.find((d) => d.status === 'UNLOCKED');
  const done = days.filter((d) => d.status === 'COMPLETED').length;
  const heading = React.useRef<HTMLHeadingElement>(null);
  async function submit(content?: string, confirmed = false) {
    if (busy) return;
    setBusy(true);
    setError('');
    setFeedback('');
    try {
      const response = await fetch(current ? '/api/acquire/proof' : '/api/acquire/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: current
          ? JSON.stringify({ taskId: current.id, content, confirmed })
          : JSON.stringify({ campaignId, pace }),
      });
      const body = await response.json();
      if (!response.ok) {
        setError(body.message || 'Unable to save. Your draft is still here.');
        return;
      }
      if (current) {
        clearWeekDraft(current.id);
        setDays(
          days.map((d) =>
            d.id === current.id
              ? {
                  ...d,
                  status: 'COMPLETED',
                  proofContent: content ?? null,
                  proofReviewNote: body.note,
                }
              : d.dayNumber === current.dayNumber + 1
                ? { ...d, status: 'UNLOCKED' }
                : d,
          ),
        );
        setFeedback(`Day ${current.dayNumber} complete. ${body.note}`);
      } else setDays(body.days);
      router.refresh();
      requestAnimationFrame(() => heading.current?.focus());
    } catch {
      setError('Could not confirm the save. Check your connection and retry.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <p className="eyebrow">Seven-day plan</p>
      <h1
        ref={heading}
        tabIndex={-1}
        className="display mt-3 scroll-mt-24 text-4xl focus:outline-none sm:text-5xl"
      >
        {!days.length
          ? 'Plan your first week'
          : done === days.length
            ? 'Week complete'
            : `${done} of ${days.length} days complete`}
      </h1>
      {firstGoal && <p className="mt-3 max-w-[64ch] text-muted-foreground">{firstGoal}</p>}
      <p role="status" className="mt-4 text-sm text-primary">
        {feedback}
      </p>
      {!days.length ? (
        <section className="mt-6 max-w-2xl rounded-2xl border bg-card p-6">
          <fieldset disabled={busy}>
            <legend className="display text-2xl">Choose your pace</legend>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {(['short', 'full'] as const).map((option) => (
                <label
                  key={option}
                  className={`flex items-center gap-3 rounded-xl border p-4 cursor-pointer ${option === pace ? 'border-primary bg-primary/5' : ''}`}
                >
                  <input
                    type="radio"
                    name="weekly-pace"
                    checked={pace === option}
                    onChange={() => setPace(option)}
                    className="size-4 accent-primary"
                  />
                  <span className="text-sm">
                    <strong>{option === 'short' ? '30 min a day' : 'Full plan'}</strong>
                    <span className="block text-muted-foreground">
                      {option === 'short' ? 'Start with 5 people' : 'More outreach, longer tasks'}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <p className="my-4 text-sm leading-relaxed text-muted-foreground">
            Save links or notes to unlock each day. You confirm private work yourself.
          </p>
          <Button disabled={busy} onClick={() => submit()}>
            {busy ? (
              <>
                <Hourglass size={16} /> Building your week…
              </>
            ) : (
              <>
                Create my plan <ArrowRight data-arrow />
              </>
            )}
          </Button>
          {error && (
            <p role="alert" className="mt-3 text-destructive">
              {error}
            </p>
          )}
        </section>
      ) : (
        <div className="mt-6 grid items-start gap-6 lg:grid-cols-[1.55fr_1fr]">
          {current ? (
            <Day
              links={links}
              funnel={funnel}
              key={current.id}
              day={current}
              busy={busy}
              error={error}
              submit={submit}
            />
          ) : (
            <div className="rounded-2xl border bg-card p-6">
              <h2 className="display text-3xl">What did you learn?</h2>
              <p className="my-4">Review your replies and choose one change for your next group.</p>
              <Button asChild>
                <Link href="/get-users/funnel">
                  Review funnel <ArrowRight />
                </Link>
              </Button>
            </div>
          )}
          <aside className="min-w-0 rounded-2xl border bg-card px-5 py-2">
            <h2 className="eyebrow py-4">Your week</h2>
            {days.map((day) => (
              <details
                key={day.id}
                className="group border-t py-4 text-sm [overflow-wrap:anywhere]"
              >
                <summary className="flex cursor-pointer items-start gap-3 hover:text-primary">
                  <span className="stat shrink-0 text-muted-foreground">0{day.dayNumber}</span>
                  <span className="flex-1 font-medium">
                    {day.title}
                    <span className="mt-1 block text-xs font-normal text-muted-foreground">
                      {day.status === 'COMPLETED'
                        ? 'View proof'
                        : day.status === 'UNLOCKED'
                          ? 'Current day'
                          : 'Preview'}{' '}
                      · {estimate(day.estimatedHours)}
                    </span>
                  </span>
                  {day.status === 'COMPLETED' ? (
                    <CheckCircle2 size={17} className="text-primary" />
                  ) : day.status === 'LOCKED' ? (
                    <Lock size={15} className="text-muted-foreground" />
                  ) : (
                    <ArrowRight size={17} className="text-primary" />
                  )}
                </summary>
                <p className="mt-3 leading-relaxed">{day.description}</p>
                <p className="mt-2 text-muted-foreground">{day.deliverable}</p>
                {day.status === 'COMPLETED' && (
                  <>
                    <p className="my-3 text-primary">{day.proofReviewNote}</p>
                    <p className="max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-muted p-3">
                      {day.proofContent}
                    </p>
                  </>
                )}
              </details>
            ))}
          </aside>
        </div>
      )}
    </>
  );
}

function Day({
  links,
  funnel,
  day,
  busy,
  error,
  submit,
}: {
  links: string[];
  funnel: Resources['funnel'];
  day: WeekDay;
  busy: boolean;
  error: string;
  submit: (content: string, confirmed: boolean) => void;
}) {
  const [content, setText] = React.useState(day.proofContent ?? '');
  const [draftHint, setDraftHint] = React.useState('');
  React.useEffect(() => {
    const draft = readWeekDraft(day.id);
    if (draft && draft !== day.proofContent) {
      setText(draft);
      setDraftHint('Draft restored in this tab.');
    }
  }, [day.id, day.proofContent]);
  function setContent(value: string) {
    setText(value);
    setConfirmed(false);
    const stored = storeWeekDraft(day.id, value);
    setDraftHint(
      !value
        ? ''
        : stored
          ? 'Draft kept in this tab for 30 minutes.'
          : 'Keep this page open to retain your draft.',
    );
  }
  const [confirmed, setConfirmed] = React.useState(false);
  const { manual, results } = reviewEvidence(day.proofKind, day.checks, content);
  const privateWork = day.proofKind === 'HUMAN';
  const included = new Set(content.split(/\s+/));
  const remaining = [...new Set(links)].filter((link) => !included.has(link));
  const limit = Array.isArray(day.checks)
    ? (day.checks.find((rule) => rule.type === 'min_urls')?.count ?? 20)
    : 20;
  const additions = remaining.slice(0, limit).join('\n');
  const canInsert =
    day.dayNumber === 1 &&
    Array.isArray(day.checks) &&
    day.checks.some((check) => check.type === 'min_urls' || check.type === 'urls_on_host') &&
    additions &&
    content.length + additions.length + 1 <= 24000;
  return (
    <section className="min-w-0 rounded-2xl border bg-card p-5 [overflow-wrap:anywhere] sm:p-8">
      <p className="eyebrow">
        Day {day.dayNumber} · {estimate(day.estimatedHours)}
      </p>
      <h2 className="display mt-4 text-3xl leading-tight sm:text-4xl">{day.title}</h2>
      <p className="mt-4 whitespace-pre-line leading-relaxed">{day.description}</p>
      {day.whyThisTask && (
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer py-2 font-medium text-primary">Why this task?</summary>
          <p className="leading-relaxed text-muted-foreground">{day.whyThisTask}</p>
        </details>
      )}
      <div className="my-4 flex flex-wrap gap-5 text-sm">
        {day.dayNumber === 7 ? (
          <Link href="/get-users/funnel" className="link">
            Check counts
          </Link>
        ) : (
          <>
            <Link href="/get-users/people" className="link">
              Track people
            </Link>
            {day.dayNumber > 1 && (
              <Link href="/get-users/messaging" className="link">
                Write a draft
              </Link>
            )}
          </>
        )}
      </div>
      <form
        className="border-t pt-5"
        onSubmit={(e) => {
          e.preventDefault();
          submit(content, confirmed);
        }}
      >
        <label htmlFor="evidence" className="block font-medium">
          {day.deliverable}
        </label>
        <p className="my-2 text-sm text-muted-foreground">
          {privateWork
            ? 'Keep screenshots private. Summarize what you did without names or contact details.'
            : 'Paste your work below. Links are counted without opening them.'}
        </p>
        {canInsert && (
          <Button
            className="mb-3"
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => setContent([content.trim(), additions].filter(Boolean).join('\n'))}
          >
            Insert saved profile links ({Math.min(limit, remaining.length)})
          </Button>
        )}
        {day.dayNumber === 7 && (
          <p className="my-3 rounded-lg bg-muted p-3 text-sm leading-relaxed">
            From your funnel · {funnel.found} found · {funnel.contacted} contacted ·{' '}
            {funnel.replied} replies · {funnel.conversations} conversations · {funnel.trials} demos
            booked · {funnel.active} tried it · {funnel.paying} paying
          </p>
        )}
        <textarea
          id="evidence"
          required
          maxLength={24000}
          rows={6}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          disabled={busy}
          className="w-full rounded-lg border bg-background p-3 text-sm"
          placeholder={
            privateWork ? 'What did you do and what did you learn?' : 'Paste links or notes here…'
          }
        />
        {draftHint && (
          <p className="mt-2 text-xs text-muted-foreground">
            {draftHint}{' '}
            {content && (
              <button
                type="button"
                disabled={busy}
                className="link py-1"
                onClick={() => setContent('')}
              >
                Clear draft
              </button>
            )}
          </p>
        )}
        <ul aria-live="polite" className="mt-2 flex flex-wrap gap-4 text-sm">
          {results.map(({ passed, text }, i) => (
            <li key={i} className={passed ? 'font-medium text-primary' : 'text-muted-foreground'}>
              {passed ? '✓ ' : ''}
              {text}
            </li>
          ))}
        </ul>
        {manual && (
          <label className="mt-4 flex items-start gap-2 text-sm">
            <input
              className="mt-1"
              type="checkbox"
              checked={confirmed}
              disabled={busy}
              required
              onChange={(e) => setConfirmed(e.target.checked)}
            />
            I checked my work{privateWork ? '' : ' and any links'} myself. This step is
            self-confirmed.
          </label>
        )}
        {error && (
          <p role="alert" className="mt-4 text-sm text-destructive">
            {error}
          </p>
        )}
        <Button
          className="mt-5"
          disabled={
            busy || !content.trim() || results.some((r) => !r.passed) || (manual && !confirmed)
          }
        >
          {busy ? 'Saving…' : 'Complete day ' + day.dayNumber}
          <ArrowRight />
        </Button>
      </form>
    </section>
  );
}
