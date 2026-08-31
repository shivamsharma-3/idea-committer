import { prisma } from './prisma';

/**
 * Cohort assignment (TICKET-044).
 *
 * Sprinters are grouped by the week their sprint starts, capped at 10. The cap
 * is the point: a cohort is a room, not a feed. PART 2 forbids metrics or
 * rankings inside it, so this module only ever deals in membership.
 */

export const MAX_COHORT_MEMBERS = 10;

/** Monday 00:00 UTC of the week containing `date`. */
export function weekStartFor(date: Date): Date {
  const day = date.getUTCDay();
  const daysSinceMonday = (day + 6) % 7;
  const monday = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - daysSinceMonday),
  );
  return monday;
}

/**
 * Finds or creates a cohort with room in it for this week. Multiple cohorts can
 * exist for the same week once the first fills up.
 */
export async function assignToCohort(userId: string, startDate: Date): Promise<string> {
  const weekStartDate = weekStartFor(startDate);

  const existingMembership = await prisma.cohortMember.findFirst({
    where: { userId, cohort: { weekStartDate } },
  });
  if (existingMembership) return existingMembership.cohortId;

  const candidates = await prisma.cohort.findMany({
    where: { weekStartDate },
    include: { _count: { select: { members: true } } },
    orderBy: { createdAt: 'asc' },
  });

  const withRoom = candidates.find((c) => c._count.members < c.maxMembers);
  const cohort =
    withRoom ??
    (await prisma.cohort.create({
      data: { weekStartDate, maxMembers: MAX_COHORT_MEMBERS },
    }));

  try {
    await prisma.cohortMember.create({ data: { cohortId: cohort.id, userId } });
  } catch {
    // Unique constraint: someone else added them in a concurrent request.
  }

  return cohort.id;
}

/** First name only, per PART 1. Falls back to a neutral label, never an email. */
export function cohortDisplayName(displayName: string | null, index: number): string {
  const first = displayName?.trim().split(/\s+/)[0];
  if (first && first.length > 0) return first;
  return `Sprinter ${index + 1}`;
}

export const ALLOWED_REACTIONS = ['👍', '🔥', '❤️'] as const;
export type AllowedReaction = (typeof ALLOWED_REACTIONS)[number];

export function isAllowedReaction(value: string): value is AllowedReaction {
  return (ALLOWED_REACTIONS as readonly string[]).includes(value);
}
