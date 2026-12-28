import { Pace, SprintStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { enforceRateLimit, fail, handler, ok, parseBody } from '@/lib/api';
import { requireUser } from '@/lib/auth';
import { planRequestSchema } from '@/lib/validation';
import { planOutline, recommendPace, type PlanInput } from '@/lib/plan';
import { beginPlan, type PlanDraft } from '@/lib/sprint';
import { isLlmConfigured } from '@/lib/openai';
import { track } from '@/lib/analytics';
import type { ExperienceLevel } from '@/lib/experience';

export const runtime = 'nodejs';
export const maxDuration = 300;
export const dynamic = 'force-dynamic';

/**
 * Plan generation, stage 1.
 *
 * Generation cannot run in one request. The outline call plus six paced
 * expansion batches lands within seconds of the 300s function ceiling, and the
 * first attempt at this did exactly that: the function was killed mid-run
 * having written nothing, with no error recorded, so the page could not tell
 * "still working" from "dead". Waiting longer would not have helped - the
 * ceiling is the ceiling.
 *
 * So the work is chunked and resumable instead. This route does the outline
 * and opens the plan row; POST /api/l2/plan/expand writes the tasks a few at a
 * time; the page drives it and GET reports progress. Every step is idempotent,
 * so a dropped connection costs one batch rather than the whole plan.
 *
 * A plan is finished when `sprint.currentDay > 0`. Nothing else in the app
 * should read a half-written plan.
 */

type RunState = 'idle' | 'outlining' | 'expanding' | 'ready' | 'failed';

export const GET = handler(async () => {
  const user = await requireUser();

  const sprint = await prisma.sprint.findFirst({
    where: { userId: user.id, status: SprintStatus.ACTIVE },
    orderBy: { createdAt: 'desc' },
    include: { plan: true, _count: { select: { tasks: true } } },
  });
  if (!sprint) return fail(404, 'not_found', 'No sprint is running.');

  if (!sprint.plan) return ok({ state: 'idle' satisfies RunState, done: 0, total: 0 });

  const done = sprint._count.tasks;
  const total = sprint.plan.totalTasks;

  if (sprint.currentDay > 0) {
    return ok({
      state: 'ready' satisfies RunState,
      done,
      total,
      totalDays: sprint.totalDuration,
      rationale: sprint.plan.rationale,
    });
  }

  return ok({
    state: 'expanding' satisfies RunState,
    done,
    total,
    rationale: sprint.plan.rationale,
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
  if (sprint.currentDay > 0) return fail(409, 'plan_exists', 'This sprint already has a plan.');

  // Already outlined and part-expanded. Say so rather than starting again and
  // throwing away tasks that have already been paid for.
  if (sprint.plan) {
    const done = await prisma.executionTask.count({ where: { sprintId: sprint.id } });
    return ok(
      { state: 'expanding' satisfies RunState, done, total: sprint.plan.totalTasks },
      { status: 202 },
    );
  }

  if (!isLlmConfigured()) {
    return fail(503, 'llm_unavailable', 'The planner is not available right now.');
  }

  // The profile is worth keeping: scoring and any later sprint reuse it, so
  // the pace screen is not asking these questions twice.
  await prisma.user.update({
    where: { id: user.id },
    data: {
      ...(body.skills.length ? { skills: body.skills } : {}),
      ...(!sprint.dailyMinutes && body.dailyHours !== null ? { dailyHours: body.dailyHours } : {}),
      ...(body.budget !== null ? { budget: body.budget } : {}),
      ...(!sprint.dailyMinutes ? { preferredPace: body.pace } : {}),
      lastActiveAt: new Date(),
    },
  });

  const ideaText = sprint.ideaText ?? sprint.idea?.name ?? sprint.commitment;
  const skills = body.skills.length ? body.skills : user.skills;
  const dailyHours = sprint.dailyMinutes
    ? sprint.dailyMinutes / 60
    : (body.dailyHours ?? user.dailyHours);

  /*
   * The commitment score's biggest unknown, if this idea was scored.
   *
   * This is the point of scoring at all. A score that only produces a number
   * is a verdict; a score that decides what day one attacks is a plan. Someone
   * whose weakest axis is evidence should spend day one talking to buyers
   * rather than choosing a font, however good the rest of the plan is.
   */
  const score = await prisma.l1Score
    .findFirst({
      where: {
        userId: user.id,
        convertedToSprint: true,
        ...(sprint.ideaLibraryId ? { ideaLibraryId: sprint.ideaLibraryId } : { ideaText }),
      },
      orderBy: { createdAt: 'desc' },
      select: { firstMove: true },
    })
    .catch(() => null);

  let pace: Exclude<Pace, 'AI_RECOMMENDED'>;
  let paceReason: string | null = null;

  if (sprint.dailyMinutes) {
    // A sprint-specific time budget takes priority over an older profile preference.
    pace =
      sprint.dailyMinutes <= 120
        ? Pace.SLOW
        : sprint.dailyMinutes >= 300
          ? Pace.FAST
          : Pace.MODERATE;
    paceReason = `Based on your choice of ${sprint.dailyMinutes} minutes per day.`;
  } else if (body.pace === Pace.AI_RECOMMENDED) {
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

  const opportunity=sprint.idea?.research as import('@/lib/market-scan').Opportunity|null;
  const input: PlanInput = {
    ...(opportunity ? {deliveryBrief: [opportunity.mode+' delivery.',opportunity.equipment,opportunity.trial,'Estimated minutes per pilot: '+opportunity.minutes+'. Split work across days if needed. Price is a hypothesis.'].join(' ')}:{}),
    ideaText,
    commitment: sprint.commitment,
    idea: sprint.idea,
    skills,
    dailyHours,
    budget: body.budget ?? user.budget,
    pace,
    experienceLevel: (body.experienceLevel ?? null) as ExperienceLevel | null,
    // Answered in onboarding, before any of this existed. The planner fits the
    // work to them rather than choosing its own numbers.
    targetDays: sprint.targetDays,
    dailyMinutes: sprint.dailyMinutes,
    firstMove: score?.firstMove ?? null,
  };

  const outline = await planOutline(input);
  if (!outline) {
    await track('plan_failed', {
      userId: user.id,
      sprintId: sprint.id,
      props: { stage: 'outline' },
    });
    return fail(
      502,
      'planner_failed',
      'The planner could not draft a plan for this. Try again in a minute.',
    );
  }

  const draft: PlanDraft = { version: 1, input, outline };
  const { totalTasks, created } = await beginPlan(sprint, draft, pace);
  if (!created) {
    const done = await prisma.executionTask.count({ where: { sprintId: sprint.id } });
    return ok(
      { state: done >= totalTasks ? 'ready' : 'expanding', done, total: totalTasks },
      { status: 202 },
    );
  }

  await track('plan_requested', {
    userId: user.id,
    sprintId: sprint.id,
    props: { pace, paceReason, requestedPace: body.pace, totalTasks, totalDays: outline.totalDays },
  });

  return ok(
    {
      state: 'expanding' satisfies RunState,
      pace,
      paceReason,
      done: 0,
      total: totalTasks,
      rationale: outline.rationale,
    },
    { status: 202 },
  );
});
