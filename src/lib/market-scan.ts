import { scanBuyers, scanIntake } from './buyer-discovery';
import { findPurchases, validation } from './purchase-evidence';
import { investigate } from './subscription-research';
import { discoverSoftware, type Research, type Question } from './software-discovery';
// Repeatable, keyless market checks. Sources are allowlisted, never model-generated URLs.
export type WorkMode = 'remote' | 'local' | 'hybrid';
type Offer = {
  buyerTask?: string;
  site: string;
  terms: string[];
  relevant: RegExp;
  mode: WorkMode;
  buyer: string;
  service: string;
  skills: string[];
  pitch: string;
  channels: [string, string];
  equipment: string;
  startup: number;
  variable: number;
  minutes: number;
  topic?: string;
  b2b?: boolean;
  monthly?: boolean;
  format?: string;
  product?: boolean;
  factor?: number;
  benchmark?: string;
  proxy?: boolean;
  prices: [string, RegExp, string][];
};
const carmack = 'https://www.coracarmack.com/services/';

const hourly: Offer['prices'] = [
  ['https://excelhelphq.com/hire-us/pricing-guideline/', /Generally \$(\d+\.\d+)\/hour/i, 'USD'],
];
const businessMarkets: Offer[] = [
  {
    site: 'superuser',
    terms: ['pivot table', 'pivottable'],
    relevant: /\bpivot ?tables?\b/i,
    mode: 'remote',
    b2b: true,
    format: 'spreadsheet',
    buyer: 'small sales teams',
    service: 'Pivot table repair',
    pitch:
      'Fix one broken sales report and deliver a refresh checklist and a sample workbook with synthetic rows.',
    skills: ['excel', 'data'],
    channels: ['a small business association', 'a sales operations group'],
    equipment: 'Use a licensed copy of Excel and an anonymized workbook. Quote a two-hour limit.',
    startup: 0,
    variable: 0,
    minutes: 120,
    prices: hourly,
    factor: 2,
    benchmark: 'Excel consulting per hour',
  },
  {
    site: 'superuser',
    terms: ['power query'],
    relevant: /power query/i,
    mode: 'remote',
    b2b: true,
    monthly: true,
    format: 'spreadsheet',
    buyer: 'operations managers',
    service: 'Monthly spreadsheet refresh',
    pitch:
      'Clean one recurring CSV export, refresh its Power Query report and deliver an exception log each month.',
    skills: ['excel', 'data'],
    channels: ['a bookkeeping network', 'an operations managers group'],
    equipment: 'Requires Excel. Use redacted exports and set a two-hour monthly limit.',
    startup: 0,
    variable: 0,
    minutes: 120,
    prices: hourly,
    factor: 2,
    benchmark: 'Excel consulting per hour',
  },
  {
    site: 'wordpress',
    terms: ['updates', 'update', 'backup'],
    relevant:
      /\b(automatic updates|updates disappear|plugin updates?|wordpress update|backup workflows?|backup date)\b/i,
    mode: 'remote',
    b2b: true,
    monthly: true,
    format: 'site-care',
    buyer: 'small WordPress agencies',
    service: 'Monthly site care review',
    pitch:
      'Check a client-provided update log and backup report. Deliver a list of overdue checks and a follow-up date for one site.',
    skills: ['wordpress', 'research'],
    channels: ['a WordPress meetup', 'an agency owner group'],
    equipment: 'Use owner-exported reports only. No passwords, site changes or emergency coverage.',
    startup: 0,
    variable: 0,
    minutes: 60,
    prices: [
      [
        'https://wpbuffs.com/plans/',
        /Standard Site Maintenance\s*\$\s*(\d+) 00 USD \/ Month/i,
        'USD',
      ],
    ],
    factor: 0.5,
    benchmark: 'Full maintenance plan per month, broader scope',
    proxy: true,
  },
  {
    site: 'webmasters',
    terms: ['sitemap', 'sitemaps', 'indexing'],
    relevant: /\bsitemaps?\b|not indexed|indexing (issue|problem|error)/i,
    mode: 'remote',
    b2b: true,
    monthly: true,
    format: 'search',
    buyer: 'online stores',
    service: 'Monthly sitemap check',
    pitch:
      'Compare a store’s product export against its sitemap and indexing report. Send a prioritized list of missing products and recheck last month’s exceptions.',
    skills: ['seo', 'data'],
    channels: ['a merchant association', 'an ecommerce operator group'],
    equipment: 'Use merchant-provided exports and a spreadsheet. No promise of search rankings.',
    startup: 0,
    variable: 0,
    minutes: 90,
    prices: [
      ['https://www.seobility.net/en/seocheck/', /Price per month \$(\d+\.\d+)/i, 'USD'],
      [
        'https://help.ahrefs.com/en/articles/9419051-about-ahrefs-starter-plan',
        /Site Audit limits.{0,55}Starter \(\$(\d+)\)/i,
        'USD',
      ],
    ],
    benchmark: 'Monthly SEO software subscription, adjacent alternative',
    proxy: true,
  },
  {
    site: 'webmasters',
    terms: ['404', 'broken links'],
    relevant: /\b404\b|broken links/i,
    mode: 'remote',
    b2b: true,
    monthly: true,
    format: 'search',
    buyer: 'website migration agencies',
    service: 'Broken link triage',
    pitch:
      'Turn a client-supplied list of missing pages into a monthly redirect worksheet for up to 25 links.',
    skills: ['seo', 'research'],
    channels: ['a web design group', 'a migration consultancy'],
    equipment: 'Work from a supplied report and leave redirects to the owner.',
    startup: 0,
    variable: 0,
    minutes: 60,
    prices: [
      [
        'https://www.deadlinkchecker.com/automatic-broken-link-check.asp',
        /Monthly payment \$(\d+\.\d+)\/month/i,
        'USD',
      ],
    ],
    factor: 3,
    benchmark: 'Link checking software per month, adjacent alternative',
    proxy: true,
  },
  {
    site: 'graphicdesign',
    terms: ['printing', 'bleed'],
    relevant: /print(ing)?|bleed/i,
    mode: 'hybrid',
    format: 'printed-product',
    product: true,
    b2b: true,
    buyer: 'independent design studios',
    service: 'Printed color proof cards',
    pitch:
      'Lay out a client’s CMYK and line samples as 250 reference cards. Outsource printing and confirm the exact stock before accepting an order.',
    skills: ['design', 'print production'],
    channels: ['a design studio network', 'a print design group'],
    equipment:
      'Obtain a shipping quote and client approval before ordering. One sample batch included in setup. No color matching guarantee.',
    startup: 30,
    variable: 29,
    minutes: 90,
    prices: [
      [
        'https://www.staples.com/services/printing/business-cards/',
        /Starting at: \$(\d+\.\d+) for 250/i,
        'USD',
      ],
    ],
    factor: 3,
    benchmark: 'Supplier cost for 250 cards before shipping',
    proxy: true,
  },
  {
    site: 'raspberrypi',
    terms: ['case', 'cases'],
    relevant: /\bcases?\b.*\bpi\b|\bpi\b.*\bcases?\b/i,
    mode: 'hybrid',
    product: true,
    format: 'printed-product',
    buyer: 'Raspberry Pi hobbyists',
    service: 'Made-to-order enclosure fit samples',
    pitch:
      'Design a device-specific fit sample and have a print shop ship it. Check port alignment on a mock-up before ordering.',
    skills: ['CAD', 'design'],
    channels: ['a maker club', 'a hardware hobby group'],
    equipment:
      'Confirm dimensions and obtain a full quote including machine time and shipping. No electrical work.',
    startup: 35,
    variable: 24,
    minutes: 100,
    prices: [
      [
        'https://www.bigredcreativeproductions.com/store/custom-3d-printing-service',
        /PLA \$(0\.\d+)\/g/i,
        'USD',
      ],
    ],
    factor: 300,
    benchmark: 'PLA per gram, 100 g sample at three times material cost',
    proxy: true,
  },
  {
    site: 'diy',
    terms: ['ikea', 'furniture'],
    relevant: /assembl(y|ing|e)|flat[- ]?pack/i,
    mode: 'local',
    format: 'assembly',
    buyer: 'new renters',
    service: 'Flat-pack assembly',
    pitch:
      'Assemble one small freestanding table from the manufacturer’s instructions. Confirm all parts before booking.',
    skills: ['assembly', 'customer service'],
    channels: ['a neighborhood group', 'a local relocation company'],
    equipment:
      'Basic tools and transport. Exclude electrical work and furniture requiring wall installation.',
    startup: 40,
    variable: 10,
    minutes: 90,
    prices: [
      [
        'https://www.ikea.com/us/en/customer-service/knowledge/articles/6aada8f2-0f76-473f-95d9-b6a413aec984.html',
        /Assembly services start at \$(\d+)/i,
        'USD',
      ],
    ],
    benchmark: 'Minimum assembly charge',
  },
];
const markets: Offer[] = [
  ...businessMarkets,
  {
    site: 'gardening',
    terms: ['repot', 'repotting'],
    relevant: /\bre-?pot(ting)?\b/i,
    mode: 'local',
    buyer: 'houseplant owners',
    service: 'Plant repotting',
    pitch:
      'Check pot size and repot one plant at a neighborhood pop-up. Customers bring their own pot.',
    skills: ['gardening', 'customer service'],
    channels: ['a local plant swap', 'an independent nursery with permission'],
    equipment: 'Soil, mat and gloves. Confirm plant type and site permission before booking.',
    startup: 30,
    variable: 3,
    minutes: 20,
    prices: [
      [
        'https://www.urbangardenertoronto.com/our-services/in-store-repotting/',
        /Repotting Fees:\s*\$(\d+) to \$(\d+) per plant/i,
        'CAD',
      ],
    ],
  },
  {
    site: 'photo',
    terms: ['scan', 'scanning', 'digitize'],
    relevant: /\b(scan(ning|s)?|digitiz\w*)\b/i,
    mode: 'hybrid',
    buyer: 'families with print collections',
    service: 'Photo digitization',
    pitch:
      'Collect 100 prints in person and deliver a private, organized digital album. Agree on return and file deletion dates.',
    skills: ['photography', 'organization'],
    channels: ['a genealogy club', 'a local history group'],
    equipment: 'Requires an existing scanner and secure storage. Start with your own prints.',
    startup: 20,
    variable: 5,
    minutes: 120,
    prices: [['https://www.pictureperfectsolution.com/pricing', /1[–-]249\s*\$(0\.\d+) /i, 'USD']],
  },
  {
    site: 'writers',
    terms: ['blurb', 'blurbs'],
    relevant: /\bblurbs?\b/i,
    mode: 'remote',
    buyer: 'indie authors',
    service: 'Blurb critique',
    pitch: 'Return a marked-up back cover and two hooks within 48 hours.',
    skills: ['writing'],
    channels: ['an author critique circle', 'a self-publishing group'],
    equipment: 'A sample edit using your own writing.',
    startup: 0,
    variable: 0,
    minutes: 45,
    prices: [
      [carmack, /Back cover copy\) critique:\s*\$(\d+)/i, 'USD'],
      [
        'https://ckjensenauthor.com/product/blurb-critique/',
        /One blurb critique.{0,45}?\$(\d+)/i,
        'USD',
      ],
    ],
  },
  {
    site: 'writers',
    terms: ['query letter'],
    relevant: /query letter/i,
    mode: 'remote',
    buyer: 'authors pitching agents',
    service: 'Query letter critique',
    pitch:
      'Deliver one annotated pitch and a rewritten opening. Make no promise of representation.',
    skills: ['writing', 'research'],
    channels: ['a writing workshop', 'a querying authors group'],
    equipment: 'One sample critique of a fictional submission.',
    startup: 0,
    variable: 0,
    minutes: 60,
    prices: [[carmack, /Query letter critiques?[-: ]+\$(\d+)/i, 'USD']],
  },
  {
    site: 'workplace',
    terms: ['raise', 'pay rise'],
    relevant: /\b(raise|pay rise)\b/i,
    mode: 'remote',
    buyer: 'employees preparing a pay review',
    service: 'Raise rehearsal',
    pitch:
      'Run a confidential mock conversation and provide a one-page script based on achievements.',
    skills: ['teaching', 'writing'],
    channels: ['an alumni career group', 'a professional association'],
    equipment: 'Use fictional examples. No payslips or employer records.',
    startup: 0,
    variable: 0,
    minutes: 45,
    prices: [
      [
        'https://www.thesalarynegotiator.com/promotion-salary-negotiation',
        /Cost:\s*\$(\d+) USD/i,
        'USD',
      ],
    ],
  },
  {
    site: 'bicycles',
    terms: ['clean', 'cleaning'],
    relevant: /chain|drivetrain/i,
    mode: 'local',
    buyer: 'commuter cyclists',
    service: 'Bicycle cleaning',
    pitch: 'Offer a wash at a cycling club event. Exclude repairs and safety inspections.',
    skills: ['cleaning', 'customer service'],
    channels: ['a commuter club', 'a bicycle co-op'],
    equipment: 'Cleaning supplies and a permitted wash area.',
    startup: 45,
    variable: 5,
    minutes: 45,
    prices: [
      ['https://c3bikeshop.com/service/', /Bike Cleaning.{0,60}without Tune Up\s*\$(\d+)/i, 'USD'],
    ],
  },
];

