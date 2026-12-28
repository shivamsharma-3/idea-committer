import { paidAppReviews } from './paid-app-reviews';
import type { Vectors } from './task-similarity';
import { embedPortable } from './portable-encoder';
import { type BuyerSignal, discoverProblems } from './problem-discovery';
import { buyerTask, scanCharts } from './paid-tasks';
import { levels } from './purchase-evidence';
type Read = (url: string) => Promise<string>;
const text = (s: string) =>
  s
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(?:amp|#38);/g, '&')
    .replace(/&(?:#39|rsquo;?)|’/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
const exclude =
  /neuro\w*|github|malware|phishing|hacking|exploit|vulnerabilit|web-security|spyware|adult|crypto|scrap(?:ing|er)|captcha|backlinks?|guest-post|lead-scrap|spam|passwords?|penetration-test/i;
const appBase = 'https://appsumo.com';
const serviceBase = 'https://www.peopleperhour.com';
const positive = (id: unknown) => typeof id === 'number' && Number.isSafeInteger(id) && id > 0;
type Review = {
  id: number;
  user_id: number;
  deal_id: number;
  parent_id: number | null;
  approved: boolean;
  rating: number;
  created: string;
  purchased: boolean;
  incentivized: boolean;
  display_path: string;
  comment: string;
};
type Page = {
  deal: {
    id: number;
    slug: string;
    public_name: string;
    is_free: boolean;
    price: number;
    products: { story?: { subheader?: string } }[];
    attributes: { slug: string; values: { name: string }[] }[];
    partner_user_ids?: number[];
  };
  comments: { comments: Review[]; meta?: { total: number } };
};
function audience(body: string) {
  if (
    /\b(?:my |our |i run a |i own a |we are a |we're a |as a )(?:own )?(?:small business|small team|small agency|micro business|one.person business|small company|small studio)\b/i.test(
      body,
    )
  )
    return 'Small business hint';
  if (
    /\b(?:as an? |i'm an? |i am an? )(?:solo(?:preneur| founder| creator| operator| consultant)|freelancer|independent consultant|one.person team|self.employed|solo business owner|individual user)|\b(?:my personal use|my personal projects|my freelance business|for myself|my own personal|i work alone|my solo business)\b/i.test(
      body,
    )
  )
    return 'Individual hint';
  if (
    /\b(?:my|our) (?:own )?(?:agency|store|shop|studio|business|clients|company|customers|team)\b/i.test(
      body,
    )
  )
    return 'Business use, size unknown';
  return 'Unknown';
}
export function softwarePage(html: string, slug: string, now: number, signals?: BuyerSignal[]) {
  const raw = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1];
  if (!raw) throw Error('Missing product metadata');
  return screenPage(JSON.parse(raw).props.pageProps, slug, now, signals);
}
function screenPage(page: Page, slug: string, now: number, signals?: BuyerSignal[]) {
  const { deal: d, comments } = page;
  if (
    !/^[a-z0-9-]+$/.test(slug) ||
    d.slug !== slug ||
    !positive(d.id) ||
    d.is_free !== false ||
    !(Number(d.price) > 0) ||
    !d.public_name
  )
    return;
  const name = text(d.public_name);
  const offer = text(d.products?.[0]?.story?.subheader ?? '').slice(0, 170);
  if (!offer || exclude.test(name + ' ' + offer + ' ' + slug)) return;
  const category =
    d.attributes?.find((x) => x.slug === 'subcategory')?.values[0]?.name ?? 'Software';
  const accounts = new Set<number>(),
    seen = new Set<number>();

  const evidence = [];
  for (const row of comments.comments) {
    const stamp = Date.parse(row.created) / 1000;
    const path = row.display_path;
    if (
      !positive(row.id) ||
      !positive(row.user_id) ||
      row.deal_id !== d.id ||
      row.parent_id !== null ||
      row.approved !== true ||
      row.purchased !== true ||
      row.incentivized !== false ||
      !(row.rating >= 1 && row.rating <= 5) ||
      !(stamp <= now && stamp >= now - 730 * 86400) ||
      d.partner_user_ids?.includes(row.user_id) ||
      accounts.has(row.user_id) ||
      seen.has(row.id) ||
      !path?.startsWith('/products/' + slug + '/reviews/') ||
      !/^\/products\/[\w-]+\/reviews\/[\w-]+\/$/.test(path) ||
      !path.endsWith('-' + row.id + '/')
    )
      continue;
    const body = text(row.comment ?? '');
    if (
      !body ||
      exclude.test(body.replace(/\bspam traps?\b/gi, '')) ||
      /\b(?:refunded|requested a refund|got (?:a |my )?refund|got my money back|free code|given (?:a )?free access)\b/i.test(
        body,
      )
    )
      continue;
    accounts.add(row.user_id);
    seen.add(row.id);
    const match = buyerTask(body, name, offer);
    const date = new Date(stamp * 1000).toISOString().slice(0, 10);
    signals?.push({ account: row.user_id, body, product: name, date, url: appBase + path, match });
    evidence.push({
      url: appBase + path,
      date: new Date(stamp * 1000).toISOString().slice(0, 10),
      audience: audience(body),
      rating: row.rating,
      match,
      intake: intakeSignals(body),
    });
  }
  // No names, reviewer identifiers, free-form reviews or untrusted HTML retained.
  return {
    idea: name,
    name,
    offer,
    category,
    url: appBase + '/products/' + slug + '/reviews/',
    level: levels[1],
    checked: comments.comments.length,
    evidence,
  };
}
export function remoteOffer(html: string, path: string) {
  if (!/^\/hourlie\/[a-z0-9-]+\/\d+$/.test(path) || exclude.test(path)) return;
  const title = text(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? '');
  const count = html.match(
    /<span>\s*Sales\s*<\/span>\s*<span class="value">([\d,]+)<\/span>/i,
  )?.[1];
  const sales = Number(count?.replace(/,/g, ''));
  if (!title || exclude.test(title) || !positive(sales)) return;
  return { title: title.slice(0, 160), url: serviceBase + path, sales, level: levels[1] };
}

export async function reviewHistory(
  html: string,
  slug: string,
  read: Read,
  now: number,
  signals: BuyerSignal[],
  stats: {
    pages: number;
    extra: number;
    errors: number;
    stop: boolean;
    reason?: string;
    skipped?: number;
    duplicates?: number;
  },
  deadline: number,
  pageLimit = 4,
) {
  const raw = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)?.[1];
  if (!raw) throw Error('Missing product metadata');
  const page = JSON.parse(raw).props.pageProps as Page;
  const { deal, comments } = page;
  const rows = new Map<number, Review>();
  // A single public page may mix several deal IDs. Check scope before
  // deduplication so a foreign row cannot shadow a valid review.
  function merge(batch: Review[]) {
    for (const row of batch) {
      if (
        !row ||
        row.deal_id !== deal.id ||
        !positive(row.id) ||
        typeof row.display_path !== 'string' ||
        !row.display_path.startsWith('/products/' + slug + '/reviews/') ||
        !row.display_path.endsWith('-' + row.id + '/') ||
        typeof row.comment !== 'string'
      ) {
        stats.skipped = (stats.skipped ?? 0) + 1;
        continue;
      }
      if (rows.has(row.id)) {
        stats.duplicates = (stats.duplicates ?? 0) + 1;
        continue;
      }
      rows.set(row.id, row);
    }
  }
  if (!screenPage({ deal, comments: { comments: [] } }, slug, now)) return;
  merge(comments.comments);
  const initial = rows.size;
  const total = comments.meta?.total ?? initial;
  for (let i = 0; !stats.stop && rows.size < total && i < pageLimit && Date.now() < deadline; i++) {
    try {
      const path =
        '/api/v2/deals/' +
        deal.id +
        '/reviews/?page=' +
        (i + 1) +
        '&sort=date&order=desc&enroll=true&from=' +
        20 * i +
        '&items_per_page=20';
      const batch = JSON.parse(await read(appBase + path)) as Page['comments'];
      if (!Array.isArray(batch.comments)) throw Error('Invalid review batch');
      stats.pages++;
      merge(batch.comments);
      if (
        batch.comments.length < 20 ||
        20 * (i + 1) >= total ||
        batch.comments.every((r) => r && Date.parse(r.created) / 1000 < now - 730 * 86400)
      )
        break;
    } catch (error) {
      stats.errors++;
      stats.reason =
        error instanceof Error && /^\d{3}$/.test(error.message)
          ? error.message
          : 'invalid or unavailable response';
      if (stats.errors >= 4 || (error instanceof Error && /^(403|429)$/.test(error.message)))
        stats.stop = true;
      break;
    }
  }
  stats.extra += rows.size - initial;
  return screenPage({ deal, comments: { comments: [...rows.values()] } }, slug, now, signals);
}
export function catalogueWindow(xml: string, now: number, size: number) {
  const rows = [
    ...xml.matchAll(
      /<loc>https:\/\/appsumo\.com\/products\/([a-z0-9-]+)\/<\/loc><lastmod>(\d{4}-\d{2}-\d{2})<\/lastmod>/g,
    ),
  ]
    .filter((m) => !exclude.test(m[1]!) && Date.parse(m[2]!) / 1000 >= now - 730 * 86400)
    .sort((a, b) => b[2]!.localeCompare(a[2]!) || a[1]!.localeCompare(b[1]!));
  const ids = [...new Set(rows.map((m) => m[1]!))];
  const recent = Math.floor(size / 2);
  const archive = ids.slice(recent);
  const start = (Math.floor(now / 43200) * (size - recent)) % Math.max(archive.length, 1);
  return [
    ...ids.slice(0, recent),
    ...archive
      .slice(start)
      .concat(archive.slice(0, start))
      .slice(0, size - recent),
  ];
}
export async function scanBuyers(read: Read, now: number, budgetMs = 235000) {
  const warnings: string[] = [];
  const software: NonNullable<ReturnType<typeof softwarePage>>[] = [];
  const services: NonNullable<ReturnType<typeof remoteOffer>>[] = [];
  const signals: BuyerSignal[] = [];
  const history = {
    reason: '',
    pages: 0,
    extra: 0,
    errors: 0,
    stop: false,
    skipped: 0,
    duplicates: 0,
  };
  const started = Date.now();
  // Pace public catalogue reads across all workers. Respect pauses and
  // never retry a denied page. The standalone CLI can wait for rate limits.
  let nextAllowed = 0;
  let retries = 0;
  const catalogueRead: Read = async (url) => {
    const slot = Math.max(Date.now(), nextAllowed);
    nextAllowed = slot + 450;
    if (slot > Date.now()) await new Promise((resolve) => setTimeout(resolve, slot - Date.now()));
    if (history.stop) throw Error('paused');
    try {
      return await read(url);
    } catch (err) {
      if (!(err instanceof Error) || err.message !== '429' || budgetMs < 300000 || retries >= 2)
        throw err;
      retries++;
      nextAllowed = Math.max(nextAllowed, Date.now() + 65000);
      return catalogueRead(url);
    }
  };
  async function sample(
    base: string,
    feeds: string[],
    extract: (html: string) => string[],
    cap: number,
    inspect: (key: string) => Promise<void>,
  ) {
    const keys = new Set<string>();
    let failures = 0;
    for (const feed of feeds) {
      try {
        const items = extract(await (base === appBase ? catalogueRead : read)(base + feed)).filter(
          (x) => !exclude.test(x),
        );
        if (!items.length) throw Error();
        for (const key of items.slice(0, cap)) keys.add(key);
      } catch {
        warnings.push('Unreadable directory ' + base + feed);
      }
    }
    // Alternate the starting end on each scheduled half-day. A slow source
    // should never leave the same catalogue tail unexamined on every run.
    let ordered = [...keys];
    if (base === appBase && Math.floor(now / 43200) % 2) ordered.reverse();
    if (base === appBase) {
      try {
        const extended = catalogueWindow(
          await catalogueRead(appBase + '/sitemap.xml'),
          now,
          budgetMs >= 600000 ? 240 : 40,
        );
        if (!extended.length) throw Error();
        // Keep the hosted request budget stable and rotate the displaced tail.
        ordered = [...new Set([...extended, ...ordered])].slice(0, budgetMs >= 600000 ? 350 : 150);
      } catch {
        warnings.push('Extended product index unavailable');
      }
    }
    const queue = ordered.values();
    let paused = false;
    async function worker() {
      for (const key of queue) {
        if (paused || (base === appBase && history.stop)) break;
        if (Date.now() - started > budgetMs || failures >= 4) {
          paused = true;
          warnings.push('Partial coverage on ' + base);
          break;
        }
        try {
          await inspect(key);
        } catch (e) {
          failures++;
          if (e instanceof Error && /^(403|429)$/.test(e.message)) {
            paused = true;
            warnings.push('Paused on ' + base);
            break;
          }
        }
      }
    }
    await Promise.all([worker(), ...(base === appBase ? [worker(), worker()] : [])]);
    if (failures) warnings.push(failures + ' listing requests failed on ' + base);
    return ordered.length;
  }
  const [productsFound, offersFound, charts, paidApps] = await Promise.all([
    sample(
      appBase,
      [
        ...[
          'small-businesses',
          'solopreneurs',
          'freelancers',
          'small-business-owners',
          'consultants',
          'online-coaches',
          'agencies',
          'content-creators',
          'educators',
          'ecommerce',
          'developers',
          'remote-teams',
          'marketing-agencies',
          'course-creators',
          'podcasters',
          'graphic-designers',
          'bloggers',
        ].map((tag) => '/collections/best-for/' + tag + '/'),
        '/collections/appsumo-originals/',
        '/collections/customer-favorites/',
        '/charts/',
      ],
      (h) => [...new Set([...h.matchAll(/href="\/products\/([a-z0-9-]+)\//g)].map((m) => m[1]!))],
      12,
      async (slug) => {
        const p = await reviewHistory(
          await catalogueRead(appBase + '/products/' + slug + '/reviews/'),
          slug,
          catalogueRead,
          now,
          signals,
          history,
          started + budgetMs,
        );
        if (p) software.push(p);
      },
    ),
    sample(
      serviceBase,
      [
        '/services/technology-programming',
        '/services/design',
        '/services/video-photography',
        '/services/writing-translation',
      ],
      (h) => [
        ...new Set(
          [
            ...h.matchAll(/href="https:\/\/www\.peopleperhour\.com(\/hourlie\/[a-z0-9-]+\/\d+)"/g),
          ].map((m) => m[1]!),
        ),
      ],
      5,
      async (path) => {
        const s = remoteOffer(await read(serviceBase + path), path);
        if (s) services.push(s);
      },
    ),
    scanCharts(read, warnings),
    paidAppReviews(read, now, warnings),
  ]);
  if (history.errors)
    warnings.push(history.errors + ' review history requests failed · ' + history.reason);
  const hints = (s: (typeof software)[number]) =>
    s.evidence.filter(
      (x) => x.audience === 'Small business hint' || x.audience === 'Individual hint',
    ).length;
  software.sort(
    (a, b) =>
      Number(b.evidence.some((r) => r.match)) - Number(a.evidence.some((r) => r.match)) ||
      hints(b) - hints(a) ||
      b.evidence.length - a.evidence.length ||
      b.evidence.filter((e) => e.audience !== 'Unknown').length -
        a.evidence.filter((e) => e.audience !== 'Unknown').length ||
      a.name.localeCompare(b.name),
  );
  const directTasks = software
    .flatMap((s) =>
      s.evidence.flatMap((r) =>
        r.match
          ? [
              {
                ...r.match,
                product: s.name,
                date: r.date,
                url: r.url,
                rating: r.rating,
              },
            ]
          : [],
      ),
    )
    .sort(
      (a, b) =>
        Number(b.kind === 'Purchase purpose') - Number(a.kind === 'Purchase purpose') ||
        Number(Boolean(b.limitation)) - Number(Boolean(a.limitation)) ||
        b.date.localeCompare(a.date),
    );
  let vectors: Vectors = new Map();
  const tasks = [...new Set(directTasks.map((r) => r.task))];
  if (tasks.length)
    try {
      vectors = await embedPortable(tasks);
    } catch {
      warnings.push('Semantic model unavailable. Exact matches only.');
    }
  services.sort((a, b) => b.sales - a.sales);
  if (!software.length || !services.length)
    warnings.push('One or more marketplaces returned no qualifying offers');
  return {
    software,
    services,
    charts,
    paidApps,
    history,
    discovery: discoverProblems(signals, vectors),
    directTasks,
    productsFound,
    offersFound,
    checked: new Date(now * 1000).toISOString(),
    warnings,
  };
}

export function intakeSignals(body: string) {
  const intake =
    /\b(?:client|customer|project)\s+(?:intake|onboarding|briefs?)\b|\bonboard(?:ing)? (?:my |our |new )*clients?\b/i.test(
      body,
    );
  const assets = /\b(?:assets?|content|images?|logos?|files?|documents?|copy)\b/i.test(body);
  const followUp =
    /\b(?:chasing|chase|missing|overdue|follow[ -]?ups?|reminders?|incomplete|still waiting)\b/i.test(
      body,
    );
  return {
    intake,
    assets,
    followUp,
    possibleGap: body
      .split(/[.!?\n]+/)
      .some(
        (s) =>
          /\b(?:client|clients|customer|customers)\b/i.test(s) &&
          /\b(?:assets?|content|images?|logos?|files?|documents?|copy)\b/i.test(s) &&
          /\b(?:chasing|chase|missing|overdue|incomplete|still waiting)\b/i.test(s),
      ),
  };
}
export async function scanIntake(read: Read, now: number) {
  const warnings: string[] = [];
  const products = [];
  const pricing = 'https://contentsnare.com/pricing/';
  let basicUsdPerMonthBilledAnnually: number | null = null;
  try {
    const copy = text(await read(pricing));
    const price = copy.match(/\bBasic\b[^$]{0,90}\$(\d+) USD \/month, billed annually/i);
    if (!price) throw Error();
    basicUsdPerMonthBilledAnnually = Number(price[1]);
  } catch {
    warnings.push('Content Snare pricing unavailable');
  }
  const slugs = new Set([
    'formrobin',
    'agency-handy',
    'connexify',
    'breezedoc',
    'tidycal',
    'suitedash',
    'clientjoy',
    'flowlu',
    'formaloo',
    'clientportal',
    'plutio',
    'tarkle',
    'clienthub',
    'clust',
    'clientvenue',
    'superokay',
    'ahsuite',
  ]);
  try {
    const feed = await read(appBase + '/collections/best-for/agencies/');
    for (const [, slug] of feed.matchAll(/href="\/products\/([a-z0-9-]+)\//g)) {
      if (
        slug &&
        /client|agency|form|portal|crm|project|onboard|brief/.test(slug) &&
        !exclude.test(slug) &&
        slugs.size < 20
      )
        slugs.add(slug);
    }
  } catch {
    warnings.push('Agency directory unavailable');
  }
  for (const slug of slugs) {
    try {
      const item = softwarePage(await read(appBase + '/products/' + slug + '/reviews/'), slug, now);
      if (item) products.push(item);
      else warnings.push('Excluded or incomplete listing ' + slug);
    } catch (e) {
      warnings.push('Listing unavailable ' + slug);
      if (e instanceof Error && /^(403|429)$/.test(e.message)) break;
    }
  }
  const reviews = products.flatMap((p) => p.evidence);
  return {
    checked: new Date(now * 1000).toISOString(),
    products,
    pricing,
    basicUsdPerMonthBilledAnnually,
    warnings,
    reviewed: products.reduce((n, s) => n + s.checked, 0),
    purchaseMarkers: reviews.length,
    intakeMentions: reviews.filter((r) => r.intake.intake).length,
    possibleGaps: reviews.filter((r) => r.intake.possibleGap).length,
    decision:
      'Review manually before offering a paid pilot. Product purchases alone cannot validate missing-material follow-up.',
  };
}
