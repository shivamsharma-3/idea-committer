import { createHash } from 'node:crypto';
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { z } from 'zod';
import type { scanMarkets } from './market-scan';
import { softwareEligible } from './problem-discovery';
import { evidenceDigest } from './evidence-digest';

const issuer = 'https://token.actions.githubusercontent.com';
const keys = createRemoteJWKSet(new URL(issuer + '/.well-known/jwks'));
const repo = 'shivamsharma-3/offpaper-research';
export async function cloudIdentity(
  token: string,
  body: string,
  preview: boolean,
  getKey: JWTVerifyGetKey = keys,
) {
  const digest = createHash('sha256').update(body).digest('hex');
  const { payload } = await jwtVerify(token, getKey, {
    issuer,
    algorithms: ['RS256'],
    audience: 'offpaper-' + (preview ? 'preview' : 'live') + '-' + digest,
    requiredClaims: ['exp', 'iat', 'sub'],
    maxTokenAge: 360,
    clockTolerance: 5,
  });
  if (
    payload.repository !== repo ||
    payload.repository_id !== '1515431230' ||
    payload.repository_owner_id !== '173940018' ||
    payload.repository_visibility !== 'private' ||
    payload.ref !== 'refs/heads/main' ||
    payload.workflow_ref !== repo + '/.github/workflows/research.yml@refs/heads/main' ||
    !['schedule', 'workflow_dispatch'].includes(String(payload.event_name)) ||
    typeof payload.run_id !== 'string' ||
    !/^\d{1,25}$/.test(payload.run_id)
  )
    throw Error('Workflow identity rejected');
  return payload.run_id;
}
const url = z.string().url().startsWith('https://');
const proof = z
  .object({
    task: z.string().min(3),
    variants: z.array(z.string()).nonempty(),
    accounts: z.number().int().min(2),
    products: z.number().int().positive(),
    sources: z
      .array(
        z.object({
          product: z.string(),
          date: z.string(),
          url: url.regex(/^https:\/\/appsumo\.com\/products\/[a-z0-9-]+\/reviews\/[\w-]+\/$/),
        }),
      )
      .min(2),
  })
  .refine((x) => new Set(x.sources.map((s) => s.url)).size === x.accounts);
const review = z.object({
  task: z.string().min(3).max(100),
  accounts: z.number().int().positive(),
  observationDays: z.number().int().min(1).max(30),
  reason: z.string().max(250),
  sources: z
    .array(
      z.object({
        product: z.string(),
        date: z.string(),
        url: url.regex(/^https:\/\/appsumo\.com\/products\/[a-z0-9-]+\/reviews\/[\w-]+-\d+\/$/),
      }),
    )
    .nonempty(),
});
const reviewTiers = z.object({
  Emerging: z.array(review),
  Promising: z.array(review),
  Validated: z.array(review.extend({ checked: z.number().int().min(2) })),
});
export type Publication = {
  tiers: z.infer<typeof reviewTiers>;
  keys: string[];
};
type Scan = Awaited<ReturnType<typeof scanMarkets>>;
export function parseCloudScan(raw: string) {
  const scan = JSON.parse(raw) as Scan & {
    followup?: { discovery: Scan['commercial']['privateMarkets']['discovery'] };
  };
  const market = scan.commercial.privateMarkets;
  const d = market.discovery;
  if (
    !market.software.length ||
    !d.distinctAccounts ||
    market.history.stop ||
    !Array.isArray(scan.results) ||
    !Array.isArray(scan.warnings) ||
    !(Math.abs(Date.now() - Date.parse(market.checked)) < 24 * 3600000)
  )
    throw Error('Incomplete scan');
  const extra = scan.followup?.discovery;
  // Never add account counts across passes. Repeated samples may cover the same buyers.
  d.qualified = z
    .array(proof)
    .parse([...d.qualified, ...(extra?.qualified ?? [])])
    .filter((row, i, all) => all.findIndex((p) => p.task === row.task) === i);
  d.sharedJobs = [...(d.sharedJobs ?? []), ...(extra?.sharedJobs ?? [])].filter(
    (j, i, a) => a.findIndex((x) => x.job === j.job) === i,
  );
  z.array(
    z.object({
      name: z.string(),
      detail: z.string(),
      pilot: z.string(),
      sources: z.array(z.object({ url, label: z.string() })),
    }),
  ).parse(evidenceDigest(scan.commercial));
  for (const row of scan.results) {
    if (!row.sampled || row.mode !== 'remote' || !('score' in row)) continue;
    z.object({
      score: z.number().positive(),
      key: z.string().startsWith('software-'),
      name: z.string().min(1),
      reason: z.literal(''),
      prices: z.array(z.object({ url })).min(2),
      evidence: z.array(z.object({ url })).min(1),
      description: z.string(),
      skills: z.array(z.string()),
    }).parse(row);
  }
  // Older signed reports remain readable, but cannot authorize publication.
  const input = scan as Scan & { opportunities?: unknown; shortlist?: unknown };
  const tiers = reviewTiers.parse(
    input.opportunities ?? { Emerging: [], Promising: [], Validated: [] },
  );
  const keys = z
    .array(z.string())
    .max(5)
    .parse(input.shortlist ?? []);
  d.qualified = d.qualified.filter((q) => {
    const tier = tiers.Validated.find((t) => t.task === q.task);
    if (!tier || tier.checked < 2 || q.sources.length !== q.accounts) return false;
    const ids = new Set(tier.sources.map((s) => s.url.match(/-(\d+)\/$/)?.[1]));
    return (
      ids.size === tier.accounts &&
      q.variants.every((name) =>
        softwareEligible({ sampled: true, mode: 'remote', name }, [{ ...q, variants: [q.task] }]),
      ) &&
      q.sources.every((s) =>
        tier.sources.some(
          (t) =>
            t.url === s.url &&
            t.date === s.date &&
            t.product === s.product &&
            Date.parse(t.date) <= Date.now() &&
            Date.parse(t.date) >= Date.now() - 730 * 86400000,
        ),
      )
    );
  });
  return { ...scan, publication: { tiers, keys } };
}
