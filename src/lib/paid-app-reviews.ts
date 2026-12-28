import { buyerTask } from './problem-discovery';

type Entry = {
  id?: { label?: string; attributes?: { 'im:id'?: string } };
  'im:name'?: { label?: string };
  'im:price'?: { attributes?: { amount?: string; currency?: string } };
  summary?: { label?: string };
  updated?: { label?: string };
  author?: { uri?: { label?: string } };
  content?: { label?: string };
};

// Chart placement and public reviews do not establish individual payment.
// Keep these leads out of the purchase-qualified pool.
export async function paidAppReviews(
  read: (url: string) => Promise<string>,
  now: number,
  warnings: string[],
) {
  const base = 'https://itunes.apple.com/us/rss/';
  const apps = new Map<string, { row: Entry; rank: number; ipad: boolean }>();
  const seen = new Set<string>();
  const leads = [];
  let reviews = 0,
    feeds = 0,
    failures = 0,
    consecutiveFailures = 0;
  async function load(path: string) {
    const data = JSON.parse(await read(base + path + '/json'));
    if (!data.feed) throw Error('invalid feed');
    const entry = data.feed.entry;
    // Apple's RSS JSON represents exactly one review as an object.
    if (entry != null && !Array.isArray(entry) && !entry.id?.label) throw Error('invalid feed');
    consecutiveFailures = 0;
    return (Array.isArray(entry) ? entry : entry ? [entry] : []) as Entry[];
  }
  const pause = (err: unknown) => {
    failures++;
    return (
      ++consecutiveFailures >= 3 ||
      failures >= 10 ||
      (err instanceof Error && /^(403|429)$/.test(err.message))
    );
  };
  for (const chart of [
    'toppaidapplications/limit=50/genre=6000',
    'toppaidapplications/limit=50/genre=6007',
    'toppaidipadapplications/limit=50/genre=6000',
    'toppaidipadapplications/limit=50/genre=6007',
    'toppaidapplications/limit=50/genre=6002',
    'toppaidapplications/limit=50/genre=6008',
    'toppaidapplications/limit=50/genre=6027',
  ]) {
    try {
      const rows = await load(chart);
      if (!rows.length) throw Error('empty chart');
      for (const [rank, row] of rows.slice(0, 25).entries()) {
        const id = row.id?.attributes?.['im:id'];
        const price = row['im:price']?.attributes;
        if (
          id &&
          /^\d+$/.test(id) &&
          price?.currency === 'USD' &&
          Number(price.amount) > 0 &&
          row['im:name']?.label &&
          !/neuro|github/i.test(row['im:name'].label) &&
          !apps.has(id)
        )
          apps.set(id, { row, rank, ipad: chart.startsWith('toppaidipadapplications') });
      }
    } catch (err) {
      if (pause(err)) {
        apps.clear();
        break;
      }
    }
  }
  const start = Date.now();
  // Interleave charts so a timeout cannot starve the second category.
  let ipadFeeds = 0;
  for (const [id, { row: app, ipad }] of [...apps].sort((a, b) => a[1].rank - b[1].rank)) {
    if (Date.now() - start > 195000) {
      warnings.push('Apple review time limit');
      break;
    }
    try {
      await new Promise((resolve) => setTimeout(resolve, 450));
      const rows = await load('customerreviews/id=' + id + '/sortBy=mostRecent');
      feeds++;
      if (ipad) ipadFeeds++;
      for (const row of rows) {
        const author = row.author?.uri?.label;
        const date = Date.parse(row.updated?.label ?? '') / 1000;
        const body = row.content?.label;
        const review = row.id?.label;
        if (
          !author ||
          !/^https:\/\/itunes\.apple\.com\/us\/reviews\/id\d+$/.test(author) ||
          !review ||
          !/^\d+$/.test(review) ||
          !body ||
          !(date <= now && date >= now - 730 * 86400) ||
          seen.has(author) ||
          seen.has(review) ||
          seen.has(body.trim().toLowerCase())
        )
          continue;
        seen.add(author);
        seen.add(review);
        seen.add(body.trim().toLowerCase());
        reviews++;
        const product = app['im:name']!.label!;
        const match = buyerTask(body, product, app.summary?.label ?? '');
        if (match)
          leads.push({
            product,
            task: match.task,
            kind: match.kind,
            date: new Date(date * 1000).toISOString().slice(0, 10),
            url:
              'https://apps.apple.com/us/app/id' +
              id +
              '?see-all=reviews&platform=' +
              (ipad ? 'ipad' : 'iphone') +
              '&reviewId=' +
              review,
          });
      }
    } catch (err) {
      if (pause(err)) break;
    }
  }
  if (failures || !reviews)
    warnings.push('Apple reviews incomplete · ' + failures + ' failed requests');
  return { apps: apps.size, feeds, ipadFeeds, reviews, leads };
}
