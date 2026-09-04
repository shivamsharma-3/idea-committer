/**
 * The window every figure on the dashboard is read through.
 *
 * The distinction that matters here is FLOW versus STOCK, and the dashboard
 * has to be honest about which is which. Page views, signups and deliverables
 * are flows: "how many in the last day" is a real question. Total accounts, the
 * completion rate and the number of open safety cases are stocks - they are
 * true as of now and a window does not apply to them. Quietly filtering a stock
 * by a date range produces a number that looks like the metric and is not, so
 * the panels say which they are.
 */

export const RANGES = ['24h', '7d', '30d', '90d', 'all'] as const;
export type Range = (typeof RANGES)[number];

export const RANGE_LABEL: Record<Range, string> = {
  '24h': 'Last 24 hours',
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  '90d': 'Last 90 days',
  all: 'All time',
};

/** Short form, for chart corners where the panel title carries the context. */
export const RANGE_SHORT: Record<Range, string> = {
  '24h': '24h',
  '7d': '7d',
  '30d': '30d',
  '90d': '90d',
  all: 'all',
};

export function parseRange(value: string | undefined): Range {
  return RANGES.includes(value as Range) ? (value as Range) : '7d';
}

export type Window = {
  range: Range;
  /** Null for 'all', which has no lower bound. */
  since: Date | null;
  /**
   * Hourly buckets under a day, daily above it. A 24-hour window drawn in daily
   * buckets is one or two points, which is not a chart; a 90-day window drawn
   * hourly is 2,160 points across 300 pixels, which is a smear.
   */
  grain: 'hour' | 'day';
  /** How many buckets the series should contain. */
  buckets: number;
};

export function windowFor(range: Range, now = new Date()): Window {
  switch (range) {
    case '24h':
      return { range, since: new Date(now.getTime() - 24 * 3_600_000), grain: 'hour', buckets: 24 };
    case '7d':
      return { range, since: new Date(now.getTime() - 6 * 86_400_000), grain: 'day', buckets: 7 };
    case '30d':
      return { range, since: new Date(now.getTime() - 29 * 86_400_000), grain: 'day', buckets: 30 };
    case '90d':
      return { range, since: new Date(now.getTime() - 89 * 86_400_000), grain: 'day', buckets: 90 };
    case 'all':
    default:
      // A year of daily buckets is the practical ceiling for one plot. Older
      // rows still count toward the totals; they just do not each get a pixel.
      return { range, since: null, grain: 'day', buckets: 365 };
  }
}

/** The bucket key an instant falls in. Hour keys keep the day prefix. */
export function bucketKey(date: Date, grain: 'hour' | 'day'): string {
  const iso = date.toISOString();
  return grain === 'hour' ? iso.slice(0, 13) : iso.slice(0, 10);
}

/** Every bucket in the window, including the empty ones. */
export function bucketSkeleton(win: Window, now = new Date()): string[] {
  const step = win.grain === 'hour' ? 3_600_000 : 86_400_000;
  const start = win.since ?? new Date(now.getTime() - (win.buckets - 1) * step);
  return Array.from({ length: win.buckets }, (_, i) =>
    bucketKey(new Date(start.getTime() + i * step), win.grain),
  );
}

/** A bucket key rendered for a tooltip. */
export function formatBucket(key: string, grain: 'hour' | 'day'): string {
  if (grain === 'hour') {
    const date = new Date(`${key}:00:00Z`);
    return date.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric' });
  }
  return new Date(`${key}T00:00:00Z`).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
  });
}
