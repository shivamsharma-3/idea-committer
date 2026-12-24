import { prisma } from '@/lib/prisma';
import { fail, handler, ok } from '@/lib/api';
import { checkBearer } from '@/lib/crypto';
import { env } from '@/lib/env';
import { runDailyResearch } from '@/lib/research';
import { isLlmConfigured } from '@/lib/openai';
import { waitUntil } from '@vercel/functions';
import { privateStage } from '@/lib/staging-policy.mjs';

export const runtime = 'nodejs';
export const maxDuration = 300;
export const dynamic = 'force-dynamic';

/**
 * The research run. Fires twice a day: 07:00 and 19:00 IST (01:30 and 13:30
 * UTC).
 *
 * Guarded three ways: a shared secret, a lock, and the quality gate inside
 * runDailyResearch itself. The lock matters because schedulers do fire twice,
 * and a duplicate run spends model calls to publish nothing.
 *
 * The window is 10 hours, not 20. Twice-daily runs are 12 hours apart, so the
 * old 20-hour lock would have swallowed the evening run entirely - the job
 * would have looked scheduled and silently only ever run once.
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
  if (privateStage(process.env)) return fail(404, 'disabled', 'Research is disabled in staging.');
  if (!checkBearer(req.headers.get('authorization'), env.cronSecret)) {
    return fail(401, 'unauthorized', 'Bad cron secret.');
  }

  if (!isLlmConfigured()) {
    return fail(503, 'llm_unavailable', 'No model configured, so there is nothing to research.');
  }

  const force = new URL(req.url).searchParams.get('force') === '1';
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
        const result = await runDailyResearch();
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
