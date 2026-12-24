'use client';

import * as React from 'react';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import type { Suggestion } from '@/lib/acquire/experiments';
import { cn } from '@/lib/utils';

/**
 * One change, one number, one week.
 *
 * The form is pre-filled from the funnel's bottleneck, and the target is
 * editable but must be set before the week starts. That ordering is the whole
 * mechanism: a number written down in advance can turn out to be wrong, and a
 * number filled in afterwards always matches what happened.
 */

type Experiment = {
  id: string;
  hypothesis: string;
  metric: string;
  target: number;
  actual: number | null;
  verdict: string;
  nextChange: string | null;
  endsAt: string | null;
  closedAt: string | null;
};

const VERDICT_LABEL: Record<string, string> = {
  RUNNING: 'Running',
  WORKED: 'Worked',
  FAILED: 'Did not work',
  INCONCLUSIVE: 'Too small to read',
};

export function ExperimentPanel({
  running,
  past,
  suggestion,
}: {
  running: Experiment | null;
  past: Experiment[];
  suggestion: Suggestion;
}) {
  const [current, setCurrent] = React.useState<Experiment | null>(running);
  const [history, setHistory] = React.useState<Experiment[]>(past);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // Start form
  const [hypothesis, setHypothesis] = React.useState(suggestion.hypothesis);
  const [metric, setMetric] = React.useState(suggestion.metric);
  const [target, setTarget] = React.useState(String(suggestion.target));

  // Close form
  const [actual, setActual] = React.useState('');
  const [sample, setSample] = React.useState('');
  const [nextChange, setNextChange] = React.useState('');
  const [reading, setReading] = React.useState<{ headline: string; detail: string } | null>(null);

  async function start() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch('/api/acquire/experiments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hypothesis: hypothesis.trim(),
          metric: metric.trim(),
          target: Number(target) || 0,
          days: 7,
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        setError(body?.message ?? 'That did not start. Try again.');
        return;
      }
      setCurrent(body.experiment);
    } catch {
      setError('The network dropped. Nothing was lost, so try again.');
    } finally {
      setBusy(false);
    }
  }

  async function close() {
    if (busy || !current) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch('/api/acquire/experiments', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: current.id,
          actual: Number(actual) || 0,
          sample: sample.trim() === '' ? null : Number(sample),
          nextChange: nextChange.trim(),
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        setError(body?.message ?? 'That did not close. Try again.');
        return;
      }
      setHistory((prev) => [body.experiment, ...prev]);
      setCurrent(null);
      setReading(body.reading);
      setActual('');
      setSample('');
      setNextChange('');
    } catch {
      setError('The network dropped. Nothing was lost, so try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section>
      <p className="eyebrow">This week&rsquo;s test</p>
      <h2 className="display-lower mt-3 text-[1.375rem]">One change, one number.</h2>

      {reading && (
        <div className="mt-5 max-w-[62ch] border-l-2 border-primary bg-primary/[0.05] px-5 py-4">
          <p className="text-[1.0625rem] leading-relaxed">{reading.headline}</p>
          <p className="mt-2 text-[0.9375rem] leading-relaxed text-muted-foreground">
            {reading.detail}
          </p>
        </div>
      )}

      {error && (
        <p className="mt-5 max-w-[62ch] border-l-2 border-clay bg-clay/[0.06] px-5 py-3 text-[0.875rem] leading-relaxed">
          {error}
        </p>
      )}

      {current ? (
        /* ---- Close the running one -------------------------------------- */
        <div className="mt-5 surface p-5">
          <p className="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-muted-foreground">
            Running
          </p>
          <p className="mt-2 text-[1.0625rem] leading-relaxed">{current.hypothesis}</p>
          <p className="mt-2 text-[0.875rem] text-muted-foreground">
            {current.metric} · target{' '}
            <span className="stat tabular-nums text-foreground">{current.target}</span>
            {current.endsAt && ` · ends ${formatDay(current.endsAt)}`}
          </p>

          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="x-actual"
                className="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-muted-foreground"
              >
                What actually happened
              </label>
              <Input
                id="x-actual"
                type="number"
                min={0}
                value={actual}
                onChange={(e) => setActual(e.target.value)}
                className="mt-1.5 stat tabular-nums"
              />
            </div>
            <div>
              <label
                htmlFor="x-sample"
                className="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-muted-foreground"
              >
                Out of how many
              </label>
              <Input
                id="x-sample"
                type="number"
                min={0}
                value={sample}
                onChange={(e) => setSample(e.target.value)}
                placeholder="optional"
                className="mt-1.5 stat tabular-nums"
              />
              <p className="mt-1 text-[0.75rem] leading-snug text-muted-foreground">
                Lets it tell you when the result is too small to mean anything.
              </p>
            </div>
          </div>

          <div className="mt-3">
            <label
              htmlFor="x-next"
              className="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-muted-foreground"
            >
              What you will change because of it
            </label>
            <Textarea
              id="x-next"
              value={nextChange}
              onChange={(e) => setNextChange(e.target.value)}
              rows={2}
              maxLength={400}
              className="mt-1.5"
              placeholder="Required. A result nobody acts on was not worth the week."
            />
          </div>

          <div className="mt-4">
            <Button
              onClick={close}
              disabled={busy || actual.trim() === '' || nextChange.trim().length < 3}
            >
              <span className="cta-fill" aria-hidden />
              <span data-label>Close it</span>
              <ArrowRight className="size-4" data-arrow />
            </Button>
          </div>
        </div>
      ) : (
        /* ---- Start a new one -------------------------------------------- */
        <div className="mt-5 surface p-5">
          <p className="max-w-[62ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
            {suggestion.because}
          </p>

          <div className="mt-5">
            <label
              htmlFor="x-hyp"
              className="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-muted-foreground"
            >
              What you think will happen
            </label>
            <Textarea
              id="x-hyp"
              value={hypothesis}
              onChange={(e) => setHypothesis(e.target.value)}
              rows={2}
              maxLength={400}
              className="mt-1.5 text-[1rem] leading-relaxed"
            />
          </div>

          <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_8rem]">
            <div>
              <label
                htmlFor="x-metric"
                className="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-muted-foreground"
              >
                What you are counting
              </label>
              <Input
                id="x-metric"
                value={metric}
                onChange={(e) => setMetric(e.target.value)}
                maxLength={160}
                className="mt-1.5"
              />
            </div>
            <div>
              <label
                htmlFor="x-target"
                className="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-muted-foreground"
              >
                Target
              </label>
              <Input
                id="x-target"
                type="number"
                min={0}
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                className="mt-1.5 stat tabular-nums"
              />
            </div>
          </div>

          <p className="mt-4 max-w-[62ch] text-[0.8125rem] leading-relaxed text-muted-foreground">
            Choose the result that would make this change worth keeping.
          </p>

          <div className="mt-4">
            <Button onClick={start} disabled={busy || hypothesis.trim().length < 10}>
              <span className="cta-fill" aria-hidden />
              <span data-label>Start experiment</span>
              <ArrowRight className="size-4" data-arrow />
            </Button>
          </div>
        </div>
      )}

      {/* ---- What has been tried ------------------------------------------ */}
      {history.length > 0 && (
        <details className="mt-5">
          <summary className="cursor-pointer text-[0.875rem] text-muted-foreground hover:text-foreground">
            What you have already tried ({history.length})
          </summary>
          <ul className="mt-3 space-y-2">
            {history.map((item) => (
              <li key={item.id} className="border-b border-border/60 py-2.5">
                <div className="flex flex-wrap items-baseline gap-x-3">
                  <span className="text-[0.9375rem]">{item.hypothesis}</span>
                  <span
                    className={cn(
                      'ml-auto shrink-0 font-mono text-[0.625rem] uppercase tracking-[0.14em]',
                      item.verdict === 'WORKED' ? 'text-moss' : 'text-muted-foreground',
                    )}
                  >
                    {VERDICT_LABEL[item.verdict] ?? item.verdict}
                  </span>
                </div>
                <p className="mt-1 text-[0.8125rem] text-muted-foreground">
                  <span className="stat tabular-nums">{item.actual ?? 0}</span> against a target of{' '}
                  <span className="stat tabular-nums">{item.target}</span>
                  {item.nextChange && ` · then: ${item.nextChange}`}
                </p>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

/*
 * Formatted from UTC parts rather than with toLocaleDateString().
 *
 * This component is server-rendered and then hydrated, and the bare locale
 * formatter reads the host's locale and timezone - Node's on the server, the
 * browser's on the client. They disagree, React finds different text in the
 * two passes, and the whole subtree is thrown away and re-rendered on the
 * client. Fixed parts render identically on both sides.
 */
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatDay(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`;
}
