import { Prisma, SprintStatus, TaskStatus } from '@prisma/client';
import { prisma } from './prisma';
import { track } from './analytics';
import { sweepSprint } from './sprint';

type Request = { tokenHash: string } | { userId: string; sprintId: string; undoId: string };
export async function restoreSprint(request: Request) {
  const record = await prisma.quitUndo.findFirst({
    where:
      'tokenHash' in request
        ? request
        : { sprintId: request.sprintId, userId: request.userId, id: request.undoId },
    include: { sprint: true },
  });
  if (!record || record.used || record.sprint.status !== 'QUIT' || record.expiresAt <= new Date())
    return false;
  const now = new Date();

  const claimed = await prisma.$transaction(
    async (tx) => {
      if (
        await tx.sprint.findFirst({
          where: {
            userId: record.userId,
            id: { not: record.sprintId },
            OR: [
              { status: { in: ['ACTIVE', 'PAUSED'] } },
              { createdAt: { gt: record.sprint.createdAt }, status: { not: 'SETUP' } },
            ],
          },
          select: { id: true },
        })
      )
        return false;
      const claim = await tx.quitUndo.updateMany({
        where: {
          id: record.id,
          tokenHash: record.tokenHash,
          sprint: { status: 'QUIT', userId: record.userId, user: { bannedAt: null } },
          used: false,
          expiresAt: { gt: now },
        },
        data: { used: true },
      });
      if (!claim.count) return false;

      await tx.sprint.update({
        where: { id: record.sprintId },
        data: {
          status: SprintStatus.ACTIVE,
          quitReason: null,
          quitDay: null,
          quitAt: null,
        },
      });

      // Only touch tasks marked by this quit. dueAt opens a day, it does not
      // close it. Restore day one immediately and let the sweep apply deadlines.
      if (record.sprint.quitAt) {
        const missed = {
          sprintId: record.sprintId,
          status: TaskStatus.MISSED,
          missedAt: record.sprint.quitAt,
        };
        await tx.executionTask.updateMany({
          where: { ...missed, OR: [{ dayNumber: 1 }, { dueAt: { lte: now } }] },
          data: { status: TaskStatus.UNLOCKED, missedAt: null },
        });
        await tx.executionTask.updateMany({
          where: missed,
          data: { status: TaskStatus.LOCKED, missedAt: null },
        });
      }

      const ban = await tx.userBan.findFirst({
        where: { userId: record.userId, sprintId: record.sprintId, liftedAt: null, reason: 'QUIT' },
      });
      if (ban)
        await tx.user.updateMany({
          where: { id: record.userId, banStatus: 'BANNED', banLiftDate: ban.banEndsAt },
          data: { banStatus: 'NONE', banLiftDate: null },
        });

      await tx.userBan.updateMany({
        where: { userId: record.userId, sprintId: record.sprintId, liftedAt: null },
        data: { liftedAt: now },
      });

      const entry = await tx.wallOfQuitters.findUnique({
        where: { sprintId: record.sprintId },
        select: { id: true },
      });
      if (entry)
        await tx.moderationFlag.deleteMany({
          where: { subjectId: entry.id, subjectType: 'wall', state: 'PENDING' },
        });
      await tx.wallOfQuitters.updateMany({
        where: { sprintId: record.sprintId },
        data: { isVisible: false, helpWanted: false, undoneAt: now },
      });
      return true;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
  if (!claimed) return false;

  // Re-derive day, phase and unlocks immediately, so the dashboard they land
  // on is correct rather than correct-in-an-hour.
  const restored = await prisma.sprint.findUnique({ where: { id: record.sprintId } });
  if (restored) await sweepSprint(restored, now);

  await track('sprint_quit_undone', {
    userId: record.userId,
    sprintId: record.sprintId,
    props: { withinHours: Math.round((now.getTime() - record.createdAt.getTime()) / 3_600_000) },
  });

  return true;
}
