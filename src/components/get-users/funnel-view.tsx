'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { diagnoseFunnel, invalidStage, type Funnel } from '@/lib/acquire/funnel';

const example = {
  found: 80,
  contacted: 50,
  replied: 4,
  conversations: 3,
  trials: 2,
  active: 1,
  paying: 0,
};

export function FunnelView({
  campaignId,
  initial,
  tracked,
}: {
  campaignId?: string;
  initial: Funnel;
  tracked: Funnel;
}) {
  const router = useRouter();
  const [saved, setSaved] = useState(initial);
  const [manual, setManual] = useState(initial);
  const usePeople = tracked.found > 0 && tracked.found >= saved.found;
  const [people, setPeople] = useState(usePeople);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const counts = people ? tracked : manual;
  const problem = invalidStage(counts);
  const { stages, headline, action, bottleneck, detail } = diagnoseFunnel(counts);
  const dirty = stages.some(({ key }) => manual[key] !== saved[key]);
  function change(value: Funnel) {
    setManual(value);
    setFeedback('');
  }
  async function save() {
    setBusy(true);
    try {
      const response = await fetch('/api/acquire/funnel', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ campaignId, ...manual }),
      });
      const body = await response.json();
      if (!response.ok) {
        setFeedback(body.message);
        return;
      }
      setSaved(manual);
      setFeedback('Counts saved.');
      router.refresh();
    } catch {
      setFeedback('Could not save. Check your connection and retry.');
    } finally {
      setBusy(false);
    }
  }
  const target =
    bottleneck === 'replied' || bottleneck === 'conversations' || bottleneck === 'trials'
      ? 'messaging'
      : 'people';
  return (
    <div className={campaignId ? '' : 'pt-5'}>
      {!campaignId && (
        <Link href="/get-users" className="link text-sm">
          Back to Get users
        </Link>
      )}
      <p className="eyebrow mt-6">Conversion funnel</p>
      <h1 className="display mt-3 text-4xl sm:text-5xl">Where do people drop off?</h1>
      <p className="mt-3 max-w-[68ch] text-muted-foreground">
        Count the same group at each step. Include everyone who reached that point, even if they
        moved on. Each percentage compares two consecutive steps.
      </p>
      <div className="mt-7 grid items-start gap-6 lg:grid-cols-[1.35fr_1fr]">
        <div className="min-w-0 rounded-2xl border bg-card p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {campaignId ? (
              <div className="flex rounded-lg bg-muted p-1">
                {['Manual counts', 'People list'].map((title, i) => (
                  <button
                    key={title}
                    disabled={busy}
                    aria-pressed={people === !!i}
                    onClick={() => setPeople(!!i)}
                    className="rounded-md px-3 py-2 text-sm font-medium aria-pressed:bg-card aria-pressed:shadow-sm"
                  >
                    {title}
                  </button>
                ))}
              </div>
            ) : (
              <>
                <Button variant="outline" size="sm" onClick={() => change(example)}>
                  Try example
                </Button>
                <Button size="sm" variant="quiet" onClick={() => change(initial)}>
                  Clear
                </Button>
              </>
            )}
          </div>
          <div className="mt-4 divide-y">
            {stages.map(({ key, label, value, rate }) => (
              <label
                key={key}
                className="grid grid-cols-[1fr_auto_3rem] items-center gap-2 py-3 text-sm sm:gap-5"
              >
                <span>
                  {label}
                  <span className="mt-1 block h-1.5 overflow-hidden rounded bg-muted">
                    <span
                      className="block h-full rounded bg-primary"
                      style={{
                        width:
                          counts.found && value > 0
                            ? Math.min(100, (value / counts.found) * 100) + '%'
                            : 0,
                      }}
                    />
                  </span>
                </span>
                <input
                  aria-label={label}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={10000000}
                  readOnly={people}
                  disabled={busy}
                  aria-invalid={problem?.key === key}
                  className="stat w-[5rem] rounded-md border bg-background px-1 py-2 text-right read-only:border-transparent read-only:bg-transparent aria-invalid:border-destructive sm:w-28 sm:px-2"
                  placeholder="0"
                  value={Number.isFinite(value) && value !== 0 ? value : ''}
                  onChange={(e) => change({ ...manual, [key]: Number(e.target.value) })}
                />
                <span className="stat text-right text-xs text-muted-foreground">
                  {problem || rate === null ? '—' : Math.round(rate * 100) + '%'}
                </span>
              </label>
            ))}
          </div>
          {problem && (
            <p role="alert" className="mt-2 text-sm text-destructive">
              {problem.message}
            </p>
          )}
          {campaignId ? (
            <div className="mt-4 border-t pt-4">
              {people ? (
                <Link className="link text-sm" href="/get-users/people">
                  Update the people list
                </Link>
              ) : (
                <div className="flex flex-wrap items-center gap-3">
                  <Button disabled={!dirty || !!problem || busy} onClick={save}>
                    {busy ? 'Saving…' : 'Save counts'}
                  </Button>
                  <Button disabled={!dirty || busy} variant="quiet" onClick={() => change(saved)}>
                    Reset
                  </Button>
                  <p className="text-sm" role="status">
                    {feedback}
                  </p>
                </div>
              )}
              <p className="mt-3 text-sm text-muted-foreground">
                Overview uses {usePeople ? 'your people list' : 'saved manual counts'}. The larger
                group wins, with ties going to the people list.
              </p>
            </div>
          ) : (
            <p className="mt-3 text-sm text-muted-foreground">
              This calculator resets when you leave. Start a campaign to save counts.
            </p>
          )}
        </div>
        <aside
          className="rounded-2xl border border-primary/20 bg-primary/[.055] p-6"
          aria-live="polite"
        >
          <p className="eyebrow">{problem ? 'Check your counts' : 'What to try next'}</p>
          {problem ? (
            <p className="mt-4">{problem.message}</p>
          ) : (
            <>
              <h2 className="display mt-4 text-3xl leading-tight">{headline}</h2>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{detail}</p>
              <p className="mt-5 border-t pt-5 font-medium">{action}</p>
              <p className="mt-3 text-xs text-muted-foreground">
                A suggestion based on your numbers. Test it with your audience.
              </p>
            </>
          )}
          <Link
            className="link mt-6 inline-flex items-center gap-2 text-sm"
            href={campaignId ? '/get-users/' + target : '/get-users?start=1'}
          >
            {campaignId ? (target === 'people' ? 'View people' : 'Write a draft') : 'Build my plan'}{' '}
            <ArrowRight size={15} />
          </Link>
        </aside>
      </div>
    </div>
  );
}
