import type { ExecutionPlan, Sprint } from '@prisma/client';
import { prisma } from './prisma';
import { EXPAND_BATCH_SIZE, expandRange, pacePlanBatch } from './plan';
import { appendTasks, finishPlan, missingDays, readDraft } from './sprint';
import { track } from './analytics';
import { reportError } from './observability';

/**
 * Drives plan expansion for one sprint, within one invocation's time budget.
 *
 * Shared by the endpoint the page calls and by the hourly sweep that rescues
 * plans whose owner closed the tab. Both need identical behaviour: expand what
 * fits, write it, report honestly, stop before the platform kills you.
 */

/**
 * When to stop starting new batches.
 *
 * The function ceiling is 300s. A batch is a model call with a 90s timeout
 * plus the pacing delay that keeps us inside a free tier's per-minute token
 * budget, so a batch begun after this mark can overrun the ceiling and be
 * killed - losing its work and, worse, returning nothing to the caller. Better
 * to stop early and let the next call continue: the tasks already written are
 * safe either way.
 */
const BUDGET_MS = 200_000;

/**
 * How long expansion must be getting NOWHERE before a stub is accepted.
 *
 * A stub is a real cost: "Evidence that this is done: <title>" is filler, and
 * a plan half made of it is not a plan. A rate limit is temporary, so the
 * right response is to leave those days unwritten and come back - the day has
 * no row, `missingDays` returns it, the next call retries it.
 *
 * "Retry forever" is its own failure, though: a genuinely broken provider
 * would leave someone on the loading screen indefinitely. So there is a
 * ceiling.
 *
 * The clock runs from the last task actually WRITTEN, not from when the plan
 * was created. Measuring from creation was wrong in a way that only showed up
 * in practice: a plan repaired hours after it opened was already past the
 * ceiling, so the very first rate limit it hit wrote seven stubs instead of
 * waiting a minute and retrying. What matters is whether we are making
 * progress now, not how old the plan is.
 */
const STUB_AFTER_MS = 2 * 3_600_000;

export type ExpandResult = {
  state: 'expanding' | 'ready' | 'broken';
  done: number;
  total: number;
  /** Days that came back as stubs. Non-empty means the plan is degraded. */
  degraded: number[];
};

export async function expandPlanChunk(
  sprint: Sprint,
  plan: ExecutionPlan,
  opts: { userId?: string | null } = {},
): Promise<ExpandResult> {
  const draft = readDraft(plan);
  if (!draft) {
    return { state: 'broken', done: 0, total: plan.totalTasks, degraded: [] };
  }

  const total = plan.totalTasks;
  const startedAt = Date.now();
  const degraded: number[] = [];
  let failures = 0;

  const newest = await prisma.executionTask.findFirst({
    where: { sprintId: sprint.id },
    orderBy: { createdAt: 'desc' },
    select: { createdAt: true },
  });
  const lastProgress = newest?.createdAt ?? plan.createdAt;
  const allowStubs = Date.now() - lastProgress.getTime() > STUB_AFTER_MS;

  let missing = await missingDays(sprint.id, total);

  while (missing.length > 0 && Date.now() - startedAt < BUDGET_MS) {
    // Expand from the first gap. Contiguity is the common case - gaps only
    // appear after a failure - and expanding a contiguous window keeps the
    // model's view of "what comes before this" accurate.
    const from = missing[0]! - 1;
    const count = Math.min(EXPAND_BATCH_SIZE, total - from);

    try {
      const batch = await expandRange(draft.input, draft.outline, from, count);
      const stubbed = new Set(batch.degraded);

      // Write only what the model actually produced, unless we have been at
      // this long enough that a degraded plan beats no plan.
      const writable = allowStubs
        ? batch.tasks
        : batch.tasks.filter((task) => !stubbed.has(task.dayNumber));

      await appendTasks(sprint, plan.id, writable, total);
      degraded.push(...batch.degraded);

      if (writable.length === 0) {
        // The whole batch failed. Almost always a rate limit, and burning the
        // rest of this invocation's budget on it will not help - the window
        // needs to age out. Hand back to the caller, which comes back.
        failures += 1;
        if (failures >= 2) break;
      } else {
        failures = 0;
      }
    } catch (error) {
      // Stop cleanly rather than burning the rest of the budget on a provider
      // that is failing. The caller will come back.
      reportError(error, { scope: 'plan.expand', tags: { sprintId: sprint.id } });
      break;
    }

    missing = await missingDays(sprint.id, total);
    if (missing.length > 0 && Date.now() - startedAt < BUDGET_MS) await pacePlanBatch();
  }

  const done = total - missing.length;
  const ready = missing.length === 0 ? await finishPlan(sprint.id, total) : false;

  if (ready) {
    await track('plan_generated', {
      userId: opts.userId ?? null,
      sprintId: sprint.id,
      props: {
        ok: true,
        totalTasks: total,
        totalDays: draft.outline.totalDays,
        degradedDays: degraded.length,
      },
    });
  }

  return { state: ready ? 'ready' : 'expanding', done, total, degraded };
}
