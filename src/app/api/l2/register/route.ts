import { canClaimScore } from '@/lib/score-claim';
import { prisma } from '@/lib/prisma';
import { enforceRateLimit, fail, handler, ok, parseBody } from '@/lib/api';
import { registerSchema } from '@/lib/validation';
import { createMagicLink } from '@/lib/auth';
import { AUTH_INTENT, reminderDestination } from '@/lib/auth-intent';
import { sendEmail } from '@/lib/email/client';
import { magicLinkEmail } from '@/lib/email/templates';
import { track } from '@/lib/analytics';
import { allowsMail } from '@/lib/staging-policy.mjs';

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
  if (!allowsMail(process.env, email))
    return fail(403, 'private_stage', 'This preview accepts invited test accounts only.');
  const intent = parsed.data.intent ?? 'sprint';

  // Return links can only name known sprint pages or notification settings.
  let destination =
    intent === 'returning'
      ? reminderDestination(parsed.data.returnPath)
      : AUTH_INTENT[intent].destination;
  if (intent === 'sprint' && scoreId) {
    const selected =
      sessionId &&
      (await canClaimScore(scoreId)) &&
      (await prisma.l1Score.findFirst({
        where: { id: scoreId, sessionId, userId: null },
        select: { id: true },
      }));
    if (!selected)
      return fail(400, 'invalid_score', 'Please score your idea again in this browser.');
    // Carry the exact selection through email, even on a different device.
    // Setup marks it converted only after the link is used.
    destination = `/setup?score=${selected.id}`;
  }
  const { url, user, isNew } = await createMagicLink(email, destination);

  const delivery = await sendEmail({
    to: email,
    content: magicLinkEmail(url, isNew, intent),
    kind: 'magic_link',
    // One link per address per minute, so a double-click does not send two.
    idempotencyKey: `magic:${user.id}:${destination}:${Math.floor(Date.now() / 60_000)}`,
    userId: user.id,
    transactional: true,
  });
  if (delivery.status === 'failed') {
    return fail(
      503,
      'mail_unavailable',
      'We could not deliver your link. Please try again shortly.',
    );
  }

  await track('l2_register_requested', {
    sessionId: sessionId ?? null,
    userId: user.id,
    props: { isNew, fromScore: Boolean(scoreId), intent },
  });

  return ok({ sent: true });
});
