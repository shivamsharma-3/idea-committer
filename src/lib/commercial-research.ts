import { validation } from './purchase-evidence';
type Read = (url: string) => Promise<string>;
const plain = (html: string) =>
  html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(?:#39|apos|rsquo);/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
const unsafe =
  /\b(?:neuro\w*|github|hack\w*|malware|gambling|adult|captcha|phishing|casino|bypass|crypto|scraping|scraper|commission|long.term|sales partner|testers needed|document sourcing|site verification|on-site)\b/i;
type Project = {
  title: string;
  seo_url: string;
  id: number;
  status: string;
  nonpublic?: boolean;
  deleted?: boolean;
  submitdate: number;
  type: string;
  currency: { code: string };
  budget: { minimum: number; maximum: number };
  bid_stats: { bid_count: number };
};
export function brief(p: Project, now: number) {
  if (
    p.nonpublic ||
    p.deleted ||
    p.status !== 'active' ||
    p.type !== 'fixed' ||
    !p.title ||
    unsafe.test(p.title) ||
    !/^[-\w]+\/[-\w]+$/.test(p.seo_url) ||
    !(p.submitdate >= now - 30 * 86400 && p.submitdate <= now) ||
    !p.budget ||
    !(p.budget.minimum > 0 && p.budget.maximum >= p.budget.minimum) ||
    !/^[A-Z]{3}$/.test(p.currency?.code)
  )
    return;
  return {
    title: p.title,
    url: 'https://www.freelancer.com/projects/' + p.seo_url,
    bids: p.bid_stats?.bid_count ?? null,
    budget: p.currency.code + ' ' + p.budget.minimum + '–' + p.budget.maximum,
    date: new Date(p.submitdate * 1000).toISOString().slice(0, 10),
  };
}
type Job = NonNullable<ReturnType<typeof brief>>;
const normalize = (title: string) =>
  title
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\b\d+\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
export function groupJobs(input: Job[]) {
  const jobs = [...new Map(input.map((j) => [normalize(j.title), j])).values()];
  const groups = new Map<string, Job[]>();
  for (const job of jobs) {
    const words = normalize(job.title).split(' ');
    for (const pair of new Set(words.slice(1).map((w, i) => words[i] + ' ' + w))) {
      if (
        pair
          .split(' ')
          .some(
            (w) =>
              w.length < 3 ||
              /^(and|for|the|with|needed|need|from|expert|professional|project|urgent|seeking|looking|freelance|simple|help|modern|custom|into|build|create|high|quality)$/.test(
                w,
              ),
          )
      )
        continue;
      if (!groups.has(pair)) groups.set(pair, []);
      groups.get(pair)!.push(job);
    }
  }
  const used = new Set<string>();
  const topics = [];
  for (const [topic, rows] of [...groups].sort((a, b) => b[1].length - a[1].length)) {
    const examples = rows.filter((j) => !used.has(j.url));
    if (examples.length < 3) continue;
    const bids = examples.flatMap((j) => (j.bids == null ? [] : [j.bids])).sort((a, b) => a - b);
    const median = bids.length
      ? (bids[Math.floor((bids.length - 1) / 2)]! + bids[Math.floor(bids.length / 2)]!) / 2
      : null;
    topics.push({
      topic,
      examples,
      medianBids: median,
      level: validation(true),
      confidence: 'Posted budgets only',
    });
    examples.forEach((j) => used.add(j.url));
  }
  return { jobs, topics };
}
// Classify the customer's own words only, never the developer reply or navigation.
const problems = [
  [
    'Per-seat pricing and plan limits',
    /per (?:seat|user)|all (?:jira )?users|price (?:increase|hike)|pricing (?:model|tier)|user tier|pay for (?:every|all)/i,
    'Compare paid seats with active users and plan rules. Separate removable seats from mandatory tenant-wide licenses.',
  ],
  [
    'Migration and switching',
    /migrat(?:ion|ing|ed|e)|switching (?:from|to)|cloud transition/i,
    'Test a small migration and identify data that cannot transfer before the customer commits.',
  ],
  [
    'Unused subscriptions and oversized plans',
    /unused|not use[ds]? (?:it|this|the app)|stopped using|no usage|overpaying|never (?:been )?(?:required|used)|not using (?:it|this|the app)/i,
    'Compare one month of app charges with usage and plan limits. Give the merchant a list of subscriptions to check before renewal.',
  ],
  [
    'Billing and cancellation',
    /refund|cancel|overcharg|billed|billing|unauthori[sz]ed|charged twice/i,
    'Reconcile app charges against plan changes and cancellation dates. Flag discrepancies for the merchant to review.',
  ],
  [
    'Data sync issues',
    /sync|inventory mismatch|duplicate order|stock update/i,
    'Compare inventory and order counts across channels and flag mismatches before fulfillment.',
  ],
  [
    'Import and export issues',
    /export|import|csv|spreadsheet/i,
    'Check a sample file for missing fields and show rejected rows before a bulk transfer.',
  ],
  [
    'Support problems',
    /no response|unresponsive|support|customer service/i,
    'Summarize unresolved tickets, show their age and prepare an escalation with the original evidence.',
  ],
  [
    'Reliability',
    /crash|stopped working|keeps failing|freezes|not working/i,
    'Run a small scheduled workflow check and send the merchant a failure report.',
  ],
] as const;
function classifyReview(
  body: string,
  app: string,
  date: number,
  url: string,
  source: 'Shopify' | 'Atlassian',
) {
  if (!body || unsafe.test(body)) return [];
  const paid =
    /\b(?:(?:i|we)(?:'ve| have| had| already| just| am| are| were| was| been| still| actually| previously|’ve|'m|’m){0,4} (?:paid (?:for|them|a|the|over|\$|\d)|paying (?:for|\$|a|the|over|\d)|spent \$|a paying|a paid (?:plan|subscription|customer))|years? of paying|paying (?:pro )?customer|charged (?:me|us) \$)/i.test(
      body,
    ) &&
    !/\b(?:never paid|haven't paid|if (?:i|we) paid|would have paid|not a paying)\b/i.test(body);
  const issues = problems.filter(([, re]) => re.test(body)).map(([label]) => label);
  return [
    {
      app,
      url,
      source,
      date: new Date(date * 1000).toISOString().slice(0, 10),
      paid,
      issues,
    },
  ];
}
type CloudReview = {
  stars: number;
  review?: string;
  date: string;
  _links?: { alternate?: { href: string } };
};
export function cloudFeedback(rows: CloudReview[], app: string, now: number) {
  return rows.flatMap((row) => {
    const date = Date.parse(row.date) / 1000;
    const path = row._links?.alternate?.href;
    if (
      !path ||
      !/^\/apps\/\d+\/[\w-]+\?reviewId=[a-z\d]+$/i.test(path) ||
      !row.review ||
      ![1, 2].includes(row.stars) ||
      !(date >= now - 730 * 86400 && date <= now)
    )
      return [];
    return classifyReview(
      plain(row.review),
      app,
      date,
      'https://marketplace.atlassian.com' + path,
      'Atlassian',
    );
  });
}
export function reviews(html: string, app: string, now: number) {
  return html
    .split('data-merchant-review=""')
    .slice(1)
    .flatMap((block) => {
      const id = block.match(/data-review-content-id="(\d+)"/)?.[1];
      const date =
        Date.parse(
          plain(block.slice(0, 14000)).match(/[A-Z][a-z]+ \d{1,2}, 20\d\d/)?.[0] + ' UTC',
        ) / 1000;
      if (
        !id ||
        !(date >= now - 730 * 86400 && date <= now) ||
        !block.match(/aria-label="[12] out of 5 stars"/)
      )
        return [];
      const body = plain(
        [
          ...block
            .split('data-review-share-link')[0]!
            .split('Show more')[0]!
            .matchAll(/<p class="tw-break-words">([\s\S]*?)<\/p>/g),
        ]
          .map((x) => x[1])
          .join(' '),
      );
      return classifyReview(body, app, date, 'https://apps.shopify.com/reviews/' + id, 'Shopify');
    });
}
export function chromeResults(html: string) {
  return [
    ...html.matchAll(
      /href="\.\/detail\/([a-z0-9%-]+)\/([a-p]{32})"[^>]*><\/a>[^]{0,2600}?<h2[^>]*>([^<]*)<\/h2>/g,
    ),
  ].flatMap((m) => {
    const label = plain(m[3]!)
      .split(/\s+(?:[0-5]\.\d|No ratings)\b/)[0]!
      .slice(0, 100);
    if (!label || unsafe.test(label)) return [];
    return [{ label, url: 'https://chromewebstore.google.com/detail/' + m[1] + '/' + m[2] }];
  });
}
export async function commercialScan(read: Read, now: number) {
  const warnings: string[] = [];
  const jobs: Job[] = [];
  const feedback: ReturnType<typeof reviews> = [];
  let projects = 0,
    apps = 0;
  async function marketplace() {
    for (let page = 0; page < 6; page++) {
      try {
        const data = JSON.parse(
          await read(
            'https://www.freelancer.com/api/projects/0.1/projects/active/?limit=100&compact=true&offset=' +
              page * 100,
          ),
        );
        const rows: Project[] = data.result.projects;
        projects += rows.length;
        for (const p of rows) {
          const j = brief(p, now);
          if (j) jobs.push(j);
        }
        // An active listing can disappear between pagination and serialization.
        if (!rows.length || (page + 1) * 100 >= data.result.total_count) break;
      } catch {
        warnings.push('Freelancer sample incomplete');
        break;
      }
    }
  }
  async function directory() {
    try {
      const home = await read('https://apps.shopify.com/');
      const cards = [
        ...home.matchAll(
          /data-app-card-handle-value="([\w-]+)"\s+data-app-card-name-value="([^"]+)"/g,
        ),
      ];
      const seen = new Set<string>();
      for (const [, slug, name] of cards) {
        if (
          !slug ||
          !name ||
          seen.has(slug) ||
          unsafe.test(slug + ' ' + name) ||
          /^shopify\b/i.test(name)
        )
          continue;
        seen.add(slug);
        try {
          const html = await read('https://apps.shopify.com/' + slug + '/reviews?ratings%5B%5D=1');
          feedback.push(...reviews(html, plain(name), now));
          apps++;
        } catch {
          warnings.push('Unavailable reviews for ' + slug);
        }
        if (seen.size >= 16) break;
      }
      if (!feedback.length) warnings.push('No readable recent low-rated reviews');
    } catch {
      warnings.push('App directory unavailable');
    }
  }
  let cloudApps = 0;
  async function atlassian() {
    const base = 'https://marketplace.atlassian.com/rest/2/addons';
    try {
      const apps = JSON.parse(await read(base + '?limit=12&hosting=cloud&cost=paid'))._embedded
        .addons;
      for (const { key, name } of apps.slice(0, 12)) {
        if (!/^[\w.-]+$/.test(key) || unsafe.test(name + ' ' + key)) continue;
        try {
          const data = JSON.parse(await read(base + '/' + key + '/reviews?limit=50'));
          feedback.push(...cloudFeedback(data._embedded.reviews, name, now));
          cloudApps++;
        } catch {
          warnings.push('Review coverage incomplete for ' + name);
        }
      }
      if (!cloudApps) warnings.push('No readable Atlassian products');
    } catch {
      warnings.push('Atlassian marketplace unavailable');
    }
  }
  await Promise.all([marketplace(), directory(), atlassian()]);
  const unique = [...new Map(feedback.map((f) => [f.url, f])).values()];
  const gaps = problems
    .flatMap(([topic, , pilot]) => {
      const evidence = unique.filter((f) => f.issues.some((i) => i === topic));
      const paid = evidence.filter((f) => f.paid);
      const products = new Set(paid.map((f) => f.app)).size;
      return evidence.length >= 2
        ? [
            {
              topic,
              pilot,
              evidence,
              products,
              score: Math.min(80, products * 15 + Math.min(5, paid.length) * 5),
              level: validation(paid.length > 0),
              paidMentions: paid.length,
              confidence:
                products >= 2
                  ? 'Multiple products with reported spending'
                  : paid.length
                    ? 'Reported spending'
                    : 'Complaints only',
            },
          ]
        : [];
    })
    .sort((a, b) => b.score - a.score || a.evidence.length - b.evidence.length);
  return {
    ...groupJobs(jobs),
    gaps,
    feedback: unique,
    projects,
    apps,
    cloudApps,
    warnings,
    checked: new Date(now * 1000).toISOString(),
  };
}
