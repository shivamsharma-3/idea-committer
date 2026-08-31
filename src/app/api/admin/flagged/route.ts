import { z } from 'zod';
import { ModerationState } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { fail, handler, ok, parseBody } from '@/lib/api';
import { isAdmin } from '@/lib/admin';
import { checkBearer } from '@/lib/crypto';
import { env } from '@/lib/env';
import { sendEmail } from '@/lib/email/client';
import { contentRemovedEmail } from '@/lib/email/templates';

export const runtime = 'nodejs';

async function authorised(req: Request): Promise<boolean> {
  return (await isAdmin()) || checkBearer(req.headers.get('authorization'), env.adminToken);
}

/** The human-review half of PART 8. Everything pending, oldest first. */
export const GET = handler(async (req) => {
  if (!(await authorised(req))) return fail(401, 'unauthorized', 'Admin only.');

  const [flags, incidents, reports] = await Promise.all([
    prisma.moderationFlag.findMany({
      where: { state: ModerationState.PENDING },
      orderBy: { createdAt: 'asc' },
      take: 100,
    }),
    prisma.safetyIncident.findMany({
      where: { resolvedAt: null },
      orderBy: { createdAt: 'asc' },
      include: { user: { select: { id: true, email: true } } },
      take: 50,
    }),
    prisma.report.findMany({
      where: { resolvedAt: null },
      orderBy: { createdAt: 'asc' },
      take: 50,
    }),
  ]);

  return ok({ flags, incidents, reports });
});

const actionSchema = z.object({
  kind: z.enum(['flag', 'incident', 'report']),
  id: z.string().uuid(),
  action: z.enum(['approve', 'remove', 'ban', 'resolve']),
  note: z.string().trim().max(1000).default(''),
});

/**
 * Decide on one item. Removing content notifies the author with the reason,
 * never with a lecture - PART 8 says tell them what happened, not that they
 * should have known better.
 */
export const POST = handler(async (req) => {
  if (!(await authorised(req))) return fail(401, 'unauthorized', 'Admin only.');

  const parsed = await parseBody(req, actionSchema);
  if (!parsed.ok) return parsed.response;
  const { kind, id, action, note } = parsed.data;

  if (kind === 'incident') {
    await prisma.safetyIncident.update({
      where: { id },
      data: { resolvedAt: new Date() },
    });
    return ok({ resolved: true });
  }

  if (kind === 'report') {
    await prisma.report.update({
      where: { id },
      data: { resolvedAt: new Date() },
    });
    return ok({ resolved: true });
  }

  const flag = await prisma.moderationFlag.findUnique({ where: { id } });
  if (!flag) return fail(404, 'not_found', 'That item is no longer in the queue.');

  const state = action === 'approve' ? ModerationState.APPROVED : ModerationState.REMOVED;

  await prisma.moderationFlag.update({
    where: { id },
    data: { state, reviewedAt: new Date(), reviewerNote: note || null },
  });

  // Propagate the decision to whatever the flag was about.
  if (flag.subjectType === 'proof') {
    await prisma.proofSubmission.updateMany({
      where: { id: flag.subjectId },
      data: { moderation: state },
    });
  } else if (flag.subjectType === 'stuck') {
    await prisma.stuckDay.updateMany({ where: { id: flag.subjectId }, data: { moderation: state } });
  } else if (flag.subjectType === 'wall') {
    await prisma.wallOfQuitters.updateMany({
      where: { id: flag.subjectId },
      data: { moderation: state, isVisible: state !== ModerationState.REMOVED },
    });
  }

  if (action === 'ban') {
    const proof = await prisma.proofSubmission.findUnique({
      where: { id: flag.subjectId },
      select: { userId: true },
    });
    if (proof) {
      await prisma.user.update({
        where: { id: proof.userId },
        data: { bannedAt: new Date(), sessionEpoch: { increment: 1 } },
      });
    }
  }

  if (state === ModerationState.REMOVED && flag.subjectType === 'proof') {
    const proof = await prisma.proofSubmission.findUnique({
      where: { id: flag.subjectId },
      include: { user: { select: { email: true } } },
    });
    if (proof?.user.email) {
      await sendEmail({
        to: proof.user.email,
        content: contentRemovedEmail({ reason: note || 'It fell outside what we can host.' }),
        kind: 'content_removed',
        transactional: true,
        idempotencyKey: `content_removed:${flag.id}`,
      });
    }
  }

  return ok({ state });
});
