'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { IdeaLibrary } from './idea-library';
import dynamic from 'next/dynamic';
import type { IdeaCardData } from './idea-card';
import { Button } from '@/components/ui/button';
import { stageIdea } from '@/lib/idea-handoff';
import { cn } from '@/lib/utils';

const IdeaFinder = dynamic(() => import('./idea-finder').then((m) => m.IdeaFinder), {
  loading: () => (
    <p role="status" className="py-5 text-sm text-muted-foreground">
      Loading questions…
    </p>
  ),
});

const TABS = [
  { id: 'library', n: '01', label: 'Browse' },
  { id: 'finder', n: '02', label: 'Find my fit' },
  { id: 'own', n: '03', label: 'My idea' },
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
  // Keep searches, questionnaire results and drafts in this page only.
  const [finderVisited, setFinderVisited] = React.useState(false);
  function selectTab(id: TabId) {
    if (id === 'finder') setFinderVisited(true);
    setActive(id);
  }
  const tabRefs = React.useRef<Array<HTMLButtonElement | null>>([]);
  // Roving focus, so the tab strip behaves the way a tab strip should.
  function onKeyDown(event: React.KeyboardEvent, index: number) {
    const vertical = window.matchMedia('(max-width: 639px)').matches;
    const delta =
      event.key === 'ArrowRight' || (vertical && event.key === 'ArrowDown')
        ? 1
        : event.key === 'ArrowLeft' || (vertical && event.key === 'ArrowUp')
          ? -1
          : 0;
    if (!delta && event.key !== 'Home' && event.key !== 'End') return;
    event.preventDefault();
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? TABS.length - 1
          : (index + delta + TABS.length) % TABS.length;
    selectTab(TABS[next]!.id);
    tabRefs.current[next]?.focus();
  }

  return (
    <div>
      <div role="tablist" aria-label="How to pick an idea" className="flex gap-1 border-b sm:gap-6">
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
            onClick={() => selectTab(tab.id)}
            onKeyDown={(event) => onKeyDown(event, index)}
            className={cn(
              'flex min-h-12 flex-1 items-center justify-center gap-2 border-b-2 px-1 py-2 text-center sm:flex-none sm:py-3',
              'transition-all duration-300 ease-expo',
              active === tab.id
                ? 'border-primary text-primary'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            <span aria-hidden className="stat hidden text-xs sm:inline">
              {tab.n}
            </span>
            <span className="text-[.81rem] font-semibold sm:text-sm">{tab.label}</span>
          </button>
        ))}
      </div>

      <div className="pt-5">
        <div
          role="tabpanel"
          id="panel-library"
          aria-labelledby="tab-library"
          hidden={active !== 'library'}
        >
          <h2 className="sr-only">Researched ideas</h2>
          <IdeaLibrary initialIdeas={initialIdeas} initialTotal={initialTotal} />
        </div>

        <div
          role="tabpanel"
          id="panel-finder"
          aria-labelledby="tab-finder"
          hidden={active !== 'finder'}
        >
          {finderVisited && (
            <div style={{ animation: 'fade-up var(--dur-base) var(--ease-out-expo) both' }}>
              <IdeaFinder />
            </div>
          )}
        </div>

        <div role="tabpanel" id="panel-own" aria-labelledby="tab-own" hidden={active !== 'own'}>
          <OwnIdea />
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
    stageIdea(trimmed);
    router.push('/begin?draft=1');
  }

  return (
    <form onSubmit={submit} className="max-w-[38rem]">
      <label htmlFor="own-idea" className="eyebrow block">
        Describe your idea
      </label>
      <p className="mt-1.5 text-[0.875rem] text-muted-foreground">
        Tell us what you’ll build and who it’s for. Without research links, your idea may score
        lower on market evidence.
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
        {submitting ? 'Opening…' : 'Continue with my idea'}
      </Button>
    </form>
  );
}
