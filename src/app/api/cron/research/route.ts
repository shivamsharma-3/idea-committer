import { prisma } from '@/lib/prisma';
import { fail, handler, ok } from '@/lib/api';
import { checkBearer } from '@/lib/crypto';
import { env } from '@/lib/env';
import { applyScan, refreshMarketLibrary } from '@/lib/market-library';
import { cloudIdentity, parseCloudScan } from '@/lib/cloud-research';
import { waitUntil } from '@vercel/functions';
import { privateStage, researchRehearsal } from '@/lib/staging-policy.mjs';

export const runtime = 'nodejs';
export const maxDuration = 300;
export const dynamic = 'force-dynamic';

export const POST = handler(async (req) => {
  const preview = privateStage(process.env);
  if (preview && !researchRehearsal(process.env)) return fail(404, 'disabled', 'Disabled');
  const token = req.headers.get('authorization')?.match(/^Bearer ([\w.-]+)$/)?.[1];
  if (!token || token.split('.').length !== 3)
    return fail(401, 'unauthorized', 'Workflow required');
  if (Number(req.headers.get('content-length')) > 3500000)
    return fail(413, 'size', 'Report too large');
  const body = await req.text();
  if (Buffer.byteLength(body) > 3500000) return fail(413, 'size', 'Report too large');
  let runId;
  try {
    runId = await cloudIdentity(token, body, preview);
  } catch {
    return fail(401, 'unauthorized', 'Workflow verification failed');
  }
  let scan;
  try {
    scan = parseCloudScan(body);
  } catch {
    return fail(422, 'invalid', 'Invalid or expired research report');
  }
  const id = 'cloud-research-' + runId;
  const receipt = await prisma.$transaction(
    async (tx) => {
      const claimed = await tx.analyticsEvent.createMany({
        data: [{ id, name: 'research_run', props: { ok: false } }],
        skipDuplicates: true,
      });
      if (!claimed.count) return { duplicate: true };
      const result = await applyScan(tx, scan, preview, scan.publication);
      if (!result.ok) throw Error('Incomplete research');
      await tx.analyticsEvent.update({
        where: { id },
        data: { props: JSON.parse(JSON.stringify({ ...result, runId, source: 'cloud' })) },
      });
      return { duplicate: false, published: result.published, evidence: result.evidence.length };
    },
    { timeout: 30000 },
  );
  return ok({ ok: true, runId, dryRun: preview, ...receipt });
});

/**
 * The research run. Fires twice a day: 07:00 and 19:00 IST (01:30 and 13:30
 * UTC).
 *
 * Authenticated, keyless market scans reuse a UTC half-day slot. Concurrent
 * requests can overlap, so the library also enforces a unique market key.
 */
/**
 * Has this half-day slot already had its run?
 *
 * This replaced a rolling ten-hour lock, which quietly ate one of the two
 * daily runs. The two slots are twelve hours apart, so a ten-hour window only
 * tolerates two hours of lateness before it swallows the next one - and
 * schedulers are routinely later than that. Observed on 2 Sep: the 01:30 run
 * fired at 03:36, which pushed the lock to 13:36, and the 13:30 evening run
 * was rejected six minutes inside it. A rejected run writes no analytics row,
 * so it left no trace at all; the library simply gained nothing that evening.
 *
 * Slots are absolute rather than relative, so lateness cannot cascade: a run
 * belongs to the UTC half-day it starts in, and each half-day admits one.
 */
async function alreadyRanThisSlot(now: Date): Promise<boolean> {
  const slotStart = new Date(now);
  slotStart.setUTCHours(now.getUTCHours() < 12 ? 0 : 12, 0, 0, 0);

  // Only a SUCCESSFUL run claims the slot. A failed one must not, or a single
  // transient rejection costs the whole half-day: the run at 14:58 on 2 Sep
  // died in 1.2 seconds because plan generation was spending the same 8,000
  // tokens-per-minute budget at that moment, and under the first version of
  // this lock that one collision would have blocked every retry until midnight.
  const previous = await prisma.analyticsEvent.findFirst({
    where: {
      name: 'research_run',
      createdAt: { gte: slotStart },
      props: { path: ['ok'], equals: true },
    },
    select: { id: true },
  });
  return previous !== null;
}

export const GET = handler(async (req) => {
  const preview = privateStage(process.env);
  if (preview && !researchRehearsal(process.env))
    return fail(404, 'disabled', 'Research is disabled in staging.');
  if (!checkBearer(req.headers.get('authorization'), env.cronSecret)) {
    return fail(401, 'unauthorized', 'Bad cron secret.');
  }

  const force = !preview && new URL(req.url).searchParams.get('force') === '1';
  if (!force && (await alreadyRanThisSlot(new Date()))) {
    return ok({ skipped: true, reason: 'this half-day slot has already run' });
  }

  // Answer straight away and finish the work afterwards.
  //
  // A full run takes a little over two minutes; external schedulers cut the
  // connection long before that - cron-job.org's ceiling is 30 seconds - and
  // would record every successful run as a timeout, then disable the job for
  // repeated failures. `waitUntil` keeps the function alive past the response,
  // which is exactly the case it exists for.
  //
  // The consequence worth knowing: the caller is told the run STARTED, not
  // that it succeeded. The outcome lands in the `research_run` analytics row,
  // which is where to look for what actually happened.
  const started = Date.now();

  waitUntil(
    (async () => {
      try {
        const result = await refreshMarketLibrary(preview);
        await prisma.analyticsEvent.create({
          data: {
            name: 'research_run',
            props: { ...result, durationMs: Date.now() - started },
          },
        });
      } catch (error) {
        // Nothing is awaiting this, so a throw here would vanish silently.
        await prisma.analyticsEvent
          .create({
            data: {
              name: 'research_run',
              props: {
                ok: false,
                error: error instanceof Error ? error.message.slice(0, 300) : 'unknown',
                durationMs: Date.now() - started,
              },
            },
          })
          .catch(() => undefined);
      }
    })(),
  );

  return ok({ started: true });
});
