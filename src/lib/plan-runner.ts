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

  let missing = await missingDays(sprint.id, total);

  while (missing.length > 0 && Date.now() - startedAt < BUDGET_MS) {
    // Expand from the first gap. Contiguity is the common case - gaps only
    // appear after a failure - and expanding a contiguous window keeps the
    // model's view of "what comes before this" accurate.
    const from = missing[0]! - 1;
    const count = Math.min(EXPAND_BATCH_SIZE, total - from);

    try {
      const batch = await expandRange(draft.input, draft.outline, from, count);
      await appendTasks(sprint, plan.id, batch.tasks, total);
      degraded.push(...batch.degraded);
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
