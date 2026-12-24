import type { ExecutionPlan, Sprint } from '@prisma/client';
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
 * Stubs are never written. This is a deliberate reversal.
 *
 * `expandRange` returns a placeholder for any day the model failed on -
 * "Evidence that this is done: <title>" - so that one bad batch degrades those
 * days instead of the whole plan. Persisting those placeholders turned out to
 * be the wrong call twice over.
 *
 * Twice, because the ceiling that was supposed to make it rare could not be
 * expressed. Measured from the plan's creation, any plan being repaired hours
 * later was already past it. Measured from the last task written, a plan whose
 * surviving days were written hours ago was also already past it. Both wrote
 * filler on the first rate limit rather than waiting a minute and retrying.
 *
 * And the escape hatch it bought is not needed. The failure in practice is a
 * daily token allowance, which refills; the hourly sweep retries until it
 * succeeds. An unwritten day is a plan that says "31 of 38" and finishes
 * later. A stubbed day is a plan that says it is finished and is quietly a
 * quarter filler - which is precisely the thing this product exists not to be.
 */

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

  let missing = await missingDays(sprint.id, total);

  while (missing.length > 0 && Date.now() - startedAt < BUDGET_MS) {
    // Expand from the first gap. Contiguity is the common case - gaps only
    // appear after a failure - and expanding a contiguous window keeps the
    // model's view of "what comes before this" accurate.
    const from = missing[0]! - 1;
    const count = Math.min(EXPAND_BATCH_SIZE, total - from);

    try {
      const batch = await expandRange(draft.input, draft.outline, from, count, sprint.startDate);
      const stubbed = new Set(batch.degraded);

      // Only what the model actually wrote. Days it failed on are left with no
      // row at all, so `missingDays` returns them and the next call retries.
      const gaps = new Set(missing);
      const writable = batch.tasks.filter(
        (task) => gaps.has(task.dayNumber) && !stubbed.has(task.dayNumber),
      );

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

  if (ready === 'started') {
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
