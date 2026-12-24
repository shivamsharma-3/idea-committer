import type { Prisma } from '@prisma/client';
import { moderateText } from './moderation';

// Share the same visibility boundary across cards, aggregate counts and actions.
export const publicEntry = {
  isVisible: true,
  anonymized: false,
  undoneAt: null,
  moderation: 'APPROVED',
  sprint: { intensityLevel: 'PUBLIC', status: { in: ['QUIT', 'FAILED', 'INCOMPLETE'] } },
} satisfies Prisma.WallOfQuittersWhereInput;

export const openEntry = {
  ...publicEntry,
  helpWanted: true,
  cameBackAt: null,
} satisfies Prisma.WallOfQuittersWhereInput;

export async function wallReview(displayName: string, idea: string, reason: string) {
  const review = await moderateText([displayName, idea, reason].join('\n'), { surface: 'public' });
  return review.flagged ? ('PENDING' as const) : ('APPROVED' as const);
}

// Keep review decisions attached to this version of the public text only.
export async function saveWallEntry(
  tx: Prisma.TransactionClient,
  data: {
    sprintId: string;
    userId: string;
    displayName: string;
    idea: string;
    quitReason: string;
    moderation: 'PENDING' | 'APPROVED';
    quitDay: number;
    totalDays: number;
    quitCount: number;
    blockerTag: string | null;
    helpWanted: boolean;
    isVisible: boolean;
  },
) {
  const previous = await tx.wallOfQuitters.findUnique({ where: { sprintId: data.sprintId } });
  if (previous && (!previous.undoneAt || previous.anonymized || previous.moderation === 'REMOVED'))
    return;
  const entry = previous
    ? await tx.wallOfQuitters.update({
        where: { id: previous.id },
        data: { ...data, undoneAt: null, cameBackAt: null, createdAt: new Date() },
      })
    : await tx.wallOfQuitters.create({ data });
  if (data.moderation === 'PENDING') {
    await tx.moderationFlag.create({
      data: {
        subjectType: 'wall',
        subjectId: entry.id,
        categories: ['public review'],
        excerpt: [data.displayName, data.idea, data.quitReason].join('\n'),
      },
    });
  }
  return entry;
}
