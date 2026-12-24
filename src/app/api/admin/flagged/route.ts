import { audit, privateResponse } from '@/lib/admin-access';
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

  return ok(
    { flags, incidents, reports: reports.map(({ reporterIpHash, ...rest }) => rest) },
    privateResponse,
  );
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

  const stale = () => fail(409, 'resolved', 'This item has changed. Refresh the queue.');
  const invalid = () => fail(400, 'invalid_action', 'Choose an available action for this item.');
  if (kind === 'incident') {
    if (action !== 'resolve') return invalid();
    const resolved = await prisma.safetyIncident.updateMany({
      where: { id, resolvedAt: null },
      data: { resolvedAt: new Date() },
    });
    return resolved.count ? ok({ resolved: true }) : stale();
  }
  if (kind === 'report') {
    if (action !== 'resolve' && action !== 'remove') return invalid();
    const report = await prisma.report.findUnique({ where: { id } });
    if (!report || report.resolvedAt) return stale();
    if (action === 'remove' && report.subjectType !== 'public_sprint') return invalid();
    const result = await prisma.$transaction(async (tx) => {
      const claim = await tx.report.updateMany({
        where: { id, resolvedAt: null },
        data: { resolvedAt: new Date() },
      });
      if (!claim.count) return false;
      if (action === 'remove')
        await tx.wallOfQuitters.updateMany({
          where: {
            sprintId: report.subjectId,
            undoneAt: null,
            createdAt: { lte: report.createdAt },
          },
          data: { moderation: 'REMOVED', isVisible: false, helpWanted: false },
        });
      await audit(tx, 'report_' + action);
      return true;
    });
    return result ? ok({ resolved: true }) : stale();
  }

  const flag = await prisma.moderationFlag.findUnique({ where: { id } });
  if (!flag || flag.state !== 'PENDING') return stale();
  if (action === 'resolve' || (action === 'ban' && flag.subjectType !== 'proof')) return invalid();
  const state = action === 'approve' ? ModerationState.APPROVED : ModerationState.REMOVED;
  const updated = await prisma.$transaction(async (tx) => {
    const claim = await tx.moderationFlag.updateMany({
      where: { id, state: 'PENDING' },
      data: {
        state,
        reviewedAt: new Date(),
        reviewerNote: note || null,
      },
    });
    if (!claim.count) return false;
    if (flag.subjectType === 'proof') {
      await tx.proofSubmission.updateMany({
        where: { id: flag.subjectId },
        data: { moderation: state },
      });
      if (action === 'ban') {
        const proof = await tx.proofSubmission.findUniqueOrThrow({
          where: { id: flag.subjectId },
          select: { userId: true },
        });
        await tx.user.update({
          where: { id: proof.userId },
          data: { bannedAt: new Date(), sessionEpoch: { increment: 1 } },
        });
        await tx.magicLinkToken.deleteMany({ where: { userId: proof.userId, usedAt: null } });
        await audit(tx, 'restrict', proof.userId);
      }
    } else if (flag.subjectType === 'stuck') {
      await tx.stuckDay.updateMany({ where: { id: flag.subjectId }, data: { moderation: state } });
    } else if (flag.subjectType === 'wall') {
      await tx.wallOfQuitters.updateMany({
        where: {
          id: flag.subjectId,
          isVisible: true,
          undoneAt: null,
          anonymized: false,
          moderation: 'PENDING',
          createdAt: { lte: flag.createdAt },
        },
        data: {
          moderation: state,
          ...(state === 'REMOVED' ? { isVisible: false, helpWanted: false } : {}),
        },
      });
    }
    await audit(tx, 'flag_' + action);
    return true;
  });
  if (!updated) return stale();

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
