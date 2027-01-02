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
import { briefSchema, goals, objective, type BusinessBrief } from '@/lib/acquire/brief';
import { suggestions, tactics } from '@/lib/acquire/strategy';
import { scoreChannels } from '@/lib/acquire/channels';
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
  {
    value: CampaignStage.NOT_LAUNCHED,
    title: 'Nothing launched yet',
    body: 'It is not usable by anybody else.',
  },
  {
    value: CampaignStage.NO_USERS,
    title: 'Launched, no users',
    body: 'It works and nobody has used it.',
  },
  { value: CampaignStage.SOME_USERS, title: 'Some users', body: 'A few people have tried it.' },
  { value: CampaignStage.PAYING, title: 'Paying customers', body: 'Somebody pays for it.' },
  {
    value: CampaignStage.GROWING,
    title: 'Growing',
    body: 'More people arrive each week without you.',
  },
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

const STEPS = [
  'What',
  'Who',
  'Problem',
  'Instead',
  'Price',
  'Stage',
  'First ten',
  'Review',
] as const;

export interface ActiveCampaignInfo {
  version: string;
  id: string;
  product: string;
  audience: string;
  firstGoal: string | null;
}

export function Intake({
  activeCampaign,
  initial,
  editing,
}: {
  activeCampaign?: ActiveCampaignInfo | null;
  initial?: Partial<Answers> & { business?: Partial<BusinessBrief> };
  editing?: boolean;
}) {
  const [ready, setReady] = React.useState(!editing);
  const [step, setStep] = React.useState(editing ? 7 : 0);
  const [changes, change] = React.useState<Partial<BusinessBrief>>(initial?.business ?? {});
  React.useEffect(() => {
    setReady(true);
    document.cookie = 'op-idea=; Path=/get-users; Max-Age=0; SameSite=Lax';
  }, []);
  const [a, setA] = React.useState<Answers>({
    product: '',
    audience: '',
    problem: '',
    alternative: '',
    pricing: null,
    stage: null,
    userCount: '0',
    idealUsers: '',
    ...initial,
  });
  const context = {
    ...a,
    userCount: Number(a.userCount),
    pricing: a.pricing ?? CampaignPricing.FREE,
    stage: a.stage ?? CampaignStage.NOT_LAUNCHED,
  };
  const business = suggestions(context, changes);
  const channels = scoreChannels({
    ...context,
    audience:
      business.goal === 'Visitors' || business.goal === 'Trial users' ? a.audience : business.buyer,
  });
  const invalidGoal = a.pricing === 'FREE' && business.goal === 'Paying customers';
  const fields = [
    ['product', 'What you offer', 600, 10],
    ['audience', 'Who uses it', 300, 3],
    ['problem', 'What hurts', 600, 10],
    ['alternative', 'Current workaround', 600, 3],
    ['idealUsers', 'First prospects', 800, 3],
  ] as const;

  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [campaignRunning, setCampaignRunning] = React.useState(false);
  const [replaceId, setReplaceId] = React.useState<string>();
  const [result, setResult] = React.useState<AcquireResult | null>(null);

  const headingRef = React.useRef<HTMLHeadingElement>(null);
  React.useEffect(() => {
    if (step === 0) return;
    headingRef.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [step]);

  const set = (patch: Partial<Answers>) => setA((prev) => ({ ...prev, ...patch }));

  const canAdvance = [
    a.product.trim().length >= 10,
    a.audience.trim().length >= 3,
    a.problem.trim().length >= 10,
    a.alternative.trim().length >= 3,
    a.pricing !== null,
    a.stage !== null && /^\d+$/.test(a.userCount) && Number(a.userCount) <= 10000000,
    a.idealUsers.trim().length >= 3,
    !!a.pricing &&
      !!a.stage &&
      fields.every(([k, , max, min]) => a[k].trim().length >= min && a[k].length <= max) &&
      !invalidGoal &&
      briefSchema.safeParse(business).success,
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
          business,
          edit:
            editing && activeCampaign
              ? { id: activeCampaign.id, version: activeCampaign.version }
              : undefined,
          product: a.product.trim(),
          audience: a.audience.trim(),
          problem: a.problem.trim(),
          alternative: a.alternative.trim(),
          pricing: a.pricing,
          stage: a.stage,
          userCount: Number(a.userCount) || 0,
          idealUsers: a.idealUsers.trim(),
          archiveExisting: opts?.archiveExisting ?? false,
          replaceId: opts?.archiveExisting ? replaceId : undefined,
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        if (response.status === 409 && body?.error === 'campaign_running') {
          setReplaceId(body.fields?.campaignId);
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

  React.useEffect(() => {
    if (result) window.scrollTo({ top: 0, behavior: 'instant' });
  }, [result]);
  if (!ready) return <p role="status">Loading your business brief…</p>;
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
        id="intake-question"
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
      <p className="eyebrow">
        Get users · Step {step + 1} of {STEPS.length} · {STEPS[step]}
      </p>
      <div className="mt-4 flex gap-1.5" aria-hidden>
        {STEPS.map((label, index) => (
          <span
            key={label}
            className={'h-1.5 flex-1 rounded-full ' + (index <= step ? 'bg-primary' : 'bg-muted')}
          />
        ))}
      </div>

      <div className="mt-8">
        {step === 0 && (
          <section>
            {initial && !editing && (
              <p className="mb-5 rounded-xl bg-primary/5 p-4 text-sm">
                We brought your project into this plan. Check each suggestion and change anything
                that doesn’t fit.
              </p>
            )}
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
                  You’ll be asked to confirm before replacing this campaign.
                </p>
              </div>
            )}
            {heading(
              'What did you build?',
              'Describe what someone can do with it in one sentence.',
            )}
            <Textarea
              aria-labelledby="intake-question"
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
              'Choose one group. Include their role and a situation where they need help.',
            )}
            <Textarea
              aria-labelledby="intake-question"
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
            {heading(
              'What problem does it solve?',
              'In the words the person with the problem would use.',
            )}
            <Textarea
              aria-labelledby="intake-question"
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
              aria-labelledby="intake-question"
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
            {heading(
              'How much does it cost?',
              'Whether anybody pays changes which channels can pay for themselves.',
            )}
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
            {heading(
              'Where are you right now?',
              'This decides more than anything else here. Answer it honestly.',
            )}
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
                max={10000000}
                step={1}
                value={a.userCount}
                onChange={(e) => set({ userCount: e.target.value })}
                className="mt-2 w-32"
              />
            </div>
          </section>
        )}

        {step === 7 && (
          <section className="space-y-6">
            {heading(
              'Does this sound like your business?',
              'Review the offer and the people behind the purchase. Edit any field before we plan your week.',
            )}
            <div className="space-y-3 rounded-2xl border bg-card p-5 text-sm leading-relaxed [overflow-wrap:anywhere]">
              <p className="eyebrow">Our understanding</p>
              <p className="text-lg font-medium">{a.product}</p>
              <p>
                <b>Users</b> · {a.audience}
              </p>
              <p>
                <b>Current workaround</b> · {a.alternative}
              </p>
              <p>
                <b>Problem</b> · {a.problem}
              </p>
              <p>
                {STAGES.find((s) => s.value === a.stage)?.title} · {a.userCount} users ·{' '}
                {PRICING.find((p) => p.value === a.pricing)?.title}
              </p>
              <p>
                <b>Who makes the decision</b> · {business.buyer}
              </p>
              <p className="text-muted-foreground">
                {a.audience.trim().toLowerCase() === business.buyer.trim().toLowerCase()
                  ? 'Show the user one result they can compare with their current process.'
                  : 'Give the user a sample and the buyer a comparison of cost, time and risk. Ask who can approve a pilot.'}
              </p>
            </div>
            <details className="border-y py-4">
              <summary className="cursor-pointer font-medium">Edit business details</summary>
              {fields.map(([key, label, max, min]) => (
                <label className="mt-4 block text-sm" key={key}>
                  {label}
                  <Textarea
                    value={a[key]}
                    maxLength={max}
                    rows={2}
                    onChange={(e) => set({ [key]: e.target.value })}
                    className="mt-1"
                  />
                  {a[key].trim().length < min && <span>Enter at least {min} characters.</span>}
                </label>
              ))}
              <button className="link mt-4 text-sm" onClick={() => setStep(4)}>
                Edit pricing, stage and user count
              </button>
            </details>
            <label className="block text-sm font-medium">
              Who pays or approves the purchase?
              <Textarea
                rows={2}
                maxLength={300}
                value={business.buyer}
                className="mt-2"
                onChange={(e) => change({ ...changes, buyer: e.target.value })}
              />
            </label>
            <details className="border-y py-4">
              <summary className="cursor-pointer font-medium">
                Add pricing, past results or corrections
              </summary>
              <label className="mt-4 block text-sm">
                Your offer and price, if known
                <Textarea
                  className="mt-2"
                  rows={2}
                  maxLength={180}
                  placeholder="A two-week pilot for $75 per studio"
                  value={business.offer ?? ''}
                  onChange={(e) => change({ ...changes, offer: e.target.value })}
                />
              </label>
              <label className="mt-4 block text-sm">
                What else should the plan account for?
                <Textarea
                  className="mt-2"
                  rows={3}
                  maxLength={500}
                  placeholder="Only serving London. Paid ads led to visits but no bookings. Focus on partner referrals."
                  value={business.constraints ?? ''}
                  onChange={(e) => change({ ...changes, constraints: e.target.value })}
                />
              </label>
            </details>
            <fieldset>
              <legend className="mb-3 text-sm font-medium">What should this week achieve?</legend>
              <div className="grid grid-cols-2 gap-2">
                {goals.map((g) => (
                  <button
                    key={g}
                    aria-pressed={g === business.goal}
                    className="rounded-xl border px-2 py-3 text-sm aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:text-primary"
                    onClick={() => change({ ...changes, goal: g })}
                  >
                    {g}
                  </button>
                ))}
              </div>
              <p className="mt-3 text-sm text-muted-foreground">
                {invalidGoal
                  ? 'Choose a paid price on the Price step or select another goal.'
                  : objective(business)}
              </p>
            </fieldset>
            <label className="block text-sm font-medium">
              Where to publish
              <Textarea
                rows={2}
                className="mt-2"
                maxLength={300}
                value={business.publish}
                onChange={(e) => change({ ...changes, publish: e.target.value })}
              />
            </label>
            <label className="block text-sm font-medium">
              Where to find prospects
              <Textarea
                rows={2}
                className="mt-2"
                maxLength={300}
                value={business.venue}
                onChange={(e) => change({ ...changes, venue: e.target.value })}
              />
            </label>
            <label className="block text-sm font-medium">
              Promotion channel
              <select
                className="mt-2 block w-full rounded-xl border bg-background p-3"
                value={business.channel}
                onChange={(e) =>
                  change({ ...changes, channel: e.target.value as BusinessBrief['channel'] })
                }
              >
                {channels.map((c) => (
                  <option key={c.channel} value={c.channel}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
            <div className="rounded-xl bg-primary/5 p-5 text-sm leading-relaxed">
              <p className="eyebrow mb-2">First move</p>
              {tactics[business.channel]}
              <p className="mt-3 text-muted-foreground">
                {channels.find((c) => c.channel === business.channel)?.why}
              </p>
            </div>
            {!canAdvance && !invalidGoal && (
              <p role="alert">
                Check the business details. Each field needs at least three characters, and the
                product and problem need ten.
              </p>
            )}
            {editing && (
              <p className="text-sm text-muted-foreground">
                Saving updates your strategy and locked days. Your current task, completed work and
                contacts stay in place.
              </p>
            )}
          </section>
        )}
        {step === 6 && (
          <section>
            {heading(
              'Who are your first ten ideal users?',
              'Describe the groups or places you would start with. Leave out private contact details.',
            )}
            <Textarea
              aria-labelledby="intake-question"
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

      {[0, 1, 2, 3, 6].includes(step) && !canAdvance && (
        <p className="mt-3 text-sm text-muted-foreground">
          Enter at least {step === 0 || step === 2 ? 10 : 3} characters.
        </p>
      )}
      {step === 5 && a.stage && !canAdvance && (
        <p role="alert">Use a whole number from 0 to 10,000,000.</p>
      )}
      {campaignRunning ? (
        <div className="mt-6 rounded-lg border border-amber-500/30 bg-amber-500/10 p-5 space-y-4">
          <div>
            <p className="font-mono text-[0.75rem] font-semibold uppercase tracking-wider text-amber-500">
              You already have an active campaign open
            </p>
            <p className="mt-1.5 text-[0.9375rem] leading-relaxed text-muted-foreground">
              Starting over archives your existing campaign. Its plan, people and experiments will
              leave your dashboard.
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
          <Button
            variant="quiet"
            onClick={() => {
              setCampaignRunning(false);
              setError(null);
              setStep((s) => s - 1);
            }}
          >
            <ArrowLeft className="size-4" />
            Back
          </Button>
        ) : (
          <Link
            href="/get-users"
            className="text-[0.875rem] text-muted-foreground hover:text-foreground"
          >
            Not yet
          </Link>
        )}

        <Button
          disabled={!canAdvance || campaignRunning}
          onClick={() => (step === STEPS.length - 1 ? submit() : setStep((s) => s + 1))}
        >
          <span className="cta-fill" aria-hidden />
          <span data-label>
            {step === STEPS.length - 1 ? (editing ? 'Save changes' : 'See my strategy') : 'Next'}
          </span>
          <ArrowRight className="size-4" data-arrow />
        </Button>
      </div>
    </div>
  );
}
