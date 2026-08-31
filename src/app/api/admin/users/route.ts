import { SprintStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { fail, handler, ok } from '@/lib/api';
import { isAdmin } from '@/lib/admin';
import { checkBearer } from '@/lib/crypto';
import { env } from '@/lib/env';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Users with their sprint history. Deliberately returns counts and statuses,
 * never check-in text: running the beta does not require reading what people
 * wrote, and the only paths that surface that are moderation and safety.
 */
export const GET = handler(async (req) => {
  const authorised =
    (await isAdmin()) || checkBearer(req.headers.get('authorization'), env.adminToken);
  if (!authorised) return fail(401, 'unauthorized', 'Admin only.');

  const url = new URL(req.url);
  const take = Math.min(200, Number(url.searchParams.get('limit') ?? 50) || 50);
  const cursor = url.searchParams.get('cursor');

  const users = await prisma.user.findMany({
    take,
    ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      email: true,
      createdAt: true,
      lastActiveAt: true,
      bannedAt: true,
      timezone: true,
      sprints: {
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          status: true,
          tier: true,
          intensityLevel: true,
          startDate: true,
          completedAt: true,
          consecutiveMisses: true,
          _count: { select: { tasks: true } },
        },
      },
    },
  });

  const rows = users.map((user: (typeof users)[number]) => {
    const launched = user.sprints.filter((s) => s.status !== SprintStatus.SETUP);
    return {
      ...user,
      sprintCount: launched.length,
      finished: launched.filter((s) => s.completedAt !== null).length,
    };
  });

  return ok({
    users: rows,
    nextCursor: users.length === take ? users[users.length - 1]?.id : null,
  });
});
