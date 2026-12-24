import { createHash } from 'crypto';
import { prisma } from '@/lib/prisma';
import { clearSession, requireUser } from '@/lib/auth';
import { fail, handler, ok, parseBody } from '@/lib/api';
import { z } from 'zod';
import { forgetScore } from '@/lib/score-claim';

export const runtime = 'nodejs';

/** Remove identifying content while retaining de-identified outcome counts. */
export const POST = handler(async (req) => {
  const user = await requireUser();
  const confirmation = await parseBody(
    req,
    z.object({ userId: z.literal(user.id), confirm: z.literal('DELETE') }).strict(),
  );
  if (!confirmation.ok)
    return fail(400, 'confirmation_required', 'Check the account and type DELETE to confirm.');
  const now = new Date();

  await prisma.$transaction(async (tx) => {
    const sprints = await tx.sprint.findMany({
      where: { userId: user.id },
      select: { id: true },
    });
    const sprintIds = sprints.map((s) => s.id);

    const entries = await tx.wallOfQuitters.findMany({
      where: { userId: user.id },
      select: { id: true },
    });
    await tx.moderationFlag.deleteMany({
      where: { subjectType: 'wall', subjectId: { in: entries.map((e) => e.id) } },
    });
    await tx.wallOffer.deleteMany({
      where: { OR: [{ fromUserId: user.id }, { entry: { userId: user.id } }] },
    });
    await tx.quitUndo.deleteMany({ where: { userId: user.id } });
    await tx.accountabilityPartner.deleteMany({ where: { sprintId: { in: sprintIds } } });
    if (sprintIds.length) {
      // Everything the person wrote goes. The task scaffolding stays so the
      // aggregate quit dataset survives, detached from them.
      const proofIds = await tx.proofSubmission.findMany({
        where: { userId: user.id },
        select: { id: true },
      });
      const stuckIds = await tx.stuckDay.findMany({
        where: { userId: user.id },
        select: { id: true },
      });
      await tx.moderationFlag.deleteMany({
        where: {
          OR: [
            { subjectType: 'proof', subjectId: { in: proofIds.map((p) => p.id) } },
            { subjectType: 'stuck', subjectId: { in: stuckIds.map((p) => p.id) } },
          ],
        },
      });
      await tx.proofSubmission.deleteMany({ where: { userId: user.id } });
      await tx.stuckDay.deleteMany({ where: { userId: user.id } });
      await tx.skipRequest.deleteMany({ where: { userId: user.id } });
      // The expansion draft also embeds the original idea, commitment and profile.
      await tx.executionPlan.updateMany({
        where: { sprintId: { in: sprintIds } },
        data: { plan: {}, rationale: null },
      });
      await tx.executionTask.updateMany({
        where: { sprintId: { in: sprintIds } },
        data: {
          taskTitle: '[removed]',
          taskDescription: '[removed]',
          deliverable: '[removed]',
          questions: [],
          resources: [],
          checks: [],
          whyThisTask: null,
          toolFree: null,
          toolPaid: null,
          toolFreeUrl: null,
          toolPaidUrl: null,
          aiRecommendationReason: null,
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
          stallNote: null,
          timezone: 'UTC',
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
          isVisible: false,
          helpWanted: false,
          blockerTag: null,
        },
      });
    }

    // The account survives in anonymised form, so its campaigns would
    // otherwise retain the user's product details and prospect contacts.
    await tx.campaign.deleteMany({ where: { userId: user.id } });
    await tx.toolSuggestion.deleteMany({ where: { suggestedByUserId: user.id } });
    await tx.smokeTestResponse.deleteMany({ where: { userId: user.id } });
    await tx.userIdeaPreference.deleteMany({ where: { userId: user.id } });
    await tx.l1Score.deleteMany({ where: { userId: user.id } });
    await tx.emailEvent.deleteMany({
      where: { OR: [{ userId: user.id }, { sprintId: { in: sprintIds } }] },
    });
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
        skills: [],
        budget: null,
        interests: null,
        dailyHours: null,
        problemFocus: null,
        preferredPace: null,
        antiCharityId: null,
        stripeCustomerId: null,
        timezone: 'UTC',
        marketingOptOut: true,
        dailyOptOut: true,
        recoveryOptOut: true,
        reminderMinute: null,
        remindersMutedUntil: null,
        notificationsReadAt: null,
        bannedAt: now,
        // Invalidates every session cookie ever issued to this account.
        sessionEpoch: { increment: 1 },
      },
    });
  });

  await forgetScore();
  await clearSession();
  return ok({ deleted: true });
});
