import { checkBearer } from './crypto';
import { env } from './env';
import { isAdmin } from './admin';
import { prisma } from './prisma';
import type { Prisma } from '@prisma/client';

export async function authorized(req: Request) {
  return (await isAdmin()) || checkBearer(req.headers.get('authorization'), env.adminToken);
}
export const privateResponse = { headers: { 'Cache-Control': 'private, no-store' } };

export async function audit(
  tx: Prisma.TransactionClient,
  action: string,
  userId?: string,
  sprintId?: string,
) {
  await tx.analyticsEvent.create({ data: { name: 'admin_' + action, userId, sprintId } });
}

// A restriction, restoration or forced sign-out invalidates old cookies
// and outstanding sign-in links. Cooldowns are independent of access.
export async function changeAccess(
  id: string,
  version: number,
  action: 'restrict' | 'restore' | 'revoke',
) {
  return prisma.$transaction(async (tx) => {
    const updated = await tx.user.updateMany({
      where: {
        id,
        sessionEpoch: version,
        NOT: { email: { endsWith: '@deleted.invalid' } },
        ...(action === 'restore'
          ? { bannedAt: { not: null } }
          : action === 'restrict'
            ? { bannedAt: null }
            : {}),
      },
      data: {
        sessionEpoch: { increment: 1 },
        bannedAt: action === 'revoke' ? undefined : action === 'restore' ? null : new Date(),
      },
    });
    if (!updated.count) return false;
    await tx.magicLinkToken.deleteMany({ where: { userId: id, usedAt: null } });
    await audit(tx, action, id);
    return true;
  });
}
