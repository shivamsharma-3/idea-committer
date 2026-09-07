'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Copy,
  Check,
  Target,
  Compass,
  Building,
  Search,
  MapPin,
  ExternalLink,
  MessageSquare,
  Mail,
  Linkedin,
} from 'lucide-react';
import type { ChannelScore } from '@/lib/acquire/channels';
import type { Positioning, PositioningFormat } from '@/lib/acquire/diagnose';
import { cn } from '@/lib/utils';

export type AcquireResult = {
  campaignId: string;
  diagnosis: { diagnosis: string; biggestRisk: string; firstGoal: string; source: string };
  channels: ChannelScore[];
  primary: ChannelScore | null;
  backup: ChannelScore | null;
  queries: string[];
  positioning: Positioning | null;
};

const FORMAT_LABEL: Record<PositioningFormat, { label: string; icon?: React.ComponentType<{ className?: string }> }> = {
  oneLiner: { label: 'One line' },
  headline: { label: 'Landing page headline' },
  explanation: { label: 'Short explanation' },
  dm: { label: 'Direct message', icon: MessageSquare },
  email: { label: 'Cold email', icon: Mail },
  redditReply: { label: 'Reddit reply' },
  linkedinPost: { label: 'LinkedIn post', icon: Linkedin },
};

function CopyableBlock({
  label,
  content,
  large = false,
  icon: Icon,
}: {
  label: string;
  content: string;
  large?: boolean;
  icon?: React.ComponentType<{ className?: string }>;
}) {
  const [copied, setCopied] = React.useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <div className="rounded-xl border border-border bg-card p-4 sm:p-5 transition-colors hover:border-border/80">
      <div className="flex items-center justify-between gap-2 border-b border-border/40 pb-2.5">
        <div className="flex items-center gap-1.5 min-w-0">
          {Icon && <Icon className="h-3.5 w-3.5 text-muted-foreground shrink-0" />}
          <span className="font-mono text-[0.625rem] sm:text-[0.6875rem] uppercase tracking-wider text-muted-foreground font-semibold truncate">
            {label}
          </span>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 font-mono text-[0.6875rem] text-muted-foreground hover:text-foreground bg-muted/40 hover:bg-muted border border-border/60 px-2 py-0.5 rounded transition-colors shrink-0"
        >
          {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <p
        className={cn(
          'mt-3 whitespace-pre-line leading-relaxed text-foreground',
          large ? 'text-[1rem] sm:text-[1.0625rem] font-medium' : 'text-[0.875rem]'
        )}
      >
        {content}
      </p>
    </div>
  );
}

