import { recordedProgress } from './accountability';
import { PartnerStatus } from '@prisma/client';
import { prisma } from './prisma';
import { randomToken, sha256 } from './crypto';
import { sendEmail } from './email/client';
import { partnerInviteEmail } from './email/templates';
import { env } from './env';
import { allowsMail } from './staging-policy.mjs';
import { track } from './analytics';

/**
 * Accountable mode.
 *
 * One person, named by the sprinter, who can see whether the work is happening
 * and nothing else. The whole design of this file is about that "nothing
 * else": the partner gets a URL and never an account, sees four numbers and
 * never a task, and has no route back to the sprinter through us.
 *
 * That asymmetry is deliberate. Accountability works because somebody knows;
 * it does not require them to be able to comment, advise, or nudge. A partner
 * who can message you is a second inbox to avoid, which is the failure mode of
 * every accountability feature that has ever been shipped.
 */

/**
 * Invites one partner and emails them the link.
 *
 * The raw token exists only inside the email; the row keeps a SHA-256, exactly
 * as magic links do. A leaked database gives an attacker a list of hashes and
 * no way into anybody's progress page.
 */
export async function invitePartner(args: {
  sprintId: string;
  email: string;
  sprinterName: string;

  totalDays: number;
}): Promise<{ ok: boolean }> {
  if (!allowsMail(process.env, args.email)) return { ok: false };
  const token = randomToken(32);

  await prisma.accountabilityPartner.upsert({
    where: { sprintId_email: { sprintId: args.sprintId, email: args.email } },
    create: {
      sprintId: args.sprintId,
      email: args.email,
      tokenHash: sha256(token),
      status: PartnerStatus.INVITED,
    },
    // Re-inviting the same address issues a fresh token rather than a second
    // row, so an invite that went to spam can simply be sent again.
    update: {
      tokenHash: sha256(token),
      status: PartnerStatus.INVITED,
      invitedAt: new Date(),
      respondedAt: null,
      lastViewedAt: null,
    },
  });

  const result = await sendEmail({
    to: args.email,
    content: partnerInviteEmail({
      sprinterName: args.sprinterName,

      totalDays: args.totalDays,
      viewUrl: `${env.appUrl}/watch/${token}`,
    }),
    kind: 'partner_invite',
    // One invite per sprint per address per issue. A retried setup request
    // must not send a second copy.
    idempotencyKey: `partner:${args.sprintId}:${sha256(args.email).slice(0, 16)}:${sha256(token).slice(0, 8)}`,
    sprintId: args.sprintId,
    transactional: true,
  });

  // 'duplicate' means an identical invite already went out, which is a
  // success from the sprinter's point of view even though nothing was sent.
  const delivered = result.status === 'sent' || result.status === 'duplicate';

  await track('partner_invited', {
    sprintId: args.sprintId,
    props: { status: result.status },
  });

  if (!delivered)
    await prisma.accountabilityPartner.updateMany({
      where: { sprintId: args.sprintId, tokenHash: sha256(token) },
      data: { status: 'REVOKED' },
    });
  return { ok: delivered };
}

/** A link preview cannot accept an invitation. No task titles, reasons or proof. */
export async function partnerView(token: string) {
  if (!token || token.length < 16) return null;
  const tokenHash = sha256(token);
  const partner = await prisma.accountabilityPartner.findUnique({
    where: { tokenHash },
    select: {
      status: true,
      sprintId: true,
      sprint: {
        select: {
          user: { select: { displayName: true } },
          status: true,
          intensityLevel: true,
          currentDay: true,
          totalDuration: true,
          targetDays: true,
          quitAt: true,
        },
      },
    },
  });
  if (
    !partner ||
    partner.sprint.intensityLevel !== 'ACCOUNTABLE' ||
    partner.status === 'DECLINED' ||
    partner.status === 'REVOKED'
  )
    return null;
  const { sprint } = partner;
  const name = sprint.user.displayName?.trim() || 'Someone you know';
  if (partner.status === 'INVITED') return { invited: true as const, name };
  const tasks = await prisma.executionTask.findMany({
    where: { sprintId: partner.sprintId },
    select: { status: true, missedAt: true },
  });
  const recorded = await prisma.accountabilityPartner.updateMany({
    where: { tokenHash, status: 'ACCEPTED' },
    data: { lastViewedAt: new Date() },
  });
  if (!recorded.count) return null;
  await track('partner_viewed', { sprintId: partner.sprintId });
  return {
    invited: false as const,
    name,
    status: sprint.status,
    currentDay: sprint.currentDay,
    totalDays: sprint.totalDuration || sprint.targetDays || tasks.length,
    ...recordedProgress(tasks, sprint),
  };
}
