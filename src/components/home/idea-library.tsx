'use client';

import { Tilt } from '@/components/ui/tilt';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Search, SlidersHorizontal } from 'lucide-react';
import { IdeaCard, type IdeaCardData } from './idea-card';

import { Button } from '@/components/ui/button';
import { TTFD_LABEL } from '@/lib/idea-display';
import type { TimeToFirstDollar } from '@prisma/client';

/**
 * Tab A. Filter, sort, search, grid.
 *
 * Filtering happens on the server so the grid stays correct as the library
 * grows past a page. The first page is server-rendered and handed in, so the
 * tab has content before any JavaScript runs.
 */

type Option = { value: string; label: string };

const CATEGORIES: Option[] = [
  { value: '', label: 'Any category' },
  { value: 'SAAS', label: 'SaaS' },
  { value: 'CONTENT', label: 'Content' },
  { value: 'FREELANCE', label: 'Freelance' },
  { value: 'ECOMMERCE', label: 'E-commerce' },
  { value: 'TOOL', label: 'Tool' },
  { value: 'TEMPLATE', label: 'Template' },
  { value: 'SERVICE', label: 'Service' },
  { value: 'OTHER', label: 'Other' },
];

const DIFFICULTIES: Option[] = [
  { value: '', label: 'Any difficulty' },
  { value: 'BEGINNER', label: 'Beginner' },
  { value: 'INTERMEDIATE', label: 'Intermediate' },
  { value: 'ADVANCED', label: 'Advanced' },
];

const COSTS: Option[] = [
  { value: '', label: 'Any cost' },
  { value: 'FREE', label: 'Free' },
  { value: 'UNDER_50', label: 'Under $50' },
  { value: 'UNDER_200', label: '$50-200' },
  { value: 'OVER_200', label: 'Over $200' },
];

/*
 * Built from TTFD_LABEL rather than typed out again.
 *
 * These were a second hand-written copy of the same four labels, and the two
 * had already drifted: the card said one thing about an idea's speed and the
 * filter that selected it said another. One source, so they cannot.
 */
const SPEEDS: Option[] = [
  { value: '', label: 'Any speed' },
  ...(Object.keys(TTFD_LABEL) as TimeToFirstDollar[]).map((value) => ({
    value,
    label: TTFD_LABEL[value],
  })),
];

const SORTS: Option[] = [
  { value: 'popular', label: 'Most popular' },
  { value: 'easiest', label: 'Easiest start' },
  { value: 'fastest', label: 'Fastest to revenue' },
  { value: 'newest', label: 'Newest' },
];

