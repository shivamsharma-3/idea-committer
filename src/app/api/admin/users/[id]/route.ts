import { fail, handler, ok, routeParams } from '@/lib/api';
import { isAdmin } from '@/lib/admin';
import { checkBearer } from '@/lib/crypto';
import { env } from '@/lib/env';
import { prisma } from '@/lib/prisma';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const DELETE = handler(async (req, ctx) => {
  const authorised =
    (await isAdmin()) || checkBearer(req.headers.get('authorization'), env.adminToken);
  if (!authorised) return fail(401, 'unauthorized', 'Admin only.');

  const { id } = await routeParams<{ id: string }>(ctx);
  if (!id) return fail(400, 'bad_request', 'User id required.');

  try {
    await prisma.user.delete({ where: { id } });
  } catch (err: unknown) {
    const code = (err as { code?: string }).code;
    if (code === 'P2025') return fail(404, 'not_found', 'User not found.');
    throw err;
  }

  return ok({ deleted: true });
});
