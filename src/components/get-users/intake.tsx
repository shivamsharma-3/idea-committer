'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { CampaignPricing, CampaignStage } from '@prisma/client';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { OptionCard } from '@/components/ui/option-card';
import { Hourglass } from '@/components/ui/loader';
import { cn } from '@/lib/utils';
import { Readout, type AcquireResult } from './readout';

/**
 * Eight questions, before any advice.
 *
 * The order is the argument. A marketing tool asks "which channels do you want
 * to use" first, which assumes the answer to every question that actually
 * matters. Nothing here mentions a channel until the system knows what was
 * built, who it is for, and - the most useful answer of the eight - what those
 * people currently do instead. That last one names the real competitor, which
 * is almost never another product.
 *
 * Same shape as begin-flow.tsx, including its scroll-and-focus fix: focus alone
 * does not move the viewport when the next heading is technically on screen, so
 * each step arrived half-scrolled with the header floating mid-page.
 */

const STAGES: Array<{ value: CampaignStage; title: string; body: string }> = [
  { value: CampaignStage.NOT_LAUNCHED, title: 'Nothing launched yet', body: 'It is not usable by anybody else.' },
  { value: CampaignStage.NO_USERS, title: 'Launched, no users', body: 'It works and nobody has used it.' },
  { value: CampaignStage.SOME_USERS, title: 'Some users', body: 'A few people have tried it.' },
  { value: CampaignStage.PAYING, title: 'Paying customers', body: 'Somebody pays for it.' },
  { value: CampaignStage.GROWING, title: 'Growing', body: 'More people arrive each week without you.' },
];

const PRICING: Array<{ value: CampaignPricing; title: string; body: string }> = [
  { value: CampaignPricing.FREE, title: 'Free', body: 'Nobody pays anything.' },
  { value: CampaignPricing.ONE_TIME, title: 'One-time', body: 'Paid once.' },
  { value: CampaignPricing.SUBSCRIPTION, title: 'Subscription', body: 'Paid every month or year.' },
  { value: CampaignPricing.CUSTOM, title: 'Custom', body: 'Quoted per customer.' },
];

type Answers = {
  product: string;
  audience: string;
  problem: string;
  alternative: string;
  pricing: CampaignPricing | null;
  stage: CampaignStage | null;
  userCount: string;
  idealUsers: string;
};

const STEPS = ['What', 'Who', 'Problem', 'Instead', 'Price', 'Stage', 'First ten'] as const;

export interface ActiveCampaignInfo {
  id: string;
  product: string;
  audience: string;
  firstGoal: string | null;
}

