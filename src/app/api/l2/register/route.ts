import { prisma } from '@/lib/prisma';
import { enforceRateLimit, handler, ok, parseBody } from '@/lib/api';
import { registerSchema } from '@/lib/validation';
import { createMagicLink } from '@/lib/auth';
import { sendEmail } from '@/lib/email/client';
import { magicLinkEmail } from '@/lib/email/templates';
import { track } from '@/lib/analytics';

export const runtime = 'nodejs';

/**
 * Email-only registration.
 *
 * The response is identical whether or not the address already has an account.
 * Anything else turns this endpoint into an account-existence oracle, and the
 * only thing a caller learns is that an email was sent somewhere.
 */
export const POST = handler(async (req) => {
  const limited = await enforceRateLimit(req, 'l2_register', 5, 900);
  if (limited) return limited;

  const parsed = await parseBody(req, registerSchema);
  if (!parsed.ok) return parsed.response;

  const { email, sessionId, scoreId } = parsed.data;

  const { url, user, isNew } = await createMagicLink(email, '/setup');

  // Attribute the account back to the anonymous L1 session that produced it.
  if (isNew && sessionId) {
    await prisma.user.update({ where: { id: user.id }, data: { l1SessionId: sessionId } });
  }
  if (scoreId) {
    await prisma.l1Score
      .update({ where: { id: scoreId }, data: { convertedToSprint: true } })
      .catch(() => undefined);
  }

  await sendEmail({
    to: email,
    content: magicLinkEmail(url, isNew),
    kind: 'magic_link',
    // One link per address per minute, so a double-click does not send two.
    idempotencyKey: `magic:${user.id}:${Math.floor(Date.now() / 60_000)}`,
    userId: user.id,
    transactional: true,
  });

  await track('l2_register_requested', {
    sessionId: sessionId ?? null,
    userId: user.id,
    props: { isNew, fromScore: Boolean(scoreId) },
  });

  return ok({ sent: true });
});