function Select({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Option[];
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-label={label}
        className="min-h-11 w-full min-w-0 rounded-lg border border-input bg-card px-3 text-base sm:text-sm text-foreground transition-colors hover:border-primary/40"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function IdeaLibrary({
  initialIdeas,
  initialTotal,
}: {
  initialIdeas: IdeaCardData[];
  initialTotal: number;
}) {
  const router = useRouter();
  const [ideas, setIdeas] = React.useState(initialIdeas);
  const [total, setTotal] = React.useState(initialTotal);
  const [loading, setLoading] = React.useState(false);
  const [choosing, setChoosing] = React.useState<string | null>(null);

  const [mode, setMode] = React.useState('');
  const [category, setCategory] = React.useState('');
  const [difficulty, setDifficulty] = React.useState('');
  const [cost, setCost] = React.useState('');
  const [speed, setSpeed] = React.useState('');
  const [sort, setSort] = React.useState('popular');
  const [query, setQuery] = React.useState('');
  const [filtersOpen, setFiltersOpen] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const [retry, setRetry] = React.useState(0);
  const [more, setMore] = React.useState(false);
  const [moreFailed, setMoreFailed] = React.useState(false);
  const pending = React.useRef<AbortController | null>(null);
  const selectedParams = React.useMemo(() => {
    const params = new URLSearchParams({ sort });
    if (mode) params.set('mode', mode);
    if (category) params.set('category', category);
    if (difficulty) params.set('difficulty', difficulty);
    if (cost) params.set('cost', cost);
    if (speed) params.set('ttfd', speed);
    if (query.trim()) params.set('q', query.trim());
    return params.toString();
  }, [mode, category, difficulty, cost, speed, query, sort]);
  async function loadMore() {
    if (loading || more || failed) return;
    const controller = new AbortController();
    pending.current = controller;
    setMore(true);
    setMoreFailed(false);
    try {
      const response = await fetch('/api/ideas?' + selectedParams + '&offset=' + ideas.length, {
        signal: controller.signal,
      });
      if (!response.ok) throw new Error();
      const body = await response.json();
      if (controller.signal.aborted) return;
      const known = new Set(ideas.map((row) => row.id));
      const next = body.ideas.filter((row: IdeaCardData) => !known.has(row.id));
      if (!next.length && body.total > ideas.length) throw new Error();
      setIdeas([...ideas, ...next]);
      setTotal(body.total);
      requestAnimationFrame(() => document.getElementById('library-row-' + ideas.length)?.focus());
    } catch {
      if (!controller.signal.aborted) setMoreFailed(true);
    } finally {
      if (!controller.signal.aborted) setMore(false);
    }
  }
  React.useEffect(() => () => pending.current?.abort(), []);
  const applied = [mode, category, difficulty, cost, speed, sort !== 'popular'].filter(
    Boolean,
  ).length;

  function reset() {
    setMode('');
    setCategory('');
    setDifficulty('');
    setCost('');
    setSpeed('');
    setQuery('');
    setSort('popular');
  }

  // Skips the fetch on first render so the server-rendered page is not
  // immediately replaced by an identical client fetch.
  const first = React.useRef(true);

  React.useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }

    pending.current?.abort();
    setMore(false);
    setMoreFailed(false);
    const controller = new AbortController();
    setLoading(true);
    setFailed(false);
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(`/api/ideas?${selectedParams}`, { signal: controller.signal });
        if (!response.ok) throw new Error();
        const body = await response.json();
        if (controller.signal.aborted) return;
        setIdeas(body.ideas);
        setTotal(body.total);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 250);

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [selectedParams, retry]);

  async function choose(idea: IdeaCardData) {
    if (!idea.id) return;
    setChoosing(idea.id);
    router.push(`/begin?idea=${encodeURIComponent(idea.id)}`);
  }

  return (
    <div>
      <div role="group" aria-label="Where you work" className="mb-5 flex flex-wrap gap-2">
        {[
          ['', 'All ideas'],
          ['remote', 'Remote'],
          ['local', 'In person'],
          ['hybrid', 'Hybrid'],
        ].map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={mode === value}
            onClick={() => setMode(value!)}
            className="min-h-11 rounded-full border px-4 text-sm transition-colors hover:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
          >
            {label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2 sm:gap-3">
        <div className="relative min-w-[8rem] flex-1 lg:min-w-[14rem]">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search ideas"
            aria-label="Search ideas"
            className="min-h-11 w-full min-w-0 rounded-lg border border-input bg-card pl-9 pr-3 text-base sm:text-sm transition-shadow focus:shadow-glow"
          />
        </div>
        <button
          type="button"
          aria-expanded={filtersOpen}
          aria-controls="idea-filters"
          className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-input bg-card px-3 text-sm font-medium md:hidden"
          onClick={() => setFiltersOpen((open) => !open)}
        >
          <SlidersHorizontal aria-hidden className="size-4" />
          Filters{applied > 0 && ' (' + applied + ')'}
        </button>
        <div
          id="idea-filters"
          className={
            (filtersOpen ? 'grid' : 'hidden') +
            ' w-full gap-3 sm:grid-cols-2 md:grid md:grid-cols-3 lg:grid-cols-5'
          }
        >
          <Select label="Category" value={category} onChange={setCategory} options={CATEGORIES} />
          <Select
            label="Difficulty"
            value={difficulty}
            onChange={setDifficulty}
            options={DIFFICULTIES}
          />
          <Select label="Cost" value={cost} onChange={setCost} options={COSTS} />
          <Select label="First revenue" value={speed} onChange={setSpeed} options={SPEEDS} />
          <Select label="Sort by" value={sort} onChange={setSort} options={SORTS} />
        </div>
      </div>

      <div className="mt-3 flex min-h-11 flex-wrap items-center justify-between gap-2">
        <p className="eyebrow" role="status">
          {loading
            ? 'Filtering'
            : failed
              ? 'Previous results'
              : total > ideas.length
                ? `Showing ${ideas.length} of ${total} ideas`
                : `${total} ${total === 1 ? 'idea' : 'ideas'}`}
        </p>
        {(query || applied > 0) && (
          <button
            type="button"
            className="text-sm font-medium text-primary underline underline-offset-4"
            onClick={reset}
          >
            Clear filters
          </button>
        )}
      </div>
      <p className="mb-4 text-[.8125rem] leading-5 text-muted-foreground">
        Research is automated. Review the sources in each guide. Costs and timing are estimates.
      </p>
      {failed && (
        <p role="alert" className="my-3 text-sm text-destructive">
          Couldn’t refresh the library.{' '}
          <button className="underline" onClick={() => setRetry((value) => value + 1)}>
            Try again
          </button>
        </p>
      )}

      {ideas.length === 0 && !loading && !failed ? (
        <div className="mt-3 rounded-xl border border-dashed p-6 sm:p-12 text-center">
          <div className="dotfield mx-auto mb-5 h-16 w-16 rounded-lg opacity-50" />
          <p className="text-[0.9375rem]">Nothing matches those filters.</p>
        </div>
      ) : (
        <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {ideas.map((idea, index) => (
            <div
              key={idea.id ?? idea.name}
              id={'library-row-' + index}
              tabIndex={-1}
              className="min-w-0 scroll-mt-20 rounded-2xl"
            >
              <Tilt className="h-full" max={4}>
                <IdeaCard idea={idea} onChoose={choose} choosing={choosing === idea.id} />
              </Tilt>
            </div>
          ))}
        </div>
      )}
      {ideas.length < total && !failed && (
        <div className="mt-8 text-center">
          {moreFailed && (
            <p role="alert" className="mb-3 text-sm text-destructive">
              Couldn’t load more ideas. Try again.
            </p>
          )}
          <Button variant="outline" disabled={loading || more} onClick={loadMore}>
            {more ? 'Loading ideas…' : `Show ${Math.min(24, total - ideas.length)} more ideas`}
          </Button>
          <p className="mt-3 text-sm text-muted-foreground">
            {ideas.length} of {total} ideas
          </p>
        </div>
      )}
    </div>
  );
}
