// A payment validates a service in the buyer segment where it was observed.
// Never infer software sales, unit prices or a founder's revenue from awards.
export const levels = ['Research lead', 'Market evidence', 'Validated opportunity'] as const;
export type Level = (typeof levels)[number];
type Award = {
  generated_internal_id: string;
  Description: string;
  'Total Outlays': number;
  'Awarding Agency': string;
  'Start Date': string;
};
type Purchase = { url: string; buyer: string; start: string; outlays: number };
export function validation(commercial: boolean, purchases: Purchase[] = []): Level {
  const seen = new Set<string>(),
    buyers = new Set<string>();
  for (const p of purchases) {
    const buyer = p.buyer?.trim().toLowerCase();
    if (
      !buyer ||
      buyer === 'unknown' ||
      !Number.isFinite(p.outlays) ||
      p.outlays <= 0 ||
      !/^https:\/\/www\.usaspending\.gov\/award\/CONT_AWD_[\w-]+$/.test(p.url) ||
      seen.has(p.url)
    )
      continue;
    seen.add(p.url);
    buyers.add(buyer);
  }
  return buyers.size >= 2 ? levels[2] : commercial || buyers.size ? levels[1] : levels[0];
}
const services = [
  [
    'Written translation',
    /\b(?:translations?|translating)\b/i,
    'Deliver a reviewed translation of one public document with a terminology list.',
  ],
  [
    'Audio transcription',
    /\b(?:transcription|transcribing)\b/i,
    'Turn a short public recording into a checked transcript with timestamps.',
  ],
  [
    'Phone interpreting',
    /\b(?:telephonic|telephone|over the phone|over-the-phone|remote video|video remote)\b.*\binterpret(?:ation|ing|ers?)\b/i,
    'Offer remote language coverage through an interpretation supplier.',
  ],
  [
    'Captioning',
    /\b(?:closed captioning|captioning services)\b/i,
    'Prepare synchronized captions and a quality check for one video.',
  ],
  [
    'Graphic design',
    /\bgraphic(?:s)? design\b/i,
    'Design a short publication from supplied copy and deliver accessible source files.',
  ],
  [
    'Video editing',
    /\b(?:video editing|video post.production)\b/i,
    'Edit supplied footage into a short video and include one revision.',
  ],
  [
    'Document conversion',
    /\b(?:document conversion|digital conversion of documents|document digitization)\b/i,
    'Convert a sample of supplied digital files into searchable documents.',
  ],
  [
    'Website maintenance',
    /\b(?:website|web site) (?:maintenance|support)\b/i,
    'Check one public site for outdated content and prepare a maintenance plan.',
  ],
  [
    'Web accessibility testing',
    /\b(?:web(?:site)? accessibility (?:testing|audit)|section 508 testing)\b/i,
    'Review one public workflow and document accessibility defects.',
  ],
] as const;
const day = 86400;
const iso = (n: number) => new Date(n * 1000).toISOString().slice(0, 10);
export function paidServices(rows: Award[], now: number) {
  const seen = new Set<string>();
  const groups = new Map<string, Purchase[]>();
  for (const a of rows) {
    const id = a.generated_internal_id,
      text = a.Description?.trim(),
      start = a['Start Date'],
      outlays = a['Total Outlays'],
      buyer = a['Awarding Agency']?.trim();
    if (
      !text ||
      !buyer ||
      !id ||
      !/^CONT_AWD_[\w-]+$/.test(id) ||
      seen.has(id) ||
      !Number.isFinite(outlays) ||
      outlays <= 0 ||
      !(start >= iso(now - 730 * day) && start <= iso(now))
    )
      continue;
    if (
      text.length > 190 ||
      /\b(?:on.?site|in.person|equipment|software|licenses?|printing|medical|security|hardware|weapons?|surveillance|neuro\w*|github|training|bundled|installation|construction|ASL|sign language|court report(?:er|ing)|production and|photography)\b/i.test(
        text,
      )
    )
      continue;
    const matches = services.filter(([, pattern]) => pattern.test(text));
    if (matches.length !== 1) continue;
    const topic = matches[0]![0];
    if (topic === 'Written translation' && /interpret|language services|localization/i.test(text))
      continue;
    seen.add(id);
    const records = groups.get(topic) ?? [];
    records.push({ url: 'https://www.usaspending.gov/award/' + id, buyer, start, outlays });
    groups.set(topic, records);
  }
  return services
    .flatMap(([topic, , pilot]) => {
      const records = groups.get(topic) ?? [];
      if (!records.length) return [];
      const buyers = new Set(records.map((r) => r.buyer.toLowerCase())).size;
      return [{ topic, pilot, records, buyers, level: validation(true, records) }];
    })
    .sort((a, b) => b.buyers - a.buyers || b.records.length - a.records.length);
}
export async function findPurchases(
  read: (url: string, body: string) => Promise<string>,
  now: number,
) {
  const rows: Award[] = [];
  const warnings: string[] = [];
  // Allow time for outlay reporting. Sample distinct NAICS sectors so translation
  // volume cannot consume all the design and postproduction slots.
  for (const sector of [['541930'], ['561410'], ['541430', '512191'], ['541511', '541519']]) {
    try {
      const request = {
        filters: {
          naics_codes: { require: sector },
          award_type_codes: ['A', 'B', 'C', 'D'],
          time_period: [{ start_date: iso(now - 730 * day), end_date: iso(now - 270 * day) }],
        },
        fields: ['Award ID', 'Description', 'Start Date', 'Total Outlays', 'Awarding Agency'],
        limit: 100,
        sort: 'Start Date',
        order: 'desc',
      };
      const data = JSON.parse(
        await read(
          'https://api.usaspending.gov/api/v2/search/spending_by_award/',
          JSON.stringify(request),
        ),
      );
      rows.push(...data.results);
    } catch {
      warnings.push('Incomplete award sample for ' + sector.join(', '));
    }
  }
  return { checked: iso(now), sampled: rows.length, services: paidServices(rows, now), warnings };
}
