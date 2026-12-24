import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { enforceRateLimit, fail, handler, ok, parseBody } from '@/lib/api';
import { requireUser } from '@/lib/auth';
import { restoreSprint } from '@/lib/restore-sprint';
import { sha256 } from '@/lib/crypto';
import { publicEntry } from '@/lib/wall';

const schema = z.union([
  z.object({ action: z.enum(['accept', 'decline']), token: z.string().min(16).max(128) }),
  z.object({
    action: z.enum(['revoke', 'hide', 'open', 'close', 'restore']),
    sprintId: z.string().uuid(),
    id: z.string().uuid(),
  }),
]);

export const POST = handler(async (req) => {
  const limit = await enforceRateLimit(req, 'accountability', 60, 3600);
  if (limit) return limit;
  const parsed = await parseBody(req, schema);
  if (!parsed.ok) return parsed.response;
  const data = parsed.data;
  const unavailable = () =>
    fail(
      409,
      'unavailable',
      'This option is no longer available. Refresh to see the current status.',
    );
  if ('token' in data) {
    const accepted = data.action === 'accept';
    const result = await prisma.accountabilityPartner.updateMany({
      where: {
        tokenHash: sha256(data.token),
        status: { in: accepted ? ['INVITED'] : ['INVITED', 'ACCEPTED'] },
        sprint: { intensityLevel: 'ACCOUNTABLE' },
      },
      data: { status: accepted ? 'ACCEPTED' : 'DECLINED', respondedAt: new Date() },
    });
    return result.count ? ok({ updated: true }) : unavailable();
  }
  const user = await requireUser();
  const { id, sprintId, action } = data;
  if (action === 'restore') {
    const restored = await restoreSprint({ userId: user.id, sprintId, undoId: id });
    return restored ? ok({ restored: true }) : unavailable();
  }
  if (action === 'revoke') {
    const changed = await prisma.accountabilityPartner.updateMany({
      where: { id, sprintId, sprint: { userId: user.id }, status: { in: ['INVITED', 'ACCEPTED'] } },
      data: { status: 'REVOKED' },
    });
    return changed.count ? ok({ updated: true }) : unavailable();
  }
  const owner = { id, sprintId, userId: user.id };
  if (action === 'hide') {
    const changed = await prisma.$transaction(async (tx) => {
      const removed = await tx.wallOfQuitters.updateMany({
        where: { ...owner, isVisible: true, undoneAt: null },
        data: {
          isVisible: false,
          helpWanted: false,
          anonymized: true,
          displayName: 'Removed',
          idea: '[removed]',
          quitReason: '[removed]',
          blockerTag: null,
        },
      });
      if (removed.count)
        await tx.moderationFlag.deleteMany({ where: { subjectType: 'wall', subjectId: id } });
      return removed.count;
    });
    return changed ? ok({ updated: true }) : unavailable();
  }
  const result = await prisma.wallOfQuitters.updateMany({
    where: { ...publicEntry, ...owner, cameBackAt: null },
    data: { helpWanted: action === 'open' },
  });
  return result.count ? ok({ updated: true }) : unavailable();
});
