/**
 * Where the daily research actually looks.
 *
 * Until now the research run fetched nothing at all - it was pure model
 * recall, which is why every idea it produced was honestly labelled "Model
 * research, pending human verification". There was no evidence behind any of
 * them because no evidence had been gathered.
 *
 * These are the sources that answer without a key, an account, or an approval
 * queue, all verified reachable before being added:
 *
 *   Hacker News (Algolia)  people describing things they wish existed
 *   Product Hunt (RSS)     what shipped, and what it competes with
 *   GitHub                 what developers are building right now
 *   Stack Exchange         what ordinary people are stuck on, across a
 *                          rotating set of NON-developer communities
 *   Lobste.rs              a smaller, higher-signal HN
 *
 * Reddit is deliberately absent. It is the richest source for this job, but
 * self-service app registration closed in late 2025 - every client now needs
 * manual approval - and the free tier is non-commercial only, which this is
 * not. Paid access starts at $0.24/1k calls if that ever changes.
 *
 * Every source is independent and failure-isolated. One 403, one timeout, one
 * changed feed format degrades that source to zero results and the run
 * continues on whatever answered. A morning job that dies because one website
 * is having a bad day is not a morning job.
 */

/** A single observed thing somebody said, wanted, or built. */
export type Signal = {
  source: string;
  title: string;
  /** Trimmed. The model gets excerpts, never whole threads. */
  text: string;
  url: string;
  /** Upvotes, points, stars - whatever that source counts. Comparable only within a source. */
  weight: number;
};

/**
 * Ceilings on what reaches the model.
 *
 * Sized against the 8,000 tokens-per-minute free tier, not by taste. The first
 * grounded run sent 40 signals at 400 characters and came back 413: evidence
 * alone was ~5,000 tokens before the system prompt, the avoid-list and the
 * 3,200-token reply were counted. Roughly 70 tokens per signal at 240
 * characters, so the evidence block below is about 1,100.
 */
const EXCERPT = 240;
const PER_SOURCE = 8;
const TIMEOUT_MS = 12_000;

const UA = 'idea-committer/1.0 (daily idea research; contact ideacommitter@gmail.com)';

function clean(input: string | null | undefined): string {
  if (!input) return '';
  return input
    .replace(/<[^>]*>/g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, EXCERPT);
}

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': UA, Accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

async function getText(url: string): Promise<string | null> {
  try {
    const response = await fetch(url, {
      headers: { 'User-Agent': UA },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: 'follow',
    });
    if (!response.ok) return null;
    return await response.text();
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Hacker News
// ---------------------------------------------------------------------------

/**
 * Phrases people use immediately before describing an unmet need. Searched as
 * exact strings, which is the whole trick: "I wish there was" surfaces wants,
 * where a topic search surfaces opinions.
 */
const WANT_PHRASES = [
  '"i wish there was"',
  '"why is there no"',
  '"someone should build"',
  '"i would pay for"',
];

async function hackerNews(): Promise<Signal[]> {
  const since = Math.floor(Date.now() / 1000) - 14 * 86400;
  const out: Signal[] = [];

  for (const phrase of WANT_PHRASES) {
    const data = await getJson<{
      hits: Array<{
        objectID: string;
        comment_text?: string;
        story_title?: string;
        title?: string;
        points?: number;
      }>;
    }>(
      `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(phrase)}` +
        `&tags=comment&numericFilters=created_at_i>${since}&hitsPerPage=6`,
    );

    for (const hit of data?.hits ?? []) {
      const text = clean(hit.comment_text);
      if (text.length < 80) continue;
      out.push({
        source: 'Hacker News',
        title: clean(hit.story_title ?? hit.title) || 'Hacker News comment',
        text,
        url: `https://news.ycombinator.com/item?id=${hit.objectID}`,
        weight: hit.points ?? 0,
      });
    }
  }

  return out.slice(0, PER_SOURCE);
}

// ---------------------------------------------------------------------------
// Product Hunt - what shipped recently, i.e. what a new idea competes with
// ---------------------------------------------------------------------------

async function productHunt(): Promise<Signal[]> {
  const xml = await getText('https://www.producthunt.com/feed');
  if (!xml) return [];

  // Atom, not RSS: <entry> rather than <item>, and the link is an href
  // attribute rather than element text. Parsed as RSS this returned zero rows
  // while the fetch itself reported a perfectly healthy 200.
  const entries = xml.split(/<entry>/).slice(1, PER_SOURCE + 1);
  const out: Signal[] = [];

  for (const entry of entries) {
    const title = clean(/<title>([\s\S]*?)<\/title>/.exec(entry)?.[1]);
    const link =
      /<link[^>]*rel="alternate"[^>]*href="([^"]+)"/.exec(entry)?.[1] ??
      /<link[^>]*href="([^"]+)"/.exec(entry)?.[1] ??
      '';
    const body = clean(/<content[^>]*>([\s\S]*?)<\/content>/.exec(entry)?.[1]);
    if (!title || !link) continue;
    out.push({ source: 'Product Hunt', title, text: body || title, url: link, weight: 0 });
  }

  return out;
}