type Post = {
  title: string;
  link: string;
  creation_date: number;
  site?: string;
  owner?: { user_id?: number };
  closed_date?: number;
};
type Price = { url: string; low: number; high: number; currency: string };
const year = 365 * 86400;
export function evaluate(
  offer: Offer,
  posts: Post[],
  prices: Price[],
  now: number,
  research?: Research,
) {
  const unique = new Map<string, Post>();
  for (const p of posts) {
    if (offer.topic && !/how |can i |should |best |why |help |which |what |where /i.test(p.title))
      continue;
    if (
      !p.owner?.user_id ||
      p.closed_date ||
      !offer.relevant.test(p.title) ||
      /\braise (concerns?|interest|eyebrows|awareness)\b/i.test(p.title)
    )
      continue;
    if (
      (!/^https:\/\/(?:[\w-]+\.stackexchange\.com|superuser\.com)\/questions\/\d+/.test(p.link) &&
        !(
          offer.site === 'software' &&
          p.site === 'askhn' &&
          /^https:\/\/news\.ycombinator\.com\/item\?id=\d+$/.test(p.link)
        )) ||
      p.creation_date > now ||
      p.creation_date < now - 2 * year
    )
      continue;
    unique.set(p.link, p);
  }
  const matches = [...unique.values()].sort((a, b) => b.creation_date - a.creation_date);
  const authors = new Set(matches.map((x) => (x.site ?? offer.site) + ':' + x.owner!.user_id));
  const current = matches.filter((p) => p.creation_date >= now - year).length,
    previous = matches.length - current;
  const trend =
    offer.site === 'software'
      ? 'Sample only'
      : Math.min(current, previous) < 3
        ? 'Too little data'
        : current > previous * 1.25
          ? 'More questions'
          : previous > current * 1.25
            ? 'Fewer questions'
            : 'Similar volume';
  const key = offer.site + '-' + offer.terms[0];
  const reason =
    research?.caution ||
    (authors.size < 2
      ? 'Fewer than two independent askers'
      : !current
        ? 'No matching question in the past year'
        : !prices.length
          ? 'No readable published price'
          : offer.site === 'software' && prices.length < 2
            ? 'Fewer than two independent paid software listings'
            : '');
  const evidence = matches.slice(0, 6).map((p) => ({
    title: p.title
      .replace(/&#39;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, '&'),
    url: p.link,
    date: new Date(p.creation_date * 1000).toISOString().slice(0, 10),
  }));
  const base = {
    key,
    level: validation(prices.length > 0 || !!research?.commercial?.budgets.length),
    name: offer.service + ' for ' + offer.buyer,
    ...(offer.buyerTask ? { buyerTask: offer.buyerTask } : {}),
    mode: offer.mode,
    ...(research ? { research } : {}),
    sampled: offer.site === 'software',
    ...(offer.site === 'software' ? { hypothesis: offer.pitch } : {}),
    b2b: !!offer.b2b,
    monthly: !!offer.monthly,
    product: !!offer.product,
    format: offer.format ?? (offer.topic ? 'workbook' : offer.service),
    proxy: !!offer.proxy || !!offer.topic || offer.site === 'workplace',
    authors: authors.size,
    current,
    previous,
    trend,
    evidence,
    prices,
    checked: new Date(now * 1000).toISOString(),
  };
  if (reason) return { ...base, reason };
  const ref = prices[0]!;
  // A course is an adjacent alternative, not the price of a 1:1 session.
  const unit = offer.site === 'photo' && !offer.topic ? 100 : 1;
  const price = Math.max(
    1,
    Math.round(
      ((offer.topic || offer.benchmark) && prices.length === 2
        ? (ref.low + prices[1]!.low) / 2
        : (ref.low + ref.high) / 2) *
        unit *
        (offer.factor ?? (offer.site === 'workplace' ? 0.2 : 1)),
    ),
  );
  if (price <= offer.variable) return { ...base, reason: 'No positive contribution at test price' };
  const currency = ref.currency;
  const trial =
    'Offer a ' +
    currency +
    ' ' +
    price +
    (offer.monthly
      ? ' one-month pilot to five businesses through '
      : ' pilot to five people through ') +
    offer.channels[0] +
    ' and five through ' +
    offer.channels[1] +
    '. Ask permission first. After ten offers, continue if at least one pays. Otherwise interview three non-buyers before investing.' +
    (offer.monthly ? ' Ask for a second paid month before treating it as recurring revenue.' : '');
  const scenario = [1, 3, 5].map((sales) => ({
    sales,
    gross: sales * price,
    afterCosts: sales * (price - offer.variable) - offer.startup,
  }));
  const axes = {
    demand:
      research?.demand ??
      Math.min(
        9,
        4 +
          Math.min(3, authors.size - 1) +
          Math.min(2, prices.length) -
          (base.proxy ? 1 : 0) -
          (trend === 'Fewer questions' ? 1 : 0),
      ),
    reach: research?.reach ?? (offer.mode === 'local' ? 7 : offer.site === 'workplace' ? 6 : 7),
    feasibility:
      offer.site === 'software'
        ? offer.monthly || offer.format === 'AI automation'
          ? 6
          : 7
        : offer.startup === 0
          ? 9
          : offer.minutes > 90
            ? 6
            : 8,
    specificity: offer.topic ? 7 : 8,
    scale: offer.mode === 'local' ? 5 : offer.mode === 'hybrid' ? 6 : 7,
  };
  if (axes.demand < 6)
    return { ...base, reason: 'Insufficient evidence after relevance and trend checks' };
  const score =
    3 * axes.demand + 3 * axes.reach + 2 * axes.feasibility + 2 * axes.specificity + axes.scale;
  return {
    ...base,
    reason: '',
    score,
    axes,
    description: offer.pitch,
    skills: offer.skills,
    trial,
    price,
    currency,
    scenario,
    minutes: offer.minutes,
    equipment: offer.equipment,
    startup: offer.startup,
    variable: offer.variable,
    comparable:
      offer.benchmark ??
      (offer.site === 'workplace'
        ? 'Promotion negotiation course (adjacent offer)'
        : offer.topic
          ? 'Paid ebooks on this topic'
          : offer.site === 'photo'
            ? 'Per print for small orders'
            : offer.service),
  };
}
export type Scan = ReturnType<typeof evaluate>;
export type Opportunity = Extract<Scan, { score: number }>;
export function accepted(row: Scan): row is Opportunity {
  return 'score' in row && typeof row.score === 'number';
}

async function readOnce(url: string, body?: string) {
  if (body && url !== 'https://api.usaspending.gov/api/v2/search/spending_by_award/')
    throw Error('Unexpected research endpoint');
  const r = await fetch(url, {
    ...(body ? { method: 'POST', body, headers: { 'Content-Type': 'application/json' } } : {}),
    redirect: 'error',
    signal: AbortSignal.timeout(body ? 20000 : 9000),
    cache: 'no-store',
  });
  if (!r.ok) throw Error(String(r.status));
  const reader = r.body!.getReader();
  const decoder = new TextDecoder();
  let text = '',
    size = 0;
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    size += chunk.value.length;
    if (size > 3000000) {
      await reader.cancel();
      throw Error('response too large');
    }
    text += decoder.decode(chunk.value, { stream: true });
  }
  return text + decoder.decode();
}
async function read(url: string, body?: string) {
  try {
    return await readOnce(url, body);
  } catch (error) {
    // Only the idempotent public award search uses POST. Respect rate limits and client errors.
    if (
      !body ||
      !(error instanceof Error) ||
      !(/^(TimeoutError|TypeError)$/.test(error.name) || /^5\d\d$/.test(error.message))
    )
      throw error;
    await new Promise((resolve) => setTimeout(resolve, 1000));
    return readOnce(url, body);
  }
}
export const scanClientIntake = (now = Math.floor(Date.now() / 1000)) => scanIntake(read, now);
export const scanPrivateMarkets = (now = Math.floor(Date.now() / 1000), budgetMs?: number) =>
  scanBuyers(read, now, budgetMs);
