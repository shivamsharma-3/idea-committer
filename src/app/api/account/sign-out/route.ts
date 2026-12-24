import { handler, ok } from '@/lib/api';
import { clearSession, getCurrentUser } from '@/lib/auth';
import { forgetScore } from '@/lib/score-claim';
import { prisma } from '@/lib/prisma';

export const POST = handler(async () => {
  const user = await getCurrentUser();
  if (user) {
    await prisma.$transaction([
      prisma.user.update({ where: { id: user.id }, data: { sessionEpoch: { increment: 1 } } }),
      prisma.magicLinkToken.deleteMany({ where: { userId: user.id, usedAt: null } }),
    ]);
  }
  await clearSession();
  await forgetScore();
  return ok({ signedOut: true });
});
