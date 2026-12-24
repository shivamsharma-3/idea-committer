import { SprintStatus } from '@prisma/client';
import { prisma } from './prisma';

/**
 * The live stats bar.
 *
 * The quit number sits next to the completion number at the same weight. That
 * is the product's whole argument, and hiding it would turn the completion
 * rate into a marketing claim rather than a fact.
 */

export type LiveStats = {
  started: number;
  completed: number;
  quit: number;
  completionRate: number | null;
  /** False until there is enough volume for the percentages to mean anything. */
  meaningful: boolean;
};

const FLOOR = 25;

export async function loadStats(): Promise<LiveStats> {
  try {
    const [started, completed, quit] = await Promise.all([
      prisma.sprint.count({ where: { status: { not: SprintStatus.SETUP } } }),
      prisma.sprint.count({ where: { status: SprintStatus.COMPLETED } }),
      prisma.sprint.count({
        where: { status: { in: [SprintStatus.QUIT, SprintStatus.FAILED] } },
      }),
    ]);

    return {
      started,
      completed,
      quit,
      completionRate: started > 0 ? completed / started : null,
      meaningful: started >= FLOOR,
    };
  } catch {
    // The homepage renders without stats rather than not rendering.
    return { started: 0, completed: 0, quit: 0, completionRate: null, meaningful: false };
  }
}

// ---------------------------------------------------------------------------
// The north star
// ---------------------------------------------------------------------------

/**
 * Commitment to Completion, and behind it Ideas to Things That Exist.
 *
 * Derived from the six funnel events rather than from the sprint table,
 * deliberately. The sprint table can tell you a sprint reached COMPLETED; only
 * `outcome_achieved` can tell you it left behind something a stranger could
 * open, and that is the number this product should live or die on.
 *
 * Every ratio here has an honest denominator: `committed` counts people who
 * launched, not people who browsed. There is no engagement metric in this
 * file and there should never be one - a commitment device that optimised for
 * time on site would be optimising for the behaviour it exists to end.
 */
export type FunnelStats = {
  committed: number;
  started: number;
  deliverables: number;
  verified: number;
  completed: number;
  shipped: number;
  /** committed -> completed. The one to watch. */
  completionRate: number | null;
  /** completed -> outcome_achieved. Did finishing produce anything real? */
  outcomeRate: number | null;
  /** How much proof a program could settle without asking a model. */
  verifiedShare: number | null;
};

export async function loadFunnel(since?: Date, strict = false): Promise<FunnelStats> {
  const where = since ? { createdAt: { gte: since } } : {};

  try {
    const rows = await prisma.analyticsEvent.groupBy({
      by: ['name'],
      where: {
        ...where,
        sprintId: { not: null },
        name: {
          in: [
            'idea_committed',
            'sprint_started',
            'deliverable_completed',
            'deliverable_verified',
            'sprint_completed',
            'outcome_achieved',
          ],
        },
      },
      _count: { _all: true },
    });

    const at = (name: string) => rows.find((r) => r.name === name)?._count._all ?? 0;

    const committed = at('idea_committed');
    const completed = at('sprint_completed');
    const deliverables = at('deliverable_completed');
    const verified = at('deliverable_verified');
    const shipped = at('outcome_achieved');

    return {
      committed,
      started: at('sprint_started'),
      deliverables,
      verified,
      completed,
      shipped,
      completionRate: committed > 0 ? completed / committed : null,
      outcomeRate: completed > 0 ? shipped / completed : null,
      verifiedShare: deliverables > 0 ? verified / deliverables : null,
    };
  } catch (error) {
    if (strict) throw error;
    return {
      committed: 0,
      started: 0,
      deliverables: 0,
      verified: 0,
      completed: 0,
      shipped: 0,
      completionRate: null,
      outcomeRate: null,
      verifiedShare: null,
    };
  }
}
