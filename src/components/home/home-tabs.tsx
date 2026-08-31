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
  { id: 'library', label: 'Proven ideas' },
  { id: 'finder', label: 'Find your idea' },
  { id: 'own', label: 'I have my own' },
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
  const indicatorRef = React.useRef<HTMLSpanElement | null>(null);

  /*
   * The indicator is positioned from live button geometry rather than from a
   * hardcoded width, so it stays correct once the webfont swaps in, when the
   * container resizes, and if a label ever changes length.
   */
  React.useLayoutEffect(() => {
    const index = TABS.findIndex((tab) => tab.id === active);
    const button = tabRefs.current[index];
    const indicator = indicatorRef.current;
    if (!button || !indicator) return;

    const place = () => {
      indicator.style.setProperty('--tab-left', `${button.offsetLeft}px`);
      indicator.style.setProperty('--tab-width', `${button.offsetWidth}px`);
    };

    place();
    const observer = new ResizeObserver(place);
    observer.observe(button);
    return () => observer.disconnect();
  }, [active]);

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
        className="relative flex gap-1 border-b border-border"
      >
        {/*
          One indicator that slides, rather than a border toggled per button.
          The movement is what tells you the three panels are siblings.
        */}
        <span
          ref={indicatorRef}
          aria-hidden
          className="pointer-events-none absolute -bottom-px h-0.5 bg-foreground transition-[left,width] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]"
          style={{ left: 'var(--tab-left, 0px)', width: 'var(--tab-width, 0px)' }}
        />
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
              'relative px-3 py-2.5 text-[0.875rem] font-medium',
              'transition-colors duration-300 ease-[cubic-bezier(0.25,1,0.5,1)]',
              active === tab.id
                ? 'text-foreground'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="pt-7">
        <div
          role="tabpanel"
          id="panel-library"
          aria-labelledby="tab-library"
          hidden={active !== 'library'}
        >
          {active === 'library' && (
            <div style={{ animation: 'fade-up var(--dur-base) var(--ease-out-expo) both' }}>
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
            <div style={{ animation: 'fade-up var(--dur-base) var(--ease-out-expo) both' }}>
              <IdeaFinder />
            </div>
          )}
        </div>

        <div role="tabpanel" id="panel-own" aria-labelledby="tab-own" hidden={active !== 'own'}>
          {active === 'own' && (
            <div style={{ animation: 'fade-up var(--dur-base) var(--ease-out-expo) both' }}>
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
      <label htmlFor="own-idea" className="block text-[0.9375rem] font-medium">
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
        className="mt-3 w-full rounded-lg border border-input bg-card p-3.5 text-[0.9375rem] leading-relaxed transition-shadow duration-300 focus:shadow-glow"
      />
      <div className="mt-2 flex items-center justify-between text-[0.8125rem] text-muted-foreground">
        <span>{tooShort ? `${20 - trimmed.length} more characters` : ''}</span>
        <span className="tabular-nums">{trimmed.length}/500</span>
      </div>
      <Button type="submit" className="mt-4" disabled={!valid || submitting}>
        {submitting ? 'Scoring' : 'Score my idea'}
      </Button>
    </form>
  );
}
