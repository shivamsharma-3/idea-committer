import { z } from 'zod';
import { fail, handler, ok, parseBody, routeParams } from '@/lib/api';
import { audit, authorized } from '@/lib/admin-access';
import { visibleAccount } from '@/lib/admin-people';
import { prisma } from '@/lib/prisma';

export const DELETE = handler(async (req, ctx) => {
  if (!(await authorized(req))) return fail(401, 'unauthorized', 'Admin only.');
  const { id } = await routeParams<{ id: string }>(ctx);
  const parsed = await parseBody(
    req,
    z
      .object({
        confirm: z.literal('DELETE'),
        sprintId: z.string().uuid(),
        updatedAt: z.string().datetime(),
      })
      .strict(),
  );
  if (!parsed.ok) return parsed.response;
  const { sprintId, updatedAt } = parsed.data;
  // Never choose a target by recency. A newer sprint may have been started
  // since the admin opened this account.
  const deleted = await prisma.$transaction(async (tx) => {
    const result = await tx.sprint.deleteMany({
      where: {
        id: sprintId,
        userId: id,
        user: visibleAccount,
        status: { not: 'SETUP' },
        updatedAt: new Date(updatedAt),
      },
    });
    if (!result.count) return false;
    await audit(tx, 'delete_sprint', id, sprintId);
    return true;
  });
  return deleted
    ? ok({ deleted, sprintId })
    : fail(409, 'changed', 'This sprint has changed. Refresh the list.');
});