export function Intake({ activeCampaign }: { activeCampaign?: ActiveCampaignInfo | null }) {
  const [step, setStep] = React.useState(0);
  const [a, setA] = React.useState<Answers>({
    product: '',
    audience: '',
    problem: '',
    alternative: '',
    pricing: null,
    stage: null,
    userCount: '0',
    idealUsers: '',
  });

  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [campaignRunning, setCampaignRunning] = React.useState(false);
  const [result, setResult] = React.useState<AcquireResult | null>(null);

  const headingRef = React.useRef<HTMLHeadingElement>(null);
  React.useEffect(() => {
    if (step === 0) return;
    headingRef.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [step]);

  const set = (patch: Partial<Answers>) => setA((prev) => ({ ...prev, ...patch }));

  const canAdvance = [
    a.product.trim().length >= 10,
    a.audience.trim().length >= 3,
    a.problem.trim().length >= 10,
    a.alternative.trim().length >= 3,
    a.pricing !== null,
    a.stage !== null,
    a.idealUsers.trim().length >= 3,
  ][step];

  async function submit(opts?: { archiveExisting?: boolean }) {
    if (busy) return;
    setBusy(true);
    setError(null);
    setCampaignRunning(false);
    try {
      const response = await fetch('/api/acquire', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          product: a.product.trim(),
          audience: a.audience.trim(),
          problem: a.problem.trim(),
          alternative: a.alternative.trim(),
          pricing: a.pricing,
          stage: a.stage,
          userCount: Number(a.userCount) || 0,
          idealUsers: a.idealUsers.trim(),
          archiveExisting: opts?.archiveExisting ?? !!activeCampaign,
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        if (response.status === 409 && body?.error === 'campaign_running') {
          setCampaignRunning(true);
          return;
        }
        setError(body?.message ?? 'That did not go through. Try again in a moment.');
        return;
      }
      setResult(body);
    } catch {
      setError('The network dropped. Nothing was lost, so try again.');
    } finally {
      setBusy(false);
    }
  }

  if (result) return <Readout result={result} answers={{ audience: a.audience }} />;

  if (busy) {
    return (
      <div className="flex min-h-[24rem] flex-col items-center justify-center text-center">
        <Hourglass size={64} />
        <p className="mt-6 text-[0.9375rem] text-muted-foreground">
          Working out what is actually stopping you.
        </p>
      </div>
    );
  }

  const heading = (text: string, hint: string) => (
    <>
      <h1
        ref={headingRef}
        tabIndex={-1}
        className="display text-[clamp(1.75rem,5vw,2.75rem)] leading-tight outline-none"
      >
        {text}
      </h1>
      <p className="mt-4 max-w-[48ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
        {hint}
      </p>
    </>
  );

  return (
    <div>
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
            {activeCampaign && (
              <div className="mb-8 rounded-lg border border-primary/30 bg-primary/5 p-4 sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="font-mono text-[0.625rem] font-semibold uppercase tracking-wider text-primary">
                      Active Campaign Open
                    </p>
                    <p className="display-lower mt-1 text-[1rem] sm:text-[1.125rem]">
                      {activeCampaign.firstGoal || activeCampaign.product}
                    </p>
                    <p className="text-[0.8125rem] text-muted-foreground mt-0.5">
                      Target: {activeCampaign.audience}
                    </p>
                  </div>
                  <Link
                    href="/get-users/dashboard"
                    className="cta block-ink inline-flex items-center gap-3 px-4 py-2 text-[0.8125rem]"
                  >
                    <span className="cta-fill" aria-hidden />
                    <span className="font-mono uppercase tracking-wider" data-label>
                      View Dashboard
                    </span>
                    <ArrowRight className="size-3.5" data-arrow />
                  </Link>
                </div>
                <p className="mt-3 border-t border-primary/15 pt-2.5 text-[0.75rem] text-muted-foreground">
                  Or complete this intake below to archive your active campaign and start a new one.
                </p>
              </div>
            )}
            {heading('What did you build?', 'Plainly. What it is and what it does, not how it is positioned.')}
            <Textarea
              value={a.product}
              onChange={(e) => set({ product: e.target.value })}
              rows={4}
              maxLength={600}
              autoFocus
              className="mt-6 text-[1.0625rem] leading-relaxed"
              placeholder="An invoice generator that fills in client details and chases late payments automatically."
            />
          </section>
        )}

        {step === 1 && (
          <section>
            {heading(
              'Who is it for?',
              'Be narrower than feels comfortable. "Freelancers" is a category, not a group. You cannot find a category.',
            )}
            <Textarea
              value={a.audience}
              onChange={(e) => set({ audience: e.target.value })}
              rows={3}
              maxLength={300}
              autoFocus
              className="mt-6 text-[1.0625rem] leading-relaxed"
              placeholder="Freelance brand designers who invoice 3-8 clients a month"
            />
          </section>
        )}

        {step === 2 && (
          <section>
            {heading('What problem does it solve?', 'In the words the person with the problem would use.')}
            <Textarea
              value={a.problem}
              onChange={(e) => set({ problem: e.target.value })}
              rows={4}
              maxLength={600}
              autoFocus
              className="mt-6 text-[1.0625rem] leading-relaxed"
              placeholder="Clients take months to pay and chasing them feels rude, so people just wait."
            />
          </section>
        )}

        {step === 3 && (
          <section>
            {heading(
              'What are people doing instead?',
              'The most useful answer here. Whatever they do today is your real competitor, and it is usually a spreadsheet or nothing at all.',
            )}
            <Textarea
              value={a.alternative}
              onChange={(e) => set({ alternative: e.target.value })}
              rows={3}
              maxLength={600}
              autoFocus
              className="mt-6 text-[1.0625rem] leading-relaxed"
              placeholder="A Word template, and a reminder in their phone they keep snoozing."
            />
          </section>
        )}

        {step === 4 && (
          <section>
            {heading('How much does it cost?', 'Whether anybody pays changes which channels can pay for themselves.')}
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              {PRICING.map((option) => (
                <OptionCard
                  key={option.value}
                  selected={a.pricing === option.value}
                  onClick={() => set({ pricing: option.value })}
                  title={option.title}
                  body={option.body}
                />
              ))}
            </div>
          </section>
        )}

        {step === 5 && (
          <section>
            {heading('Where are you right now?', 'This decides more than anything else here. Answer it honestly.')}
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              {STAGES.map((option) => (
                <OptionCard
                  key={option.value}
                  selected={a.stage === option.value}
                  onClick={() => set({ stage: option.value })}
                  title={option.title}
                  body={option.body}
                />
              ))}
            </div>
            <div className="mt-5">
              <label htmlFor="userCount" className="text-[0.875rem]">
                How many users do you have?
              </label>
              <Input
                id="userCount"
                type="number"
                min={0}
                value={a.userCount}
                onChange={(e) => set({ userCount: e.target.value })}
                className="mt-2 w-32"
              />
            </div>
          </section>
        )}

        {step === 6 && (
          <section>
            {heading(
              'Who are your first ten ideal users?',
              'Real people or real companies if you can name them. If you cannot name ten, that is the finding, and it is worth knowing now.',
            )}
            <Textarea
              value={a.idealUsers}
              onChange={(e) => set({ idealUsers: e.target.value })}
              rows={5}
              maxLength={800}
              autoFocus
              className="mt-6 text-[1.0625rem] leading-relaxed"
              placeholder="Designers I met on the r/graphic_design invoicing thread, two people from my old studio, whoever posts in the Designer Hangout Slack about late payments…"
            />
          </section>
        )}
      </div>

      {campaignRunning ? (
        <div className="mt-6 rounded-lg border border-amber-500/30 bg-amber-500/10 p-5 space-y-4">
          <div>
            <p className="font-mono text-[0.75rem] font-semibold uppercase tracking-wider text-amber-500">
              You already have an active campaign open
            </p>
            <p className="mt-1.5 text-[0.9375rem] leading-relaxed text-muted-foreground">
              Your account currently has an open acquisition campaign. You can view your current campaign dashboard or archive it to start this new campaign.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/get-users/dashboard"
              className="cta block-ink inline-flex items-center gap-3 px-4 py-2.5 text-[0.8125rem]"
            >
              <span className="cta-fill" aria-hidden />
              <span className="font-mono uppercase tracking-wider" data-label>
                View Open Campaign
              </span>
              <ArrowRight className="size-3.5" data-arrow />
            </Link>
            <Button
              variant="outline"
              onClick={() => submit({ archiveExisting: true })}
              disabled={busy}
              className="font-mono text-[0.75rem] uppercase tracking-wider"
            >
              Archive & Start New Campaign
            </Button>
          </div>
        </div>
      ) : error ? (
        <p className="mt-6 border-l-2 border-clay bg-clay/[0.06] px-4 py-3 text-[0.875rem] leading-relaxed">
          {error}
        </p>
      ) : null}

      <div className="mt-10 flex items-center justify-between gap-4">
        {step > 0 ? (
          <Button variant="quiet" onClick={() => setStep((s) => s - 1)}>
            <ArrowLeft className="size-4" />
            Back
          </Button>
        ) : (
          <Link href="/get-users" className="text-[0.875rem] text-muted-foreground hover:text-foreground">
            Not yet
          </Link>
        )}

        <Button
          disabled={!canAdvance}
          onClick={() => (step === STEPS.length - 1 ? submit() : setStep((s) => s + 1))}
        >
          <span className="cta-fill" aria-hidden />
          <span data-label>{step === STEPS.length - 1 ? 'Diagnose it' : 'Next'}</span>
          <ArrowRight className="size-4" data-arrow />
        </Button>
      </div>
    </div>
  );
}
