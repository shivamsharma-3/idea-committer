import { z } from 'zod';
import { SprintStatus, StallReason } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { enforceRateLimit, fail, handler, ok, parseBody } from '@/lib/api';
import { requireUser } from '@/lib/auth';
import { applyStall } from '@/lib/stall';
import { pauseSprint } from '@/lib/pause';
import { moderateText, runSelfHarmProtocol } from '@/lib/moderation';
import { countryFromRequest } from '@/lib/crisis';
import { track } from '@/lib/analytics';

export const runtime = 'nodejs';

const schema = z.object({
  reason: z.nativeEnum(StallReason),
  note: z.string().trim().max(600).optional(),
});

/**
 * "You got stuck. Why?"
 *
 * The answer restructures the plan. It is not an appeal, it does not need
 * approving, and it cannot make anything worse: the sprint stays alive, the
 * review closes, and the days that remain are re-dated to fit the person who
 * is actually doing them.
 *
 * There is deliberately no verdict on whether the reason is good enough.
 * Grading somebody's explanation for stopping is how a commitment device turns
 * into something people lie to.
 */
export const POST = handler(async (req) => {
  const user = await requireUser();

  const limited = await enforceRateLimit(req, 'sprint_stall', 6, 3600);
  if (limited) return limited;

  const parsed = await parseBody(req, schema);
  if (!parsed.ok) return parsed.response;
  const { reason, note } = parsed.data;

  const sprint = await prisma.sprint.findFirst({
    where: {
      userId: user.id,
      status: { in: [SprintStatus.ACTIVE, SprintStatus.PAUSED] },
    },
    orderBy: { createdAt: 'desc' },
  });
  if (!sprint) return fail(404, 'not_found', 'No sprint is running.');
  if (sprint.currentDay === 0) {
    return fail(409, 'plan_pending', 'The plan is still being written.');
  }

  // Free text reaches a model in moderation, and distress outranks everything
  // else on this route in particular - it is reached by people having a bad
  // week, by definition.
  if (note) {
    const moderation = await moderateText(note, { surface: 'private' });
    if (moderation.selfHarm) {
      const { response } = await runSelfHarmProtocol({
        userId: user.id,
        sprintId: sprint.id,
        categories: moderation.categories,
        countryCode: countryFromRequest(req),
      });
      return ok({ paused: true, message: response });
    }
  }

  const { plan, diagnosis } = await applyStall(sprint, reason, note ?? null);

  /*
   * A pause is a real pause, taken through the existing path rather than
   * reimplemented here. That path owns the ceilings, the re-dating and the
   * auto-resume; a second copy would drift from it and quietly hand somebody
   * an unlimited pause.
   */
  let paused = false;
  if (plan.kind === 'pause') {
    const result = await pauseSprint(sprint, plan.days);
    paused = result.ok;
  }

  await track('stall_diagnosed', {
    userId: user.id,
    sprintId: sprint.id,
    props: {
      reason,
      kind: plan.kind,
      overweightDays: diagnosis.overweightDays,
      observedLoad: diagnosis.observedLoad,
      committedLoad: diagnosis.committedLoad,
    },
  });

  if (plan.kind === 'rescope' || plan.kind === 'shorten' || plan.kind === 'lighten') {
    await track('plan_restructured', {
      userId: user.id,
      sprintId: sprint.id,
      props: { kind: plan.kind, count: sprint.restructureCount + 1 },
    });
  }

  return ok({ plan, diagnosis, paused });
});
