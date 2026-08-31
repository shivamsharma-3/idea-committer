'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { IdeaLibrary } from './idea-library';
import { IdeaFinder } from './idea-finder';
import type { IdeaCardData } from './idea-card';
import { Button } from '@/components/ui/button';
import { getSessionId } from '@/lib/session-id';
import { cn } from '@/lib/utils';

const TABS = [
  { id: 'library', n: '01', label: 'Researched library' },
  { id: 'finder', n: '02', label: 'Build me one' },
  { id: 'own', n: '03', label: 'I have my own' },
] as const;

type TabId = (typeof TABS)[number]['id'];

export function HomeTabs({
  initialIdeas,
  initialTotal,
}: {
  initialIdeas: IdeaCardData[];
  initialTotal: number;
}) {
  const [active, setActive] = React.useState<TabId>('library');
  const tabRefs = React.useRef<Array<HTMLButtonElement | null>>([]);
  // Roving focus, so the tab strip behaves the way a tab strip should.
  function onKeyDown(event: React.KeyboardEvent, index: number) {
    const delta = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (delta === 0) return;
    event.preventDefault();
    const next = (index + delta + TABS.length) % TABS.length;
    setActive(TABS[next]!.id);
    tabRefs.current[next]?.focus();
  }

  return (
    <div>
      <div
        role="tablist"
        aria-label="How to pick an idea"
        className="flex flex-wrap gap-2"
      >
        {TABS.map((tab, index) => (
          <button
            key={tab.id}
            ref={(node) => {
              tabRefs.current[index] = node;
            }}
            role="tab"
            id={`tab-${tab.id}`}
            aria-selected={active === tab.id}
            aria-controls={`panel-${tab.id}`}
            tabIndex={active === tab.id ? 0 : -1}
            onClick={() => setActive(tab.id)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={cn(
              'flex items-baseline gap-2 rounded-full border px-4 py-2.5 text-left',
              'transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]',
              active === tab.id
                ? 'border-transparent bg-gradient-to-br from-primary to-primary-bright text-primary-foreground shadow-glow'
                : 'text-muted-foreground hover:border-primary/40 hover:bg-primary/[0.06] hover:text-foreground',
            )}
          >
            <span className="stat text-[0.6875rem] opacity-60">{tab.n}</span>
            <span className="font-mono text-[0.6875rem] uppercase tracking-[0.12em]">
              {tab.label}
            </span>
          </button>
        ))}
      </div>

      <div className="pt-8">
        <div
          role="tabpanel"
          id="panel-library"
          aria-labelledby="tab-library"
          hidden={active !== 'library'}
        >
          {active === 'library' && (
            <div style={{ animation: 'rise-in var(--dur-base) var(--ease-mech) both' }}>
              <IdeaLibrary initialIdeas={initialIdeas} initialTotal={initialTotal} />
            </div>
          )}
        </div>

        <div
          role="tabpanel"
          id="panel-finder"
          aria-labelledby="tab-finder"
          hidden={active !== 'finder'}
        >
          {active === 'finder' && (
            <div style={{ animation: 'rise-in var(--dur-base) var(--ease-mech) both' }}>
              <IdeaFinder />
            </div>
          )}
        </div>

        <div role="tabpanel" id="panel-own" aria-labelledby="tab-own" hidden={active !== 'own'}>
          {active === 'own' && (
            <div style={{ animation: 'rise-in var(--dur-base) var(--ease-mech) both' }}>
              <OwnIdea />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Tab C. One box, straight into scoring. */
function OwnIdea() {
  const router = useRouter();
  const [idea, setIdea] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);

  const trimmed = idea.trim();
  const tooShort = trimmed.length > 0 && trimmed.length < 20;
  const valid = trimmed.length >= 20 && trimmed.length <= 500;

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!valid) return;
    setSubmitting(true);
    const params = new URLSearchParams({ s: getSessionId(), idea: trimmed });
    router.push(`/score?${params}`);
  }

  return (
    <form onSubmit={submit} className="max-w-[38rem]">
      <label htmlFor="own-idea" className="eyebrow block">
        Describe your idea
      </label>
      <p className="mt-1.5 text-[0.875rem] text-muted-foreground">
        Your own idea does not come with validation data, so it will score lower on market
        evidence than a library idea. That is not a judgement, it is just what we can and cannot
        check.
      </p>
      <textarea
        id="own-idea"
        rows={5}
        value={idea}
        onChange={(event) => setIdea(event.target.value)}
        maxLength={500}
        placeholder="A booking tool for tattoo artists that handles deposits and no-shows."
        className="mt-3 w-full rounded-xl border border-input bg-card p-4 text-[0.9375rem] leading-relaxed transition-shadow focus:shadow-glow"
      />
      <div className="mt-2 flex items-center justify-between font-mono text-[0.6875rem] uppercase tracking-[0.1em] text-muted-foreground">
        <span>{tooShort ? `${20 - trimmed.length} more characters` : ''}</span>
        <span className="stat">{trimmed.length}/500</span>
      </div>
      <Button type="submit" className="mt-4" disabled={!valid || submitting}>
        {submitting ? 'Scoring' : 'Score my idea'}
      </Button>
    </form>
  );
}
