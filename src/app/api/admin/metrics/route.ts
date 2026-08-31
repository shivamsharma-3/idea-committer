import { fail, handler, ok } from '@/lib/api';
import { computeMetrics, isAdmin } from '@/lib/admin';
import { checkBearer } from '@/lib/crypto';
import { env } from '@/lib/env';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * The whole of PART 10 as JSON, for the dashboard and for whatever spreadsheet
 * the founders would rather read it in.
 */
export const GET = handler(async (req) => {
  const authorised =
    (await isAdmin()) || checkBearer(req.headers.get('authorization'), env.adminToken);
  if (!authorised) return fail(401, 'unauthorized', 'Admin only.');

  return ok(await computeMetrics());
});
