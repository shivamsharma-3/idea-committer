import { openEntry } from '@/lib/wall';
import { z } from 'zod';
import { ModerationState } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { enforceRateLimit, fail, handler, ok, parseBody } from '@/lib/api';
import { getCurrentUser } from '@/lib/auth';
import { hashIp, sha256 } from '@/lib/crypto';
import { sendEmail } from '@/lib/email/client';
import { wallOfferEmail } from '@/lib/email/templates';
import { moderateText } from '@/lib/moderation';
import { track } from '@/lib/analytics';

export const runtime = 'nodejs';

const schema = z.object({
  entryId: z.string().uuid(),
  message: z.string().trim().min(20).max(700),
});

/**
 * Offering to help somebody on the wall.
 *
 * A relay, not an introduction, and the distinction is the whole feature. The
 * message is emailed to the entry's owner; the sender never learns who they
 * are, the owner never learns the sender's address, and nothing is published
 * back onto the wall. If the owner wants to reply they do it outside this
 * product, on purpose.
 *
 * Opening a direct channel between a stranger and somebody who has just
 * publicly failed is the obvious version of this feature and it is the wrong
 * one. The people most motivated to message a public failure are not, on
 * average, the people that failure needs to hear from.
 */
export const POST = handler(async (req) => {
  // Tight, and per IP rather than per account, because this is reachable
  // without signing in. One person should not be able to work down the wall.
  const limited = await enforceRateLimit(req, 'wall_offer', 5, 86_400);
  if (limited) return limited;

  const parsed = await parseBody(req, schema);
  if (!parsed.ok) return parsed.response;
  const { entryId, message } = parsed.data;

  const entry = await prisma.wallOfQuitters.findFirst({
    where: {
      id: entryId,
      ...openEntry,
    },
    include: { user: { select: { id: true, email: true, marketingOptOut: true } } },
  });

  // The same answer for "no such entry" and "that person did not ask for
  // help": otherwise this endpoint reports which of the two it is, and the
  // wall becomes a way to enumerate who is open to being contacted.
  if (!entry) {
    return fail(404, 'not_found', 'That entry is not open for offers.');
  }

  const moderation = await moderateText(message, { surface: 'public' });
  if (moderation.flagged) {
    return fail(
      422,
      'moderation',
      'That message cannot be passed on. Say what you can actually help with, and leave the person out of it.',
    );
  }

  const sender = await getCurrentUser();
  if (sender?.id === entry.user.id)
    return fail(409, 'own_entry', 'You can manage offers from your dashboard.');
  if (
    !(await prisma.wallOfQuitters.findFirst({
      where: { id: entryId, ...openEntry },
      select: { id: true },
    }))
  )
    return fail(404, 'not_found', 'That entry is not open for offers.');
  const senderHash = sender
    ? sha256(`user:${sender.id}`)
    : hashIp(req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown');

  const offer = await prisma.wallOffer.create({
    data: {
      entryId: entry.id,
      fromUserId: sender?.id ?? null,
      message,
      senderHash,
      moderation: ModerationState.APPROVED,
    },
  });

  /*
   * Sent even to somebody who opted out of marketing. This is not marketing -
   * it is a reply to something they explicitly asked for by ticking a box on
   * their way out, and suppressing it would mean quietly collecting offers
   * nobody ever sees.
   */
  const result = await sendEmail({
    to: entry.user.email,
    content: wallOfferEmail({ idea: entry.idea, message }),
    kind: 'wall_offer',
    idempotencyKey: `offer:${offer.id}`,
    userId: entry.user.id,
    transactional: true,
  });

  if (result.status === 'sent' || result.status === 'duplicate') {
    await prisma.wallOffer.update({
      where: { id: offer.id },
      data: { relayedAt: new Date() },
    });
  }

  await track('wall_offer_sent', {
    userId: sender?.id ?? null,
    props: { entryId: entry.id, signedIn: Boolean(sender), status: result.status },
  });

  return ok({
    submitted: true,
    message: 'Offer submitted. Your message stays off the Wall.',
  });
});
