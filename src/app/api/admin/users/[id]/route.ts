import { z } from 'zod';
import { fail, handler, ok, parseBody, routeParams } from '@/lib/api';
import { audit, authorized, changeAccess, privateResponse } from '@/lib/admin-access';
import { visibleAccount } from '@/lib/admin-people';
import { prisma } from '@/lib/prisma';

export const GET = handler(async (req, ctx) => {
  if (!(await authorized(req))) return fail(401, 'unauthorized', 'Admin only.');
  const { id } = await routeParams<{ id: string }>(ctx);
  const person = await prisma.user.findFirst({
    where: { id, ...visibleAccount },
    select: { email: true },
  });
  return person ? ok(person, privateResponse) : fail(404, 'not_found', 'Account unavailable.');
});

const version = z.number().int().positive();
const stale = () => fail(409, 'changed', 'Account changed. Refresh the list before trying again.');

export const PATCH = handler(async (req, ctx) => {
  if (!(await authorized(req))) return fail(401, 'unauthorized', 'Admin only.');
  const { id } = await routeParams<{ id: string }>(ctx);
  const parsed = await parseBody(
    req,
    z.object({ action: z.enum(['revoke', 'restrict', 'restore']), version }).strict(),
  );
  if (!parsed.ok) return parsed.response;
  return (await changeAccess(id, parsed.data.version, parsed.data.action))
    ? ok({ changed: true })
    : stale();
});

export const DELETE = handler(async (req, ctx) => {
  if (!(await authorized(req))) return fail(401, 'unauthorized', 'Admin only.');
  const { id } = await routeParams<{ id: string }>(ctx);
  const parsed = await parseBody(
    req,
    z.object({ version, confirm: z.literal('DELETE'), userId: z.string().uuid() }).strict(),
  );
  if (!parsed.ok) return parsed.response;
  if (parsed.data.userId !== id) return stale();
  const deleted = await prisma.$transaction(async (tx) => {
    const result = await tx.user.deleteMany({
      where: { id, ...visibleAccount, sessionEpoch: parsed.data.version },
    });
    if (!result.count) return false;
    await audit(tx, 'delete_user', id);
    return true;
  });
  return deleted ? ok({ deleted }) : stale();
});
