'use client';

import { Button } from '@/components/ui/button';
import Link from 'next/link';
import { ArrowRight, Building, MapPin, Linkedin } from 'lucide-react';
import type { ChannelScore } from '@/lib/acquire/channels';
import type { Positioning } from '@/lib/acquire/diagnose';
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

export function Readout({
  result,
  answers,
}: {
  result: AcquireResult;
  answers: { audience: string };
}) {
  const { diagnosis, primary, backup, channels, queries } = result;
  const isDirectOutbound = primary?.channel === 'cold_email' || primary?.channel === 'linkedin';
  return (
    <div className="space-y-8 [overflow-wrap:anywhere]">
      <section className="space-y-4">
        <p className="eyebrow">This week</p>
        <h1 className="display max-w-[23ch] text-4xl leading-tight sm:text-5xl">
          {diagnosis.firstGoal}
        </h1>
        <p className="max-w-[58ch] leading-relaxed text-muted-foreground">{diagnosis.diagnosis}</p>
        <div className="flex flex-wrap items-center gap-5 pt-2">
          <Button asChild size="lg">
            <Link href="/get-users/plan">
              Plan my week <ArrowRight />
            </Link>
          </Button>
          <a href="/get-users?start=1&edit=1" className="link py-2 text-sm">
            Edit business brief
          </a>
          <Link href="/get-users/funnel" className="link py-2 text-sm">
            Check my funnel
          </Link>
        </div>
        <details className="text-sm">
          <summary className="cursor-pointer py-2 font-medium">What to watch for</summary>
          <p className="max-w-[58ch] leading-relaxed text-muted-foreground">
            {diagnosis.biggestRisk}
          </p>
          {diagnosis.source === 'rules' && (
            <p className="mt-2 text-muted-foreground">Based on your stage and audience.</p>
          )}
        </details>
      </section>
      <section className="space-y-4 border-t pt-7">
        <div>
          <h2 className="display text-2xl">Where to find people</h2>
          <p className="mt-2 text-sm text-muted-foreground">{answers.audience}</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {[
            { role: 'Primary', channel: primary, note: 'Start here' },
            {
              role: 'Backup',
              channel: backup,
              note: 'Try this if you get no response',
            },
          ].map(({ role, channel, note }) =>
            channel ? (
              <div key={role} className="rounded-xl border border-border bg-card p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/50 pb-2.5">
                  <span
                    className={cn(
                      'inline-flex items-center rounded-md px-2 py-0.5 font-mono text-[0.625rem] font-semibold uppercase tracking-wider border',
                      role === 'Primary'
                        ? 'bg-primary/10 text-primary border-primary/20'
                        : 'bg-muted text-muted-foreground border-border',
                    )}
                  >
                    {role} Channel
                  </span>
                  <span className="font-mono text-[0.6875rem] text-muted-foreground text-right">
                    {note}
                  </span>
                </div>
                <p className="display-lower text-[1.25rem] font-semibold text-foreground">
                  {channel.label}
                </p>
                <p className="text-[0.875rem] leading-relaxed text-muted-foreground">
                  {channel.why}
                </p>
              </div>
            ) : null,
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
          <details>
            <summary className="cursor-pointer">
              <span className="font-mono text-[0.6875rem] uppercase tracking-wider text-muted-foreground font-semibold">
                Where to find them — sourcing guide
              </span>
            </summary>

            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-border bg-card p-4 space-y-2">
                <div className="flex items-center gap-2 font-mono text-[0.6875rem] font-semibold text-primary uppercase">
                  <MapPin className="h-3.5 w-3.5" /> Google Maps &amp; Local
                </div>
                <p className="text-[0.8125rem] text-muted-foreground leading-relaxed">
                  Look for organizations that fit your audience. Check their websites and team
                  pages.
                </p>
              </div>

              <div className="rounded-xl border border-border bg-card p-4 space-y-2">
                <div className="flex items-center gap-2 font-mono text-[0.6875rem] font-semibold text-primary uppercase">
                  <Building className="h-3.5 w-3.5" /> Industry Registries
                </div>
                <p className="text-[0.8125rem] text-muted-foreground leading-relaxed">
                  Try professional directories or public member lists for the industry you serve.
                </p>
              </div>

              <div className="rounded-xl border border-border bg-card p-4 space-y-2">
                <div className="flex items-center gap-2 font-mono text-[0.6875rem] font-semibold text-primary uppercase">
                  <Linkedin className="h-3.5 w-3.5" /> LinkedIn People Search
                </div>
                <p className="text-[0.8125rem] text-muted-foreground leading-relaxed">
                  Search for the role responsible for this work, then narrow by industry and
                  location.
                </p>
              </div>
            </div>

            {queries.length > 0 && (
              <div className="mt-4 rounded-xl border border-border/70 bg-muted/20 p-4 space-y-2.5">
                <p className="font-mono text-[0.6875rem] uppercase tracking-wider text-muted-foreground font-semibold">
                  Search phrases
                </p>
                <ul className="grid gap-2 sm:grid-cols-2">
                  {queries.map((query) => (
                    <li
                      key={query}
                      className="rounded-md border border-border/60 bg-background px-3 py-1.5 font-mono text-[0.75rem] text-muted-foreground break-words"
                    >
                      {query}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </details>
        </section>
      ) : (
        queries.length > 0 && (
          <section className="space-y-4 border-t border-border pt-8">
            <details>
              <summary className="cursor-pointer">
                <span className="font-mono text-[0.6875rem] uppercase tracking-wider text-muted-foreground font-semibold">
                  Where they already are — search queries
                </span>
              </summary>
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
            </details>
          </section>
        )
      )}

      {/* ── 4. Outreach messages link ──────────────────────────────────── */}
      <section className="space-y-3 border-t border-border pt-8">
        <div>
          <span className="font-mono text-[0.6875rem] uppercase tracking-wider text-muted-foreground font-semibold">
            How to describe it
          </span>
          <h2 className="display-lower mt-1 text-[1.375rem]">Write your first message</h2>
          <p className="mt-1.5 max-w-[64ch] text-[0.875rem] leading-relaxed text-muted-foreground">
            Personalize the draft with one detail before you send it.
          </p>
        </div>
        <Link
          href="/get-users/messaging"
          className="inline-flex items-center gap-2 font-mono text-[0.8125rem] text-primary hover:opacity-80"
        >
          Open drafts <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </section>
    </div>
  );
}
