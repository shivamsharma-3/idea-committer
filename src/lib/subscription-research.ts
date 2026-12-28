// Focused validation is separate from open discovery. Never feed these seeded
// results back into the software question counts or the publication score.
type Read = (url: string, body?: string) => Promise<string>;
const day = 86400;
const iso = (ts: number) => new Date(ts * 1000).toISOString().slice(0, 10);
const blocked = /\b(?:neuro\w*|github|password|credential|bypass|malware|hacking)\b|@/i;
const clean = (s: string) =>
  s
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&pound;/g, '£')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
const benchmarks = [
  [
    'Recurr',
    'https://recurr.me/',
    'Team · up to five seats',
    /Team (\$[\d.]+) per month, includes up to 5 seats/i,
  ],
  ['Subrina', 'https://subrina.io/', 'Growth', /Growth (\$[\d.]+) per month/i],
  ['SeatSweep', 'https://getserviceapps.com/seatsweep/', 'Pro', /Pro (\$[\d.]+)\/mo/i],
  [
    'Venduris',
    'https://venduris.com/services/saas-license-audit',
    'Audit · up to 20 vendors',
    /(\$[\d,]+) for up to 20 vendors/i,
  ],
  [
    'Nivaan',
    'https://www.nivaan.co.uk/software',
    'Audit · starting price',
    /from (£[\d,]+) (?:·|&middot;) 2 weeks/i,
  ],
] as const;
type Question = { url: string; title: string; createdAt: string };
export function supportSignal(row: Question, now: number) {
  const id = row.url?.match(
    /^https:\/\/learn\.microsoft\.com\/en-us\/answers\/questions\/(\d+)\/[a-z0-9-]+$/,
  )?.[1];
  const date = Date.parse(row.createdAt) / 1000;
  if (
    !id ||
    !(date >= now - 730 * day && date <= now) ||
    !row.title ||
    blocked.test(row.title + ' ' + row.url)
  )
    return;
  const t = row.title.split(' - Microsoft Q&A')[0]!;
  if (/are now reduced|announcing removal/i.test(t)) return;
  const kind = /duplicate subscription|double (?:charg|bill)|billed twice/i.test(t)
    ? 'Duplicate billing'
    : /\b(?:unused|unassigned)\b/i.test(t) &&
        /licen[cs]e/i.test(t) &&
        /pay|remov|charg|bill|refund|cancel/i.test(t)
      ? 'Unused seats'
      : /licen[cs]e/i.test(t) &&
          /reduc|decreas|bought .{0,15}by mistake/i.test(t) &&
          !/announcing|activation/i.test(t)
        ? 'Seat reduction'
        : '';
  if (!kind) return;
  // Do not retain unstructured support text, invoice numbers or account details.
  return { id, kind, url: row.url, posted: iso(date) };
}
type Award = {
  generated_internal_id: string;
  Description: string;
  'Total Outlays': number | null;
  'Awarding Agency': string;
  'Start Date': string;
};
export function federalEvidence(rows: Award[]) {
  const records = new Map<
    string,
    { url: string; agency: string; description: string; start: string; outlays: number }
  >();
  for (const row of rows) {
    const key = row.generated_internal_id;
    if (
      !/^CONT_AWD_[A-Za-z0-9_-]+$/.test(key) ||
      !/\b(?:software asset management|saas management|licen[cs]e optimi[sz]ation)\b/i.test(
        row.Description,
      ) ||
      blocked.test(row.Description)
    )
      continue;
    const amount = row['Total Outlays'];
    if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) continue;
    records.set(key, {
      url: 'https://www.usaspending.gov/award/' + key,
      agency: row['Awarding Agency'],
      description: row.Description.slice(0, 190),
      start: row['Start Date'],
      outlays: amount,
    });
  }
  return [...records.values()];
}
export function auditBrief(title: string) {
  if (
    !title ||
    blocked.test(title) ||
    /develop|build|integrat|website|test(?:er|ing)|marketing|subscription (?:app|platform)|payment gateway|developer|seo\b/i.test(
      title,
    )
  )
    return false;
  return (
    /\b(?:saas|software|licen[cs]es?|subscriptions?)\b/i.test(title) &&
    /\b(?:spend|costs?|renewals?|unused|waste|licen[cs]e audit|subscription audit|saas audit)\b/i.test(
      title,
    ) &&
    /\b(?:audit|review|optimi[sz]ation|reduc\w*|reconcile|analysis|saving\w*)\b/i.test(title)
  );
}
export async function investigate(read: Read, now: number) {
  const warnings: string[] = [];
  const support = new Map<string, NonNullable<ReturnType<typeof supportSignal>>>();
  let questions = 0;
  async function microsoft() {
    for (const search of [
      '"unused licenses"',
      '"unassigned licenses"',
      'paying for unused licenses',
      '"duplicate subscription"',
      'reduce licenses subscription',
    ]) {
      try {
        const url =
          'https://learn.microsoft.com/api/search?' +
          new URLSearchParams({
            search,
            locale: 'en-us',
            $filter: "category eq 'QnA'",
            $top: '30',
          });
        const data = JSON.parse(await read(url));
        for (const row of data.results) {
          questions++;
          const signal = supportSignal(row, now);
          if (signal) support.set(signal.id, signal);
        }
      } catch {
        warnings.push('Microsoft Q&A coverage incomplete');
        break;
      }
    }
  }
  const offers: { name: string; url: string; scope: string; price: string; billing: string }[] = [];
  async function pricing() {
    await Promise.all(
      benchmarks.map(async ([name, url, scope, re]) => {
        try {
          const body = clean(await read(url));
          const price = body.match(re)?.[1];
          if (!price) throw Error();
          offers.push({
            name,
            url,
            scope,
            price,
            billing: scope.startsWith('Audit') ? 'one-off' : 'monthly',
          });
        } catch {
          warnings.push('Unconfirmed price for ' + name);
        }
      }),
    );
  }
  async function procurement() {
    try {
      const body = JSON.stringify({
        filters: {
          keywords: [
            'SAAS MANAGEMENT',
            'LICENSE OPTIMIZATION',
            'SOFTWARE ASSET MANAGEMENT',
            'LICENSE RECLAMATION',
            'SAAS AUDIT',
            'SUBSCRIPTION AUDIT',
          ],
          award_type_codes: ['A', 'B', 'C', 'D'],
          time_period: [{ start_date: iso(now - 730 * day), end_date: iso(now) }],
        },
        fields: [
          'Award ID',
          'Description',
          'Award Amount',
          'Start Date',
          'Total Outlays',
          'Awarding Agency',
        ],
        limit: 100,
      });
      const data = JSON.parse(
        await read('https://api.usaspending.gov/api/v2/search/spending_by_award/', body),
      );
      if (data.page_metadata?.hasNext) warnings.push('Federal results limited to first page');
      return federalEvidence(data.results);
    } catch {
      warnings.push('USAspending search unavailable');
      return [];
    }
  }
  const requests = new Map<string, { title: string; url: string }>();
  let listings = 0;
  async function hiring() {
    const seen = new Set<number>();
    for (const q of ['subscription audit', 'saas spend', 'software license audit']) {
      try {
        const data = JSON.parse(
          await read(
            'https://www.freelancer.com/api/projects/0.1/projects/active/?' +
              new URLSearchParams({ query: q, limit: '50', compact: 'true' }),
          ),
        );
        for (const p of data.result.projects) {
          if (
            !p.id ||
            p.deleted ||
            p.nonpublic ||
            p.status !== 'active' ||
            seen.has(p.id) ||
            !/^[-\w]+\/[-\w]+$/.test(p.seo_url)
          )
            continue;
          seen.add(p.id);
          listings++;
          if (auditBrief(p.title))
            requests.set(p.seo_url, {
              title: p.title,
              url: 'https://www.freelancer.com/projects/' + p.seo_url,
            });
        }
      } catch {
        warnings.push('Audit brief search incomplete');
        break;
      }
    }
  }
  const [awards] = await Promise.all([procurement(), pricing(), microsoft(), hiring()]);
  return {
    questions,
    support: [...support.values()],
    offers: offers.sort((a, b) => a.name.localeCompare(b.name)),
    awards,
    listings,
    requests: [...requests.values()],
    warnings,
  };
}