// ---------------------------------------------------------------------------
// GitHub - what people are building, weighted by stars gained
// ---------------------------------------------------------------------------

async function github(): Promise<Signal[]> {
  const since = new Date(Date.now() - 30 * 86400_000).toISOString().slice(0, 10);
  const data = await getJson<{
    items: Array<{
      full_name: string;
      description: string | null;
      html_url: string;
      stargazers_count: number;
    }>;
  }>(
    `https://api.github.com/search/repositories?q=${encodeURIComponent(
      `created:>${since} stars:>150`,
    )}&sort=stars&order=desc&per_page=${PER_SOURCE}`,
  );

  return (data?.items ?? [])
    .filter((repo) => repo.description)
    .map((repo) => ({
      source: 'GitHub',
      title: repo.full_name,
      text: clean(repo.description),
      url: repo.html_url,
      weight: repo.stargazers_count,
    }));
}

// ---------------------------------------------------------------------------
// Stack Exchange - what people are repeatedly stuck on
// ---------------------------------------------------------------------------

/**
 * Stack Exchange sites worth asking, deliberately NOT stackoverflow.
 *
 * The first grounded run produced nothing but developer tools - an iOS
 * emulator, a repo CLI wrapper, a markdown converter - and the quality gate
 * cut almost all of it for weak niche specificity. That was not the model's
 * fault: four of the five sources were developer communities, so developer
 * problems were the only problems it could see.
 *
 * These are ordinary people with money and recurring irritations, which is the
 * raw material this library actually wants. Same free API, no key.
 */
const SE_SITES = [
  'freelancing',
  'workplace',
  'photo',
  'diy',
  'gardening',
  'money',
  'woodworking',
  'writers',
] as const;

/** Rotates by day, so consecutive runs do not see the same three sites. */
function sitesForToday(count = 3): string[] {
  const day = Math.floor(Date.now() / 86_400_000);
  return Array.from({ length: count }, (_, i) => SE_SITES[(day + i) % SE_SITES.length]!);
}

async function stackExchange(): Promise<Signal[]> {
  const from = Math.floor(Date.now() / 1000) - 30 * 86400;
  const perSite = Math.max(2, Math.floor(PER_SOURCE / 3));

  const results = await Promise.allSettled(
    sitesForToday().map(async (site) => {
      const data = await getJson<{
        items: Array<{ title: string; link: string; score: number; view_count: number }>;
      }>(
        'https://api.stackexchange.com/2.3/questions?order=desc&sort=votes' +
          `&fromdate=${from}&site=${site}&pagesize=${perSite}&filter=default`,
      );

      return (data?.items ?? []).map((q) => ({
        source: `Stack Exchange (${site})`,
        title: clean(q.title),
        text: `Asked in the ${site} community, voted up ${q.score} times and viewed ${q.view_count} times.`,
        url: q.link,
        weight: q.score,
      }));
    }),
  );

  return results.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
}

// ---------------------------------------------------------------------------
// Lobste.rs - smaller and higher signal than HN
// ---------------------------------------------------------------------------

async function lobsters(): Promise<Signal[]> {
  const data = await getJson<
    Array<{ title: string; url: string; short_id_url: string; score: number; description?: string }>
  >('https://lobste.rs/newest.json');

  return (data ?? []).slice(0, PER_SOURCE).map((story) => ({
    source: 'Lobsters',
    title: clean(story.title),
    text: clean(story.description) || clean(story.title),
    url: story.short_id_url || story.url,
    weight: story.score ?? 0,
  }));
}

// ---------------------------------------------------------------------------

const SOURCES: Array<{ name: string; run: () => Promise<Signal[]> }> = [
  { name: 'Hacker News', run: hackerNews },
  { name: 'Product Hunt', run: productHunt },
  { name: 'GitHub', run: github },
  { name: 'Stack Exchange', run: stackExchange },
  { name: 'Lobsters', run: lobsters },
];

export type GatherResult = {
  signals: Signal[];
  /** Per-source counts, so a silently dead source shows up in the run log. */
  bySource: Record<string, number>;
  failed: string[];
};

/**
 * Fetches every source in parallel and returns whatever answered.
 *
 * `allSettled`, not `all`: one rejection must not take the morning down with
 * it. A source that fails contributes zero signals and its name to `failed`,
 * which is what makes a quietly-broken feed visible in the run record instead
 * of just thinning the results.
 */
export async function gatherSignals(): Promise<GatherResult> {
  const settled = await Promise.allSettled(SOURCES.map((source) => source.run()));

  const signals: Signal[] = [];
  const bySource: Record<string, number> = {};
  const failed: string[] = [];

  settled.forEach((result, index) => {
    const name = SOURCES[index]!.name;
    if (result.status === 'fulfilled' && result.value.length > 0) {
      signals.push(...result.value);
      bySource[name] = result.value.length;
    } else {
      bySource[name] = 0;
      failed.push(name);
    }
  });

  return { signals, bySource, failed };
}
