import { SprintStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { enforceRateLimit, fail, handler, ok } from '@/lib/api';
import { requireUser } from '@/lib/auth';
import { expandPlanChunk } from '@/lib/plan-runner';

export const runtime = 'nodejs';
export const maxDuration = 300;
export const dynamic = 'force-dynamic';

/**
 * Plan generation, stage 2, one chunk at a time.
 *
 * Each call writes as many tasks as fit inside its own time budget and then
 * returns honestly, saying how far it got. The caller keeps calling until
 * `done === total`. The hourly lifecycle sweep does the same for anyone who
 * closed the tab, so a plan cannot be stranded half-written.
 *
 * The rate limit is generous because this is a loop the page is *supposed* to
 * drive: a 45-task plan is nine calls, and a retry after a dropped connection
 * is a few more.
 */
export const POST = handler(async (req) => {
  const user = await requireUser();

  const limited = await enforceRateLimit(req, 'plan_expand', 60, 3600);
  if (limited) return limited;

  const sprint = await prisma.sprint.findFirst({
    where: { userId: user.id, status: SprintStatus.ACTIVE },
    orderBy: { createdAt: 'desc' },
    include: { plan: true },
  });

  if (!sprint) return fail(404, 'not_found', 'No sprint is running.');
  if (!sprint.plan) return fail(409, 'no_plan', 'That sprint has no plan to expand.');

  const result = await expandPlanChunk(sprint, sprint.plan, { userId: user.id });

  if (result.state === 'broken') {
    return fail(500, 'plan_corrupt', 'That plan could not be read. Start it again.');
  }

  return ok({
    state: result.state,
    done: result.done,
    total: result.total,
    degraded: result.degraded,
  });
});
