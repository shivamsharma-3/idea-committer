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
