import { fail, handler, ok } from '@/lib/api';
import { isAdmin, loadPeople } from '@/lib/admin';
import { checkBearer } from '@/lib/crypto';
import { env } from '@/lib/env';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Users with their sprint history. Deliberately returns counts and statuses,
 * never check-in text: running the beta does not require reading what people
 * wrote, and the only paths that surface that are moderation and safety.
 *
 * The query moved to `loadPeople` when the admin page started rendering the
 * same thing. One copy, two readers.
 *
 * That move did change the shape: the full `sprints` array is replaced by
 * `current`, the one sprint actually worth looking at. Worth noting rather
 * than glossing - it is a breaking change to a published response, judged
 * acceptable because this endpoint is admin-only and its readers are a person
 * with curl and the page next door.
 */
export const GET = handler(async (req) => {
  const authorised =
    (await isAdmin()) || checkBearer(req.headers.get('authorization'), env.adminToken);
  if (!authorised) return fail(401, 'unauthorized', 'Admin only.');

  const url = new URL(req.url);
  const take = Number(url.searchParams.get('limit') ?? 50) || 50;
  const cursor = url.searchParams.get('cursor');

  const { people, nextCursor } = await loadPeople({ take, cursor });

  // `users` rather than `people`, because this shape is already published and
  // renaming a field is not worth a broken script somebody wrote.
  return ok({ users: people, nextCursor });
});
