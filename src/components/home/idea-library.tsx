'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Search } from 'lucide-react';
import { IdeaCard, type IdeaCardData } from './idea-card';
import { Button } from '@/components/ui/button';
import { getSessionId } from '@/lib/session-id';
import { Reveal } from '@/components/ui/reveal';
import { Tilt } from '@/components/ui/tilt';
import { TTFD_LABEL } from '@/lib/ideas';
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
    <label className="flex flex-col gap-1">
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-label={label}
        className="h-10 rounded-lg border border-input bg-card px-3 font-mono text-[0.6875rem] uppercase tracking-[0.08em] text-foreground transition-colors hover:border-primary/40"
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

  const [category, setCategory] = React.useState('');
  const [difficulty, setDifficulty] = React.useState('');
  const [cost, setCost] = React.useState('');
  const [speed, setSpeed] = React.useState('');
  const [sort, setSort] = React.useState('popular');
  const [query, setQuery] = React.useState('');

  // Skips the fetch on first render so the server-rendered page is not
  // immediately replaced by an identical client fetch.
  const first = React.useRef(true);

  React.useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      const params = new URLSearchParams();
      if (category) params.set('category', category);
      if (difficulty) params.set('difficulty', difficulty);
      if (cost) params.set('cost', cost);
      if (speed) params.set('ttfd', speed);
      if (query.trim()) params.set('q', query.trim());
      params.set('sort', sort);

      try {
        const response = await fetch(`/api/ideas?${params}`, { signal: controller.signal });
        if (response.ok) {
          const body = await response.json();
          setIdeas(body.ideas);
          setTotal(body.total);
        }
      } catch {
        // Aborted or offline. Keep whatever is on screen.
      } finally {
        setLoading(false);
      }
    }, 250);

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [category, difficulty, cost, speed, sort, query]);

  async function choose(idea: IdeaCardData) {
    if (!idea.id) return;
    setChoosing(idea.id);
    // Scoring for a library idea needs two more answers, so it happens on the
    // score page rather than here.
    const sessionId = getSessionId();
    router.push(`/score/${idea.id}?s=${encodeURIComponent(sessionId)}`);
  }

  return (
    <div>
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
        <div className="relative flex-1 sm:min-w-[14rem]">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search ideas"
            aria-label="Search ideas"
            className="h-10 w-full rounded-lg border border-input bg-card pl-9 pr-3 font-mono text-[0.6875rem] uppercase tracking-[0.08em] transition-shadow focus:shadow-glow"
          />
        </div>
        <Select label="Category" value={category} onChange={setCategory} options={CATEGORIES} />
        <Select label="Difficulty" value={difficulty} onChange={setDifficulty} options={DIFFICULTIES} />
        <Select label="Cost" value={cost} onChange={setCost} options={COSTS} />
        <Select label="First revenue" value={speed} onChange={setSpeed} options={SPEEDS} />
        <Select label="Sort by" value={sort} onChange={setSort} options={SORTS} />
      </div>

      <p className="eyebrow mt-4" aria-live="polite">
        {loading ? 'Filtering' : `${total} ${total === 1 ? 'idea' : 'ideas'}`}
      </p>

      {ideas.length === 0 && !loading ? (
        <div className="mt-8 rounded-xl border border-dashed p-12 text-center"><div className="dotfield mx-auto mb-5 h-16 w-16 rounded-lg opacity-50" />
          <p className="text-[0.9375rem]">Nothing matches those filters.</p>
          <Button
            variant="outline"
            size="sm"
            className="mt-4"
            onClick={() => {
              setCategory('');
              setDifficulty('');
              setCost('');
              setSpeed('');
              setQuery('');
            }}
          >
            Clear filters
          </Button>
        </div>
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {ideas.map((idea, index) => (
            <Reveal key={idea.id ?? idea.name} delay={Math.min(index, 8) * 45}>
              <Tilt className="h-full">
                <IdeaCard idea={idea} onChoose={choose} choosing={choosing === idea.id} />
              </Tilt>
            </Reveal>
          ))}
        </div>
      )}
    </div>
  );
}
