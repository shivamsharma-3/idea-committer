const test = require('node:test');
const assert = require('node:assert/strict');
const { parseCloudScan } = require('../src/lib/cloud-research.ts');
const { applyScan } = require('../src/lib/market-library.ts');
function sample() {
  const task = 'Schedule patient appointments';
  const sources = [1, 2].map((n) => ({
    url: 'https://appsumo.com/products/demo/reviews/review-' + n + '/',
    product: 'Demo',
    date: new Date().toISOString().slice(0, 10),
  }));
  const proof = { task, variants: [task], accounts: 2, products: 1, sources };
  const row = {
    name: task,
    mode: 'remote',
    sampled: true,
    key: 'software-demo',
    skills: [],
    description: 'demo',
    score: 42,
    reason: '',
    prices: sources,
    evidence: sources,
  };
  const discovery = {
    distinctAccounts: 2,
    qualified: [proof],
    semantic: { pairs: [] },
    leads: [],
  };
  const privateMarkets = {
    discovery,
    software: [{}],
    history: { stop: false },
    checked: new Date().toISOString(),
    directTasks: [],
    charts: { offers: [] },
    services: [],
  };
  const commercial = {
    privateMarkets,
    purchases: { services: [] },
    audit: { support: [], requests: [], offers: [], awards: [] },
    gaps: [],
    topics: [],
    feedback: [],
    jobs: [],
  };
  return {
    commercial,
    results: [row],
    warnings: [],
    shortlist: [row.key],
    opportunities: {
      Validated: [{ ...proof, checked: 2, observationDays: 1, reason: 'confirmed' }],
      Promising: [],
      Emerging: [],
    },
  };
}
async function run(change, legacy = false) {
  const r = sample();
  change(r);
  const s = parseCloudScan(JSON.stringify(r));
  let created = 0;
  const db = {
    ideaLibrary: {
      findMany: async () => [],
      createMany: async () => ({ count: ++created }),
    },
  };
  const result = await applyScan(db, s, false, legacy ? undefined : s.publication);
  assert.equal(result.published, created);
  return created;
}
test('validated exact purchase plus shortlist can publish', async () =>
  assert.equal(await run(() => {}), 1));
for (const [name, change] of Object.entries({
  'legacy unsigned classification': (r) => delete r.opportunities,
  'not shortlisted': (r) => (r.shortlist = []),
  'wrong niche': (r) => (r.results[0].name = 'Book restaurant tables'),
  'related task': (r) =>
    r.commercial.privateMarkets.discovery.qualified[0].variants.push('Organize patient records'),
  'renamed review URL': (r) =>
    (r.opportunities.Validated[0].sources[1].url =
      'https://appsumo.com/products/demo/reviews/renamed-1/'),
  'missing buyer proof': (r) => (r.commercial.privateMarkets.discovery.qualified = []),
  'local service': (r) => (r.results[0].mode = 'local'),
  'no commercial score': (r) => delete r.results[0].score,
  emerging: (r) => r.opportunities.Emerging.push(r.opportunities.Validated.pop()),
  promising: (r) => r.opportunities.Promising.push(r.opportunities.Validated.pop()),
})) {
  test(name + ' cannot publish', async () => assert.equal(await run(change), 0));
}
test('legacy scheduler cannot publish', async () => assert.equal(await run(() => {}, true), 0));
