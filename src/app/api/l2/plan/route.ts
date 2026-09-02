import { Pace, SprintStatus } from '@prisma/client';
import { waitUntil } from '@vercel/functions';
import { prisma } from '@/lib/prisma';
import { enforceRateLimit, fail, handler, ok, parseBody } from '@/lib/api';
import { requireUser } from '@/lib/auth';
import { planRequestSchema } from '@/lib/validation';
import { generatePlan, fallbackPlan, recommendPace, type PlanInput } from '@/lib/plan';
import { materialisePlan } from '@/lib/sprint';
import { isLlmConfigured } from '@/lib/openai';
import { track } from '@/lib/analytics';
import { reportError } from '@/lib/observability';
import type { ExperienceLevel } from '@/lib/experience';

export const runtime = 'nodejs';
export const maxDuration = 300;
export const dynamic = 'force-dynamic';

/**
 * Plan generation.
 *
 * The work does not fit in a request. A 30-task plan is an outline call plus
 * six expansion calls, and free inference tiers meter tokens per minute, so
 * the batches are paced apart deliberately - four minutes end to end is
 * normal. No browser waits that long without the user assuming it broke.
 *
 * So POST starts the work and returns immediately; the page polls GET until
 * the plan exists. `waitUntil` keeps the function alive past the response,
 * which is exactly what it is for.
 *
 * The consequence worth knowing: POST answering 202 means the run STARTED.
 * Whether it finished is only knowable from GET.
 */

/** A run older than this is presumed dead and may be retried. */
const STALL_MS = 8 * 60_000;

type RunState = 'idle' | 'running' | 'ready' | 'failed';

export const GET = handler(async () => {
  const user = await requireUser();

  const sprint = await prisma.sprint.findFirst({
    where: { userId: user.id, status: SprintStatus.ACTIVE },
    orderBy: { createdAt: 'desc' },
    include: { plan: true, _count: { select: { tasks: true } } },
  });
  if (!sprint) return fail(404, 'not_found', 'No sprint is running.');

  if (sprint.plan) {
    return ok({
      state: 'ready' satisfies RunState,
      totalTasks: sprint._count.tasks,
      totalDays: sprint.totalDuration,
      rationale: sprint.plan.rationale,
    });
  }

  const run = await latestRun(sprint.id);
  if (!run) return ok({ state: 'idle' satisfies RunState });

  const props = (run.props ?? {}) as { ok?: boolean; error?: string; stage?: string };
  if (props.ok === false) {
    return ok({ state: 'failed' satisfies RunState, error: props.error ?? 'Generation failed.' });
  }

  const stalled = Date.now() - run.createdAt.getTime() > STALL_MS;
  return ok({
    state: (stalled ? 'failed' : 'running') satisfies RunState,
    ...(stalled ? { error: 'That run stopped responding. Try again.' } : {}),
    startedAt: run.createdAt,
  });
});

export const POST = handler(async (req) => {
  const user = await requireUser();

  const limited = await enforceRateLimit(req, 'plan_generate', 6, 3600);
  if (limited) return limited;

  const parsed = await parseBody(req, planRequestSchema);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;

  const sprint = await prisma.sprint.findFirst({
    where: { userId: user.id, status: SprintStatus.ACTIVE },
    orderBy: { createdAt: 'desc' },
    include: { plan: true, idea: true },
  });
  if (!sprint) return fail(404, 'not_found', 'No sprint is running.');
  if (sprint.plan) return fail(409, 'plan_exists', 'This sprint already has a plan.');

  // Two tabs, or an impatient second click, must not run this twice: the
  // second run would spend a few minutes of inference to hit `plan_exists`.
  const run = await latestRun(sprint.id);
  if (run && Date.now() - run.createdAt.getTime() < STALL_MS) {
    const props = (run.props ?? {}) as { ok?: boolean };
    if (props.ok !== false) {
      return ok({ state: 'running' satisfies RunState, startedAt: run.createdAt }, { status: 202 });
    }
  }

  // The profile is worth keeping: it is reused by scoring and by any later
  // sprint, so the pace screen is not asking these questions again.
  await prisma.user.update({
    where: { id: user.id },
    data: {
      ...(body.skills.length ? { skills: body.skills } : {}),
      ...(body.dailyHours !== null ? { dailyHours: body.dailyHours } : {}),
      ...(body.budget !== null ? { budget: body.budget } : {}),
      preferredPace: body.pace,
      lastActiveAt: new Date(),
    },
  });

  const ideaText = sprint.ideaText ?? sprint.idea?.name ?? sprint.commitment;
  const skills = body.skills.length ? body.skills : user.skills;
  const dailyHours = body.dailyHours ?? user.dailyHours;

  let pace: Exclude<Pace, 'AI_RECOMMENDED'>;
  let paceReason: string | null = null;

  if (body.pace === Pace.AI_RECOMMENDED) {
    const recommended = await recommendPace({
      ideaText,
      commitment: sprint.commitment,
      skills,
      dailyHours,
      difficulty: sprint.idea?.difficulty ?? null,
    });
    pace = recommended.pace;
    paceReason = recommended.reason;
  } else {
    pace = body.pace as Exclude<Pace, 'AI_RECOMMENDED'>;
  }

  const input: PlanInput = {
    ideaText,
    commitment: sprint.commitment,
    idea: sprint.idea,
    skills,
    dailyHours,
    budget: body.budget ?? user.budget,
    pace,
    experienceLevel: (body.experienceLevel ?? null) as ExperienceLevel | null,
  };

  const started = new Date();
  await prisma.analyticsEvent.create({
    data: {
      name: 'plan_requested',
      userId: user.id,
      sprintId: sprint.id,
      props: { pace, paceReason, requestedPace: body.pace },
    },
  });

  waitUntil(
    (async () => {
      try {
        // No model configured is not an error the user should be stuck behind:
        // the fallback plan is a real, usable 30-day skeleton.
        const generated = isLlmConfigured() ? await generatePlan(input) : fallbackPlan(input);
        const result = await materialisePlan(sprint, generated, pace);

        await track('plan_generated', {
          userId: user.id,
          sprintId: sprint.id,
          props: {
            ok: true,
            pace,
            source: generated.source,
            totalTasks: result.totalTasks,
            totalDays: generated.totalDays,
            degradedDays: generated.degradedDays.length,
            durationMs: Date.now() - started.getTime(),
          },
        });
      } catch (error) {
        reportError(error, { scope: 'plan', tags: { sprintId: sprint.id } });
        await prisma.analyticsEvent
          .create({
            data: {
              name: 'plan_failed',
              userId: user.id,
              sprintId: sprint.id,
              props: {
                ok: false,
                error: error instanceof Error ? error.message.slice(0, 300) : 'unknown',
                durationMs: Date.now() - started.getTime(),
              },
            },
          })
          .catch(() => undefined);
      }
    })(),
  );

  return ok(
    { state: 'running' satisfies RunState, pace, paceReason, startedAt: started },
    { status: 202 },
  );
});

/** The most recent start/finish marker for this sprint's generation. */
async function latestRun(sprintId: string) {
  return prisma.analyticsEvent.findFirst({
    where: { sprintId, name: { in: ['plan_requested', 'plan_generated', 'plan_failed'] } },
    orderBy: { createdAt: 'desc' },
  });
}
