'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import type { ChannelScore } from '@/lib/acquire/channels';
import type { Positioning, PositioningFormat } from '@/lib/acquire/diagnose';
import { cn } from '@/lib/utils';

/**
 * What the system concluded, before it offers a single tactic.
 *
 * The order is deliberate and it is the opposite of every marketing tool: the
 * bottleneck first, the risk second, one objective third, and only then a
 * channel. Somebody who arrives believing they need more traffic should read
 * the first paragraph and find out whether that is true before they read a
 * word about Reddit.
 */

export type AcquireResult = {
  campaignId: string;
  diagnosis: { diagnosis: string; biggestRisk: string; firstGoal: string; source: string };
  channels: ChannelScore[];
  primary: ChannelScore | null;
  backup: ChannelScore | null;
  queries: string[];
  positioning: Positioning | null;
};

const FORMAT_LABEL: Record<PositioningFormat, string> = {
  oneLiner: 'One line',
  explanation: 'Short explanation',
  headline: 'Landing page headline',
  dm: 'Direct message',
  email: 'Cold email',
  redditReply: 'Reddit reply',
  linkedinPost: 'LinkedIn post',
};

export function Readout({
  result,
  answers,
}: {
  result: AcquireResult;
  answers: { audience: string };
}) {
  const { diagnosis, primary, backup, channels, queries, positioning } = result;

  return (
    <div>
      <p className="eyebrow">Your situation</p>

      {/* ---- The bottleneck ------------------------------------------------ */}
      <h1 className="display mt-5 text-[clamp(1.5rem,3.6vw,2.25rem)] leading-tight">
        {diagnosis.firstGoal}
      </h1>

      <p className="mt-6 max-w-[62ch] border-l-2 border-primary bg-primary/[0.05] px-5 py-4 text-[1.0625rem] leading-relaxed">
        {diagnosis.diagnosis}
      </p>

      <section className="mt-6 max-w-[62ch] border-l-2 border-ochre bg-ochre/[0.07] px-5 py-4">
        <p className="eyebrow text-ochre">The assumption most likely to be wrong</p>
        <p className="mt-2 text-[0.9375rem] leading-relaxed">{diagnosis.biggestRisk}</p>
      </section>

      {diagnosis.source === 'rules' && (
        <p className="mt-3 text-[0.8125rem] text-muted-foreground">
          Written from your answers rather than by the model, which was unavailable. The reasoning
          is the same; it is just less specific to your product.
        </p>
      )}

      {/* ---- Channels ------------------------------------------------------ */}
      <section className="mt-12">
        <p className="eyebrow">Where to spend the week</p>
        <h2 className="display-lower mt-3 text-[1.375rem]">Two channels. Not ten.</h2>
        <p className="mt-2 max-w-[58ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
          Scored on how well each fits <span className="text-foreground">{answers.audience}</span>,
          whether you can reach them without already having an audience, and how fast a first real
          conversation is plausible. Doing a bad job of nine channels is the usual failure.
        </p>

        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          {[
            { role: 'Primary', channel: primary, note: 'The week is built around this channel' },
            { role: 'Backup', channel: backup, note: 'Use if the primary channel has no active threads' },
          ].map(({ role, channel, note }) =>
            channel ? (
              <div key={role} className="surface p-5">
                <div className="flex items-center justify-between">
                  <p className="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-muted-foreground">
                    {role}
                  </p>
                  <span className="font-mono text-[0.6875rem] text-primary">{note}</span>
                </div>
                <p className="display-lower mt-2 text-[1.25rem]">{channel.label}</p>
                <p className="mt-2 text-[0.9375rem] leading-relaxed text-muted-foreground">
                  {channel.why}
                </p>
              </div>
            ) : null,
          )}
        </div>

        <details className="mt-4">
          <summary className="cursor-pointer text-[0.875rem] text-muted-foreground hover:text-foreground">
            How the other channels scored
          </summary>
          <ul className="mt-3 space-y-1.5">
            {channels.map((channel) => (
              <li
                key={channel.channel}
                className="flex items-baseline justify-between gap-4 border-b border-border/60 py-1.5 text-[0.875rem]"
              >
                <span className="truncate">{channel.label}</span>
                <span className="flex shrink-0 items-center gap-3">
                  <span className="hidden max-w-[36ch] truncate text-[0.8125rem] text-muted-foreground sm:inline">
                    {channel.why}
                  </span>
                  <span className="stat w-8 text-right text-[0.8125rem] tabular-nums text-muted-foreground">
                    {channel.total}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </details>
      </section>

      {/* ---- Where they are ------------------------------------------------ */}
      {queries.length > 0 && (
        <section className="mt-12">
          <p className="eyebrow">Where they already are</p>
          <h2 className="display-lower mt-3 text-[1.375rem]">Paste these in.</h2>
          <p className="mt-2 max-w-[58ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
            Search strings built from what people ask when experiencing this problem. Paste them directly into{' '}
            {primary?.label ?? 'your primary channel'} to find people having this problem today.
          </p>
          <ul className="mt-4 space-y-2">
            {queries.map((query) => (
              <li
                key={query}
                className="rounded-lg border bg-muted/30 px-3.5 py-2.5 font-mono text-[0.8125rem]"
              >
                {query}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* ---- Positioning --------------------------------------------------- */}
      {positioning && (
        <section className="mt-12">
          <p className="eyebrow">How to describe it</p>
          <h2 className="display-lower mt-3 text-[1.375rem]">
            What it does for them, not what it is.
          </h2>

          <div className="mt-5 space-y-3">
            {(Object.keys(FORMAT_LABEL) as PositioningFormat[]).map((key) => (
              <div key={key} className="surface p-4">
                <p className="font-mono text-[0.625rem] uppercase tracking-[0.14em] text-muted-foreground">
                  {FORMAT_LABEL[key]}
                </p>
                <p
                  className={cn(
                    'mt-2 whitespace-pre-line leading-relaxed',
                    key === 'oneLiner' || key === 'headline'
                      ? 'text-[1.0625rem]'
                      : 'text-[0.9375rem]',
                  )}
                >
                  {positioning[key]}
                </p>
              </div>
            ))}
          </div>

          {/*
            The gate, and it is a real one rather than a warning.

            The DM and the email deliberately contain "[what they said]" as a
            literal placeholder the model was told not to fill. Personal detail
            the sender wrote is what makes outreach land; personal detail a
            model invented is what makes it spam - and a tool that auto-writes
            twenty personalised messages to people scraped off a forum is a
            spam tool however it is framed. It would also get its users banned
            from the exact communities they need.
          */}
          <p className="mt-5 max-w-[62ch] border-l-2 border-clay bg-clay/[0.06] px-5 py-4 text-[0.9375rem] leading-relaxed">
            Do not send these yet. The messages contain{' '}
            <span className="font-mono text-[0.875rem]">[what they said]</span> on purpose. That
            part is yours to write, from the actual post or profile in front of you. A message
            where the personal bit was generated reads exactly like the hundred others that person
            deletes.
          </p>
        </section>
      )}

      {/* ---- What happens next --------------------------------------------- */}
      <section className="mt-12 border-t pt-8">
        <p className="eyebrow">Now the week</p>
        <h2 className="display-lower mt-3 text-[1.375rem]">The 7-day conversion funnel</h2>
        <p className="mt-2 max-w-[58ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
          Not generic marketing ideas. A day-by-day plan to find out where your funnel breaks and get your first real conversations:
        </p>

        {(() => {
          const isDirectOutbound =
            primary?.channel === 'cold_email' ||
            primary?.channel === 'linkedin' ||
            primary?.label.toLowerCase().includes('outbound');

          if (isDirectOutbound) {
            return (
              <div className="mt-5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-lg border bg-card p-3.5">
                  <span className="font-mono text-[0.625rem] uppercase tracking-wider text-muted-foreground">Days 1–2 · Target & Identify</span>
                  <p className="mt-1 text-[0.875rem] font-medium">20 targets, named decision-makers</p>
                </div>
                <div className="rounded-lg border bg-card p-3.5">
                  <span className="font-mono text-[0.625rem] uppercase tracking-wider text-muted-foreground">Days 3–4 · Direct Outreach</span>
                  <p className="mt-1 text-[0.875rem] font-medium">20 1-on-1 personalized messages</p>
                </div>
                <div className="rounded-lg border bg-card p-3.5">
                  <span className="font-mono text-[0.625rem] uppercase tracking-wider text-muted-foreground">Days 5–6 · Converse & Follow Up</span>
                  <p className="mt-1 text-[0.875rem] font-medium">Workflow notes & demo bookings</p>
                </div>
                <div className="rounded-lg border bg-card p-3.5">
                  <span className="font-mono text-[0.625rem] uppercase tracking-wider text-muted-foreground">Day 7 · Funnel Audit</span>
                  <p className="mt-1 text-[0.875rem] font-medium">20 targets → 10 reached → 5 talked → 2–3 demos</p>
                </div>
              </div>
            );
          }

          return (
            <div className="mt-5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-lg border bg-card p-3.5">
                <span className="font-mono text-[0.625rem] uppercase tracking-wider text-muted-foreground">Days 1–2 · Find & Engage</span>
                <p className="mt-1 text-[0.875rem] font-medium">20 people, 10 useful replies</p>
              </div>
              <div className="rounded-lg border bg-card p-3.5">
                <span className="font-mono text-[0.625rem] uppercase tracking-wider text-muted-foreground">Days 3–4 · Converse & Learn</span>
                <p className="mt-1 text-[0.875rem] font-medium">5 conversations, objection notes</p>
              </div>
              <div className="rounded-lg border bg-card p-3.5">
                <span className="font-mono text-[0.625rem] uppercase tracking-wider text-muted-foreground">Days 5–6 · Invite & Follow Up</span>
                <p className="mt-1 text-[0.875rem] font-medium">3 targeted invites, follow-ups</p>
              </div>
              <div className="rounded-lg border bg-card p-3.5">
                <span className="font-mono text-[0.625rem] uppercase tracking-wider text-muted-foreground">Day 7 · Funnel Audit</span>
                <p className="mt-1 text-[0.875rem] font-medium">20 found → 10 reached → 5 talked → 2 tried</p>
              </div>
            </div>
          );
        })()}

        <p className="mt-4 max-w-[58ch] text-[0.8125rem] text-muted-foreground">
          The goal is not to promise guaranteed users. It is to systematically increase your odds and discover exactly where the funnel leaks.
        </p>

        <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
          <Link
            href="/get-users/plan"
            className="cta block-ink inline-flex items-center gap-5 border border-transparent px-5 py-3"
          >
            <span className="cta-fill" aria-hidden />
            <span className="font-mono text-[0.75rem] uppercase tracking-[0.13em]" data-label>
              Write the week
            </span>
            <ArrowRight className="size-3.5" data-arrow />
          </Link>
          <Link href="/get-users/funnel" className="link text-[0.875rem]">
            Or track where people drop out
          </Link>
        </div>
      </section>
    </div>
  );
}
