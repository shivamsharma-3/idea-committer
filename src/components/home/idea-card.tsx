'use client';

import Link from 'next/link';
import { MarketDetails } from './market-details';
import type { Opportunity } from '@/lib/market-scan';
import * as React from 'react';
import { ChevronDown, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  CATEGORY_LABEL,
  COST_LABEL,
  DIFFICULTY_LABEL,
  TTFD_LABEL,
  getAiBuildProfile,
} from '@/lib/idea-display';
import type { Difficulty, IdeaCategory, TimeToFirstDollar, UpfrontCost } from '@prisma/client';

import { cn } from '@/lib/utils';

export type IdeaCardData = {
  id?: string;
  workMode?: string;
  research?: unknown;
  name: string;
  description: string;
  category: IdeaCategory;
  difficulty: Difficulty;
  timeToFirstDollar: TimeToFirstDollar;
  upfrontCost: UpfrontCost;
  requiredSkills: string[];
  source?: string;
  sourceUrl?: string;
  successExamples?: Array<{ name: string; url?: string; description?: string }>;
  attemptCount?: number;
  quitCount?: number;
  quitBreakdown?: Array<{ label: string; count: number }>;
  /** Only present on AI-generated cards. */
  whyThisFits?: string;
  validation?: string;
  firstStep?: string;
};

/**
 * One idea, in the grid or in the AI results.
 *
 * The quit line is not buried in a tooltip. Somebody deciding what to spend
 * the next month on should see "12 tried, 8 quit" at the same moment they see
 * the name, not after they have already committed.
 */
