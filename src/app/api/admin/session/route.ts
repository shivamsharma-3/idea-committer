import { z } from 'zod';
import { enforceRateLimit, fail, handler, ok, parseBody } from '@/lib/api';
import { signInAdmin, signOutAdmin } from '@/lib/admin';

export const runtime = 'nodejs';

const schema = z.object({ token: z.string().min(1).max(500) });

/**
 * Exchanges the shared admin secret for a 12-hour cookie. Rate limited hard,
 * because a shared secret with no lockout is a shared secret with a brute
 * force problem.
 */
export const POST = handler(async (req) => {
  const limited = await enforceRateLimit(req, 'admin_login', 30, 600);
  if (limited) return limited;

  const parsed = await parseBody(req, schema);
  if (!parsed.ok) return parsed.response;

  const success = await signInAdmin(parsed.data.token);
  if (!success) return fail(401, 'unauthorized', 'That token was not recognised.');

  return ok({ signedIn: true });
});

export const DELETE = handler(async () => {
  await signOutAdmin();
  return ok({ signedIn: false });
});
