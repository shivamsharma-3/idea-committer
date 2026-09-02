import { createHash } from 'crypto';
import { prisma } from '@/lib/prisma';
import { clearSession, requireUser } from '@/lib/auth';
import { handler, ok } from '@/lib/api';

export const runtime = 'nodejs';

/**
 * GDPR / CCPA erasure (TICKET-105).
 *
 * Anonymise rather than hard-delete. The sprint shapes - how long people last,
 * where they stall, which check-in types get answered - are the dataset in
 * PART 6, and they carry no personal data once the text and the identity are
 * gone. What actually disappears here:
 *
 *   - the email address, replaced by an irreversible digest so a re-signup is
 *     not silently merged into this record
 *   - every word the person wrote: check-ins, coach replies, reflections
 *   - display name, timezone, public page, magic links, analytics rows
 *
 * What survives: day numbers, question types, whether each day was answered,
 * and the completion state.
 */
export const POST = handler(async () => {
  const user = await requireUser();
  const now = new Date();

  await prisma.$transaction(async (tx) => {
    const sprints = await tx.sprint.findMany({
      where: { userId: user.id },
      select: { id: true },
    });
    const sprintIds = sprints.map((s) => s.id);

    if (sprintIds.length) {
      // Everything the person wrote goes. The task scaffolding stays so the
      // aggregate quit dataset survives, detached from them.
      await tx.proofSubmission.deleteMany({ where: { userId: user.id } });
      await tx.stuckDay.deleteMany({ where: { userId: user.id } });
      await tx.skipRequest.deleteMany({ where: { userId: user.id } });
      await tx.executionTask.updateMany({
        where: { sprintId: { in: sprintIds } },
        data: {
          proofContent: null,
          proofStorageUrl: null,
          proofReviewNote: null,
          userApproach: null,
          userApproachReason: null,
          helpNotes: [],
        },
      });
      await tx.sprint.updateMany({
        where: { id: { in: sprintIds } },
        data: {
          commitment: '[removed]',
          ideaText: null,
          quitReason: null,
          publicSlug: null,
          appealStatement: null,
        },
      });
      /**
       * The wall entry is anonymised rather than deleted: it is the evidence
       * behind an active ban, and deleting it would let an active ban be
       * erased by deleting the account. Name and reason go; the row stays.
       */
      await tx.wallOfQuitters.updateMany({
        where: { userId: user.id },
        data: {
          displayName: 'Removed',
          quitReason: '[removed on request]',
          idea: '[removed]',
          anonymized: true,
        },
      });
    }

    await tx.magicLinkToken.deleteMany({ where: { userId: user.id } });
    await tx.cohortReaction.deleteMany({ where: { fromUserId: user.id } });
    await tx.cohortReaction.deleteMany({ where: { toUserId: user.id } });
    await tx.cohortMember.deleteMany({ where: { userId: user.id } });
    await tx.analyticsEvent.deleteMany({ where: { userId: user.id } });
    await tx.moderationFlag.deleteMany({
      where: { subjectType: { in: ['proof', 'stuck', 'wall'] }, subjectId: { in: sprintIds } },
    });

    await tx.user.update({
      where: { id: user.id },
      data: {
        email: `deleted+${createHash('sha256').update(user.id).digest('hex').slice(0, 24)}@deleted.invalid`,
        displayName: null,
        l1SessionId: null,
        passwordHash: null,
        timezone: 'UTC',
        marketingOptOut: true,
        bannedAt: now,
        // Invalidates every session cookie ever issued to this account.
        sessionEpoch: { increment: 1 },
      },
    });
  });

  await clearSession();
  return ok({ deleted: true });
});