export function Readout({
  result,
  answers,
}: {
  result: AcquireResult;
  answers: { audience: string };
}) {
  const { diagnosis, primary, backup, channels, queries, positioning } = result;

  const isDirectOutbound =
    primary?.channel === 'cold_email' ||
    primary?.channel === 'linkedin' ||
    primary?.label.toLowerCase().includes('outbound');

  return (
    <div className="space-y-10">
      {/* ── 1. The Situation & Bottleneck ─────────────────────────────────── */}
      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-2.5 py-0.5 font-mono text-[0.6875rem] font-semibold text-primary uppercase tracking-wider">
            <Target className="h-3 w-3" /> Weekly Objective
          </span>
        </div>

        <h1 className="display text-[clamp(1.5rem,3.6vw,2.25rem)] leading-tight font-bold text-foreground">
          {diagnosis.firstGoal}
        </h1>

        <div className="rounded-xl border border-border bg-card p-4 sm:p-6 space-y-4 shadow-sm">
          <div className="rounded-lg bg-primary/[0.04] border-l-2 border-primary p-4">
            <p className="font-mono text-[0.625rem] uppercase tracking-wider text-primary font-bold">
              The Exact Bottleneck
            </p>
            <p className="mt-1.5 text-[0.9375rem] leading-relaxed text-foreground">
              {diagnosis.diagnosis}
            </p>
          </div>

          <div className="rounded-lg bg-amber-500/[0.06] border-l-2 border-amber-500 p-4">
            <p className="font-mono text-[0.625rem] uppercase tracking-wider text-amber-500 dark:text-amber-400 font-bold">
              The Assumption Most Likely to Be Wrong
            </p>
            <p className="mt-1.5 text-[0.9375rem] leading-relaxed text-foreground">
              {diagnosis.biggestRisk}
            </p>
          </div>
        </div>

        {diagnosis.source === 'rules' && (
          <p className="text-[0.75rem] text-muted-foreground italic">
            Computed from verified heuristic rules for this stage and audience.
          </p>
        )}
      </section>

      {/* ── 2. Channels ───────────────────────────────────────────────────── */}
      <section className="space-y-4 border-t border-border pt-8">
        <div>
          <span className="font-mono text-[0.6875rem] uppercase tracking-wider text-muted-foreground font-semibold">
            Channel Focus
          </span>
          <h2 className="display-lower mt-1 text-[1.375rem]">Two channels. Not ten.</h2>
          <p className="mt-1.5 max-w-[64ch] text-[0.875rem] leading-relaxed text-muted-foreground">
            Scored for <span className="font-medium text-foreground">{answers.audience}</span> based on
            reach without prior audience, decision-maker findability, and speed to real conversations.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {[
            { role: 'Primary', channel: primary, note: 'The week is built around this channel' },
            { role: 'Backup', channel: backup, note: 'Use if the primary channel has no active threads' },
          ].map(({ role, channel, note }) =>
            channel ? (
              <div key={role} className="rounded-xl border border-border bg-card p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 pb-2.5">
                  <span
                    className={cn(
                      'inline-flex items-center rounded-md px-2 py-0.5 font-mono text-[0.625rem] font-semibold uppercase tracking-wider border',
                      role === 'Primary'
                        ? 'bg-emerald-500/10 text-emerald-500 border-emerald-500/20'
                        : 'bg-muted text-muted-foreground border-border'
                    )}
                  >
                    {role} Channel
                  </span>
                  <span className="font-mono text-[0.6875rem] text-muted-foreground text-right">
                    {note}
                  </span>
                </div>
                <p className="display-lower text-[1.25rem] font-semibold text-foreground">{channel.label}</p>
                <p className="text-[0.875rem] leading-relaxed text-muted-foreground">
                  {channel.why}
                </p>
              </div>
            ) : null
          )}
        </div>

        <details className="mt-3">
          <summary className="cursor-pointer text-[0.8125rem] text-muted-foreground hover:text-foreground">
            How the other channels scored
          </summary>
          <ul className="mt-3 space-y-1.5 rounded-lg border border-border/50 bg-card/40 p-3">
            {channels.map((channel) => (
              <li
                key={channel.channel}
                className="flex items-baseline justify-between gap-4 border-b border-border/40 last:border-0 py-1.5 text-[0.8125rem]"
              >
                <span className="truncate font-medium">{channel.label}</span>
                <span className="flex shrink-0 items-center gap-3">
                  <span className="hidden max-w-[36ch] truncate text-[0.75rem] text-muted-foreground sm:inline">
                    {channel.why}
                  </span>
                  <span className="stat w-8 text-right font-mono text-[0.75rem] tabular-nums text-muted-foreground">
                    {channel.total}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </details>
      </section>

      {/* ── 3. Sourcing & Research ────────────────────────────────────────── */}
      {isDirectOutbound ? (
        <section className="space-y-4 border-t border-border pt-8">
          <div>
            <span className="font-mono text-[0.6875rem] uppercase tracking-wider text-muted-foreground font-semibold">
              Where to find them
            </span>
            <h2 className="display-lower mt-1 text-[1.375rem]">Sourcing directories & targets</h2>
            <p className="mt-1.5 max-w-[64ch] text-[0.875rem] leading-relaxed text-muted-foreground">
              Because your primary channel is direct outreach, build your target list of 20 practices from these concrete sources:
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-border bg-card p-4 space-y-2">
              <div className="flex items-center gap-2 font-mono text-[0.6875rem] font-semibold text-primary uppercase">
                <MapPin className="h-3.5 w-3.5" /> Google Maps & Local
              </div>
              <p className="text-[0.8125rem] text-muted-foreground leading-relaxed">
                Search local areas for target practices. Note their official website and team pages.
              </p>
            </div>

            <div className="rounded-xl border border-border bg-card p-4 space-y-2">
              <div className="flex items-center gap-2 font-mono text-[0.6875rem] font-semibold text-primary uppercase">
                <Building className="h-3.5 w-3.5" /> Industry Registries
              </div>
              <p className="text-[0.8125rem] text-muted-foreground leading-relaxed">
                Check association member directories and state licensing boards to find verified independent practices.
              </p>
            </div>

            <div className="rounded-xl border border-border bg-card p-4 space-y-2">
              <div className="flex items-center gap-2 font-mono text-[0.6875rem] font-semibold text-primary uppercase">
                <Linkedin className="h-3.5 w-3.5" /> LinkedIn People Search
              </div>
              <p className="text-[0.8125rem] text-muted-foreground leading-relaxed">
                Search by titles: Owner, Billing Manager, or Office Lead at independent practices in your target geography.
              </p>
            </div>
          </div>

          {queries.length > 0 && (
            <div className="rounded-xl border border-border/70 bg-muted/20 p-4 space-y-2.5">
              <p className="font-mono text-[0.6875rem] uppercase tracking-wider text-muted-foreground font-semibold">
                Pain Research Queries (Use on Google / Reddit to read real complaints)
              </p>
              <ul className="grid gap-2 sm:grid-cols-2">
                {queries.map((query) => (
                  <li
                    key={query}
                    className="rounded-md border border-border/60 bg-background px-3 py-1.5 font-mono text-[0.75rem] text-muted-foreground truncate"
                  >
                    {query}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      ) : (
        queries.length > 0 && (
          <section className="space-y-4 border-t border-border pt-8">
            <div>
              <span className="font-mono text-[0.6875rem] uppercase tracking-wider text-muted-foreground font-semibold">
                Where they already are
              </span>
              <h2 className="display-lower mt-1 text-[1.375rem]">Paste these in.</h2>
              <p className="mt-1.5 max-w-[64ch] text-[0.875rem] leading-relaxed text-muted-foreground">
                Search strings built from what people ask when experiencing this problem. Paste them into{' '}
                {primary?.label ?? 'your primary channel'} to find people having this problem today:
              </p>
            </div>
            <ul className="space-y-2">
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
        )
      )}

      {/* ── 4. Positioning & Copyable Messaging ──────────────────────────── */}
      {positioning && (
        <section className="space-y-4 border-t border-border pt-8">
          <div>
            <span className="font-mono text-[0.6875rem] uppercase tracking-wider text-muted-foreground font-semibold">
              How to describe it
            </span>
            <h2 className="display-lower mt-1 text-[1.375rem]">
              What it does for them, not what it is.
            </h2>
          </div>

          <div className="grid gap-3">
            <CopyableBlock
              label="One line summary"
              content={positioning.oneLiner}
              large
            />
            <CopyableBlock
              label="Landing page headline"
              content={positioning.headline}
              large
            />
            <CopyableBlock
              label="Short explanation"
              content={positioning.explanation}
            />
            <CopyableBlock
              label="Direct message"
              content={positioning.dm}
              icon={MessageSquare}
            />
            <CopyableBlock
              label="Cold email"
              content={positioning.email}
              icon={Mail}
            />
            <CopyableBlock
              label="Reddit reply (Workflow inquiry)"
              content={positioning.redditReply}
            />
            <CopyableBlock
              label="LinkedIn post"
              content={positioning.linkedinPost}
              icon={Linkedin}
            />
          </div>

          <div className="rounded-xl border border-amber-500/20 bg-amber-500/[0.04] p-4 text-[0.875rem] leading-relaxed">
            <p className="font-medium text-foreground">
              ⚠️ Important: The messages intentionally contain{' '}
              <span className="font-mono font-semibold text-primary">[what they said]</span>.
            </p>
            <p className="mt-1 text-muted-foreground">
              Personalize that part directly from the clinic or profile you are reaching out to. A message with genuine personal context stands out; an automated generic pitch gets deleted.
            </p>
          </div>
        </section>
      )}

      {/* ── 5. The 7-Day Conversion Funnel ────────────────────────────────── */}
      <section className="space-y-4 border-t border-border pt-8">
        <div>
          <span className="font-mono text-[0.6875rem] uppercase tracking-wider text-muted-foreground font-semibold">
            Execution Roadmap
          </span>
          <h2 className="display-lower mt-1 text-[1.375rem]">The 7-day conversion funnel</h2>
          <p className="mt-1.5 max-w-[64ch] text-[0.875rem] leading-relaxed text-muted-foreground">
            A structured daily plan to discover where your funnel breaks and book your first 5 real conversations:
          </p>
        </div>

        {isDirectOutbound ? (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-border bg-card p-4 space-y-1.5">
              <span className="font-mono text-[0.625rem] uppercase tracking-wider text-primary font-bold">
                Days 1–2 · Sourcing & Decision-Makers
              </span>
              <p className="text-[0.875rem] font-semibold">Find 20 practices & named contacts</p>
              <p className="text-[0.75rem] text-muted-foreground">Source via Maps, directories, or LinkedIn</p>
            </div>

            <div className="rounded-xl border border-border bg-card p-4 space-y-1.5">
              <span className="font-mono text-[0.625rem] uppercase tracking-wider text-primary font-bold">
                Days 3–4 · Direct Outreach
              </span>
              <p className="text-[0.875rem] font-semibold">Send 20 question-first messages</p>
              <p className="text-[0.75rem] text-muted-foreground">Ask about their current triage workflow</p>
            </div>

            <div className="rounded-xl border border-border bg-card p-4 space-y-1.5">
              <span className="font-mono text-[0.625rem] uppercase tracking-wider text-primary font-bold">
                Days 5–6 · Follow Up & Book Calls
              </span>
              <p className="text-[0.875rem] font-semibold">Converse & schedule 15-min calls</p>
              <p className="text-[0.75rem] text-muted-foreground">Follow up with quiet contacts, log notes</p>
            </div>

            <div className="rounded-xl border border-border bg-card p-4 space-y-1.5">
              <span className="font-mono text-[0.625rem] uppercase tracking-wider text-emerald-500 font-bold">
                Day 7 · Funnel Audit
              </span>
              <p className="text-[0.875rem] font-semibold">20 targets → 20 contacts → 5 calls</p>
              <p className="text-[0.75rem] text-muted-foreground">Audit drop-offs &amp; isolate next week&apos;s fix</p>
            </div>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-border bg-card p-4 space-y-1.5">
              <span className="font-mono text-[0.625rem] uppercase tracking-wider text-primary font-bold">
                Days 1–2 · Find & Engage
              </span>
              <p className="text-[0.875rem] font-semibold">20 people, 10 useful replies</p>
            </div>

            <div className="rounded-xl border border-border bg-card p-4 space-y-1.5">
              <span className="font-mono text-[0.625rem] uppercase tracking-wider text-primary font-bold">
                Days 3–4 · Converse & Learn
              </span>
              <p className="text-[0.875rem] font-semibold">5 conversations, objection notes</p>
            </div>

            <div className="rounded-xl border border-border bg-card p-4 space-y-1.5">
              <span className="font-mono text-[0.625rem] uppercase tracking-wider text-primary font-bold">
                Days 5–6 · Invite & Follow Up
              </span>
              <p className="text-[0.875rem] font-semibold">3 targeted invites, follow-ups</p>
            </div>

            <div className="rounded-xl border border-border bg-card p-4 space-y-1.5">
              <span className="font-mono text-[0.625rem] uppercase tracking-wider text-emerald-500 font-bold">
                Day 7 · Funnel Audit
              </span>
              <p className="text-[0.875rem] font-semibold">20 found → 10 reached → 5 talked → 2 tried</p>
            </div>
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center gap-4">
          <Link
            href="/get-users/plan"
            className="inline-flex items-center gap-3 rounded-lg bg-foreground px-5 py-2.5 font-mono text-[0.75rem] font-medium uppercase tracking-wider text-background transition-opacity hover:opacity-90"
          >
            <span>Generate 7-Day Plan</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/get-users/funnel"
            className="font-mono text-[0.8125rem] text-muted-foreground hover:text-foreground underline underline-offset-4"
          >
            Or track conversion funnel numbers
          </Link>
        </div>
      </section>
    </div>
  );
}