export const scanAudit = (now = Math.floor(Date.now() / 1000)) => investigate(read, now);
export async function scanSoftware(
  known: ReadonlySet<string> = new Set(),
  snapshot?: Question[],
  budgetMs?: number,
) {
  const now = Math.floor(Date.now() / 1000);
  const focused = scanAudit(now);
  const privateJob = scanBuyers(read, now, budgetMs);
  const purchaseJob = findPurchases(read, now);
  const {
    results: raw,
    commercial,
    warnings,
    stats,
    paused,
  } = await discoverSoftware(read, now, known, snapshot);
  const results = raw.map(({ offer, posts, prices, research }) =>
    evaluate(offer, posts, prices, now, research),
  );
  const [audit, purchases, privateMarkets] = await Promise.all([focused, purchaseJob, privateJob]);
  return {
    results,
    warnings: [...warnings, ...audit.warnings, ...purchases.warnings, ...privateMarkets.warnings],
    stats,
    paused,
    commercial: {
      ...commercial,
      audit: { ...audit, level: validation(audit.offers.length > 0 || audit.requests.length > 0) },
      purchases,
      privateMarkets,
    },
  };
}
export async function scanMarkets(knownTopics: ReadonlySet<string> = new Set(), budgetMs?: number) {
  const now = Math.floor(Date.now() / 1000);
  const pages = new Map<string, Promise<string>>();
  const warnings: string[] = [];
  const priceJobs = markets.map((m) =>
    Promise.all(
      m.prices.map(async ([url, regex, currency]) => {
        if (!pages.has(url))
          pages.set(
            url,
            read(url).then((html) =>
              html
                .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
                .replace(/<[^>]*>/g, ' ')
                .replace(/&nbsp;/g, ' ')
                .replace(/&(?:dollar|#0*36);/gi, '$')
                .replace(/\s+/g, ' '),
            ),
          );
        try {
          const match = (await pages.get(url)!).match(regex);
          if (match && Number(match[1]) > 0)
            return { url, currency, low: Number(match[1]), high: Number(match[2] ?? match[1]) };
        } catch {}
        warnings.push('Price unavailable: ' + url);
        return null;
      }),
    ),
  );
  const software = await scanSoftware(knownTopics, undefined, budgetMs);
  const results: Scan[] = [...software.results];
  warnings.push(...software.warnings);
  let stopped = software.paused;
  for (const [i, m] of markets.entries()) {
    const posts: Post[] = [];
    let incomplete = false;
    for (const term of m.terms) {
      if (stopped) {
        incomplete = true;
        break;
      }
      const params = new URLSearchParams({
        site: m.site,
        intitle: term,
        fromdate: String(now - 2 * year),
        sort: 'creation',
        order: 'desc',
        pagesize: '100',
      });
      try {
        const response = JSON.parse(
          await read('https://api.stackexchange.com/2.3/search?' + params),
        );
        if (response.backoff || response.quota_remaining < 15) stopped = true;
        if (response.has_more || !Array.isArray(response.items)) incomplete = true;
        else posts.push(...response.items);
      } catch {
        incomplete = true;
        warnings.push('Question search failed: ' + m.site + ' ' + term);
      }
    }
    const prices = (await priceJobs[i]!).filter((p): p is Price => p !== null);
    const result = evaluate(m, posts, prices, now);
    if (incomplete) {
      warnings.push('Insufficient coverage: ' + m.site + ' ' + m.terms[0]);
      continue;
    }
    results.push(result);
  }
  if (!stopped) await discover(now, results, warnings, knownTopics);
  else warnings.push('Discovery paused by the feed quota or backoff.');
  return {
    stats: software.stats,
    commercial: software.commercial,
    results: results.sort((a, b) => (accepted(b) ? b.score : 0) - (accepted(a) ? a.score : 0)),
    warnings,
  };
}

// Discover the most repeated practical topic in each feed, then re-query its
// full observation window. The front page alone has no stable denominator.
async function discover(
  now: number,
  results: Scan[],
  warnings: string[],
  knownTopics: ReadonlySet<string>,
) {
  for (const [site, community, channel] of [
    ['crafts', 'makers', 'a craft workshop'],
    ['photo', 'photographers', 'a photography club'],
    ['writers', 'writers', 'a critique circle'],
    ['gardening', 'gardeners', 'a garden club'],
  ] as const) {
    try {
      const endpoint =
        'https://api.stackexchange.com/2.3/questions?site=' + site + '&pagesize=100&sort=creation';
      const feed = JSON.parse(await read(endpoint));
      if (feed.backoff || feed.quota_remaining < 15) {
        warnings.push('Feed requested a pause.');
        break;
      }
      const counts = new Map<string, Set<number>>();
      for (const post of feed.items as (Post & { tags: string[] })[]) {
        if (!post.owner?.user_id || post.closed_date || post.creation_date < now - year) continue;
        for (const tag of post.tags) {
          if (
            !/^[a-z-]{4,32}$/.test(tag) ||
            /identification|diagnos|recommendation|troubleshoot|medical|health|disease|injury|legal|safety|copyright|canon|nikon|^style$|^fiction$|^technique$/.test(
              tag,
            )
          )
            continue;
          const authors = counts.get(tag) ?? new Set<number>();
          authors.add(post.owner.user_id);
          counts.set(tag, authors);
        }
      }
      const topics = [...counts]
        .filter(([, ids]) => ids.size >= 3)
        .sort((a, b) => b[1].size - a[1].size);
      // Recheck the leading topic weekly. Otherwise let new topics through as the library grows.
      const tag = (
        new Date(now * 1000).getUTCDay() === 0
          ? topics[0]
          : (topics.find(([name]) => !knownTopics.has(site + '-topic-' + name)) ?? topics[0])
      )?.[0];
      if (!tag) {
        warnings.push('No repeated topic: ' + site);
        continue;
      }
      const topic = tag.replaceAll('-', ' ');
      const archive = JSON.parse(
        await read(endpoint + '&tagged=' + tag + '&fromdate=' + (now - 2 * year)),
      );
      if (archive.backoff || archive.quota_remaining < 15) {
        warnings.push('Feed requested a pause.');
        break;
      }
      if (archive.has_more) {
        warnings.push('Truncated history: ' + topic);
        continue;
      }
      const query = encodeURIComponent(
        topic +
          ' ' +
          { crafts: 'craft', photo: 'photography', writers: 'writing', gardening: 'gardening' }[
            site
          ],
      );
      const books = JSON.parse(
        await read(
          'https://itunes.apple.com/search?entity=ebook&country=us&limit=25&term=' + query,
        ),
      );
      const prices: Price[] = [];
      const sellers = new Set<number>();
      for (const book of books.results) {
        if (
          !book.artistId ||
          sellers.has(book.artistId) ||
          book.currency !== 'USD' ||
          !(book.price > 0) ||
          !/^https:\/\/books\.apple\.com\//.test(book.trackViewUrl)
        )
          continue;
        const title = book.trackName.toLowerCase();
        if (!topic.split(' ').every((word) => title.includes(word.replace(/s$/, '')))) continue;
        if (
          /mystery|memoir|romance|novel|documentary|biography/.test(title) ||
          !/guide|handbook|basics|beginners|how to|workbook|techniques|practical|exercises|choosing|lessons|learn |tips|tutorial|mastering|step.by.step/.test(
            title,
          )
        )
          continue;
        sellers.add(book.artistId);
        prices.push({ low: book.price, high: book.price, url: book.trackViewUrl, currency: 'USD' });
        if (prices.length === 3) break;
      }
      const offer: Offer = {
        site,
        terms: ['topic-' + tag],
        topic,
        relevant: new RegExp(
          '\\b(' +
            topic
              .split(' ')
              .map((w) => w.replace(/s$/, ''))
              .join('|') +
            ')',
          'i',
        ),
        mode: 'remote',
        buyer: community,
        service: topic[0]!.toUpperCase() + topic.slice(1) + ' practice workbook',
        pitch:
          'Create three original exercises about ' +
          topic +
          ' based on recurring questions. Include worked examples and a self-check.',
        skills: ['writing', 'teaching'],
        channels: [channel, 'a moderated group for ' + community],
        equipment: 'Test one exercise before writing the rest. Use original examples.',
        startup: 0,
        variable: 0,
        minutes: 90,
        prices: [],
      };
      prices.sort((a, b) => a.low - b.low);
      if (prices.length === 3) prices.unshift(prices.splice(1, 1)[0]!);
      results.push(evaluate(offer, archive.items, prices.length >= 2 ? prices : [], now));
    } catch {
      warnings.push('Discovery incomplete: ' + site);
    }
  }
}

// Keep raw evidence scores independent of the founder's delivery preference.
function format(row: Opportunity) {
  return row.key.includes('-topic-') ? 'workbook' : row.format;
}
function priority(row: Opportunity) {
  return row.score + Number(row.monthly) * 2 + Number(row.b2b);
}
export function shortlist(results: Scan[]) {
  const selected: Opportunity[] = [];
  const ranked = results
    .filter(accepted)
    .sort(
      (a, b) =>
        Number(b.mode === 'remote') - Number(a.mode === 'remote') ||
        priority(b) - priority(a) ||
        b.current - a.current ||
        b.authors - a.authors,
    );
  for (const row of ranked) {
    if (row.mode !== 'remote' && selected.some((i) => i.mode !== 'remote')) continue;
    if (selected.some((i) => format(i) === format(row))) continue;
    if (
      selected.some(
        (i) =>
          i.key === row.key || i.evidence.some((e) => row.evidence.some((r) => r.url === e.url)),
      )
    )
      continue;
    selected.push(row);
    if (selected.length === 5) break;
  }
  return selected;
}
