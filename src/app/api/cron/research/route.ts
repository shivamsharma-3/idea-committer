import { prisma } from '@/lib/prisma';
import { fail, handler, ok } from '@/lib/api';
import { checkBearer } from '@/lib/crypto';
import { env } from '@/lib/env';
import { runDailyResearch } from '@/lib/research';
import { isLlmConfigured } from '@/lib/openai';

export const runtime = 'nodejs';
export const maxDuration = 300;
export const dynamic = 'force-dynamic';

/**
 * The daily research run. Fires at 07:00 IST (01:30 UTC).
 *
 * Guarded three ways: a shared secret, a hard once-per-day lock, and the
 * quality gate inside runDailyResearch itself. The lock matters because the
 * scheduler can and does fire twice, and a duplicate run would spend three
 * model calls to publish nothing.
 */
async function alreadyRanToday(): Promise<boolean> {
  const since = new Date(Date.now() - 20 * 3600 * 1000);
  const previous = await prisma.analyticsEvent.findFirst({
    where: { name: 'research_run', createdAt: { gte: since } },
    select: { id: true },
  });
  return previous !== null;
}

export const GET = handler(async (req) => {
  if (!checkBearer(req.headers.get('authorization'), env.cronSecret)) {
    return fail(401, 'unauthorized', 'Bad cron secret.');
  }

  if (!isLlmConfigured()) {
    return fail(503, 'llm_unavailable', 'No model configured, so there is nothing to research.');
  }

  const force = new URL(req.url).searchParams.get('force') === '1';
  if (!force && (await alreadyRanToday())) {
    return ok({ skipped: true, reason: 'already ran within the last 20 hours' });
  }

  const started = Date.now();
  const result = await runDailyResearch();

  await prisma.analyticsEvent.create({
    data: {
      name: 'research_run',
      props: {
        ...result,
        durationMs: Date.now() - started,
      },
    },
  });

  return ok(result);
});