export function IdeaCard({
  idea,
  onChoose,
  choosing,
}: {
  idea: IdeaCardData;
  onChoose: (idea: IdeaCardData) => void;
  choosing?: boolean;
}) {
  function valid(url?: string) {
    return url && /^https?:\/\//i.test(url);
  }
  const [showQuits, setShowQuits] = React.useState(false);
  const [showExamples, setShowExamples] = React.useState(false);

  const attempts = idea.attemptCount ?? 0;
  const quits = idea.quitCount ?? 0;
  const hasQuitData = attempts >= 3;
  const aiProfile = getAiBuildProfile(idea.category, idea.requiredSkills);

  return (
    <article className="card-rich flex h-full min-w-0 flex-col p-5">
      <span className="tilt-sheen" aria-hidden />
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="rounded-full bg-primary/12 px-2.5 py-1 font-mono text-[0.625rem] uppercase tracking-[0.1em] text-primary">
          {CATEGORY_LABEL[idea.category]}
        </span>
        <span className="rounded-full bg-muted px-2.5 py-1 font-mono text-[0.625rem] uppercase tracking-[0.1em] text-muted-foreground">
          {DIFFICULTY_LABEL[idea.difficulty]}
        </span>
        <span className="inline-flex items-center gap-1 rounded-full border border-primary/25 bg-primary/10 px-2.5 py-1 font-mono text-[0.625rem] font-medium text-primary">
          {idea.workMode === 'local'
            ? 'In person'
            : idea.workMode === 'hybrid'
              ? 'Hybrid'
              : 'Remote'}
        </span>
      </div>

      {Boolean(idea.research) && (
        <p className="mt-3 text-xs font-medium text-primary">
          {(idea.research as Opportunity).level ?? 'Research lead'}
        </p>
      )}
      <h3 className="display-lower tilt-lift mt-4 text-[1.375rem] leading-tight">{idea.name}</h3>
      <p className="mt-1.5 text-pretty text-[0.875rem] leading-relaxed text-muted-foreground">
        {idea.description}
      </p>

      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-[0.8125rem]">
        <div>
          <dt className="eyebrow">First revenue</dt>
          <dd className="mt-1 font-mono text-[0.75rem]">
            {idea.research ? 'Test with buyers' : TTFD_LABEL[idea.timeToFirstDollar]}
          </dd>
        </div>
        <div>
          <dt className="eyebrow">Upfront</dt>
          <dd className="mt-1 font-mono text-[0.75rem]">{COST_LABEL[idea.upfrontCost]}</dd>
        </div>
      </dl>

      <details className="group mt-4 border-t">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 text-sm font-medium text-primary [&::-webkit-details-marker]:hidden">
          Build guide &amp; sources
          <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
        </summary>
        {idea.research ? (
          <MarketDetails research={idea.research as Opportunity} />
        ) : (
          <div className="mt-1 rounded-lg border border-primary/15 bg-primary/[0.03] p-3 text-[0.8125rem]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 font-mono text-[0.6875rem] font-medium uppercase tracking-[0.08em] text-foreground">
                <Sparkles className="size-3 text-primary" />
                Prototype plan
              </span>
              <span className="rounded bg-primary/15 px-1.5 py-0.5 font-mono text-[0.625rem] text-primary">
                {aiProfile.timeToPrototype}
              </span>
            </div>
            <p className="mt-1.5 text-[0.8125rem] leading-relaxed text-muted-foreground">
              {aiProfile.workflow}
            </p>
            {idea.firstStep && (
              <p className="mt-2 border-t border-border/60 pt-1.5 font-mono text-[0.75rem] text-foreground/90">
                <span className="font-semibold text-primary">First step ·</span> {idea.firstStep}
              </p>
            )}
          </div>
        )}
        {idea.requiredSkills.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-1.5">
            {idea.requiredSkills.map((skill) => (
              <li
                key={skill}
                className="rounded-md bg-muted px-2 py-0.5 font-mono text-[0.625rem] text-muted-foreground"
              >
                {skill}
              </li>
            ))}
          </ul>
        )}

        {idea.validation && !idea.source && (
          <p className="mt-3 text-[0.8125rem] leading-relaxed text-muted-foreground">
            <span className="text-foreground">Evidence: </span>
            {idea.validation}
          </p>
        )}

        {(idea.source || (idea.successExamples?.length ?? 0) > 0) && (
          <div className="mt-3 text-[0.8125rem] text-muted-foreground">
            {/*
            "Found on", not "Validated via". Nobody validated it: a model read
            a public post and proposed the idea. Claiming validation on a card
            with no evidence behind it is the small overstatement that makes a
            reader distrust the numbers next to it too.

            An idea with a real link says where it came from and lets you go
            and look. One the model reasoned out unaided says so plainly rather
            than borrowing the credibility of the sourced ones.
          */}
            {idea.source && (
              <p>
                {valid(idea.sourceUrl) ? (
                  <>
                    Found on{' '}
                    <a
                      href={idea.sourceUrl}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="underline underline-offset-4 hover:text-foreground"
                    >
                      {idea.source}
                    </a>
                  </>
                ) : (
                  <span>{idea.source} · No source linked</span>
                )}
              </p>
            )}
            {(idea.successExamples?.length ?? 0) > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => setShowExamples((v) => !v)}
                  aria-expanded={showExamples}
                  className="mt-1 underline underline-offset-4 hover:text-foreground"
                >
                  {showExamples ? 'Hide examples' : `${idea.successExamples!.length} examples`}
                </button>
                {showExamples && (
                  <ul className="mt-1.5 space-y-1">
                    {idea.successExamples!.map((example) => (
                      <li key={example.name}>
                        {valid(example.url) ? (
                          <a
                            href={example.url}
                            target="_blank"
                            rel="noreferrer noopener"
                            className="underline underline-offset-4 hover:text-foreground"
                          >
                            {example.name}
                          </a>
                        ) : (
                          example.name
                        )}
                        {example.description ? ` · ${example.description}` : ''}
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>
        )}
      </details>
      {idea.whyThisFits && (
        <div className="mt-4 rounded-lg border-l-[3px] border-primary bg-primary/[0.06] p-3.5">
          <p className="eyebrow">Why this fits you</p>
          <p className="mt-1 text-[0.8125rem] leading-relaxed">{idea.whyThisFits}</p>
        </div>
      )}

      <div className="mt-auto">
        {/* ---- Quit data ------------------------------------------------- */}
        <div className="mt-2 border-t pt-3">
          {hasQuitData ? (
            <>
              <button
                type="button"
                onClick={() => setShowQuits((v) => !v)}
                aria-expanded={showQuits}
                className="flex w-full items-center justify-between text-left text-[0.8125rem] text-muted-foreground transition-colors hover:text-foreground"
              >
                <span>
                  <span className="tabular-nums text-foreground">{attempts}</span> tried ·{' '}
                  <span className="tabular-nums text-foreground">{quits}</span> quit
                </span>
                <ChevronDown
                  className={cn('size-3.5 transition-transform', showQuits && 'rotate-180')}
                />
              </button>
              {showQuits && (
                <ul className="mt-2 space-y-1 text-[0.8125rem] text-muted-foreground">
                  {(idea.quitBreakdown ?? []).length === 0 ? (
                    <li>No reasons recorded yet.</li>
                  ) : (
                    idea.quitBreakdown!.map((row) => (
                      <li key={row.label}>
                        {row.label} <span className="tabular-nums">({row.count})</span>
                      </li>
                    ))
                  )}
                </ul>
              )}
            </>
          ) : (
            <p className="text-[0.8125rem] text-muted-foreground">
              {attempts === 0
                ? 'No attempts yet.'
                : `${attempts} ${attempts === 1 ? 'attempt' : 'attempts'}. Too few for a rate.`}
            </p>
          )}
        </div>

        {/* ---- Source and examples --------------------------------------- */}
      </div>
      <div className="pt-4">
        {idea.id && (
          <Button asChild size="sm" className="mb-1 w-full min-h-11">
            <Link prefetch={false} href={'/ideas/' + idea.id}>
              Explore the business
            </Link>
          </Button>
        )}
        <Button
          variant={idea.id ? 'quiet' : 'default'}
          aria-label={`Choose idea · ${idea.name}`}
          onClick={() => onChoose(idea)}
          disabled={choosing}
          className="w-full min-h-11"
          size="sm"
        >
          {choosing ? 'Opening…' : idea.id ? 'Start a sprint →' : 'Choose this idea →'}
        </Button>
      </div>
    </article>
  );
}
