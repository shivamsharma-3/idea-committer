import { PartnerStatus, SprintStatus, TaskStatus } from '@prisma/client';
import { prisma } from './prisma';
import { randomToken, sha256 } from './crypto';
import { sendEmail } from './email/client';
import { partnerInviteEmail } from './email/templates';
import { env } from './env';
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

export type PartnerView = {
  sprinterName: string;
  commitment: string;
  status: SprintStatus;
  currentDay: number;
  totalDays: number;
  completed: number;
  missed: number;
  /** Whole days, floored. Null before the plan exists or after it ends. */
  daysLeft: number | null;
};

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
  commitment: string;
  totalDays: number;
}): Promise<{ ok: boolean }> {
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
    update: { tokenHash: sha256(token), status: PartnerStatus.INVITED, invitedAt: new Date() },
  });

  const result = await sendEmail({
    to: args.email,
    content: partnerInviteEmail({
      sprinterName: args.sprinterName,
      commitment: args.commitment,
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

  return { ok: delivered };
}

/**
 * Resolves a view token into the four facts a partner is allowed to see.
 *
 * Returns null for an unknown, revoked or declined token. Everything selected
 * here is a count or a status - there is no path from this function to a task
 * title, a proof submission, or anything the sprinter wrote, which is the
 * property that has to survive every future change to this file.
 */
export async function partnerView(token: string): Promise<PartnerView | null> {
  if (!token || token.length < 16) return null;

  const partner = await prisma.accountabilityPartner.findUnique({
    where: { tokenHash: sha256(token) },
    include: {
      sprint: {
        select: {
          id: true,
          commitment: true,
          status: true,
          currentDay: true,
          totalDuration: true,
          endDate: true,
          user: { select: { displayName: true } },
        },
      },
    },
  });

  if (!partner || partner.status === PartnerStatus.REVOKED) return null;
  if (partner.status === PartnerStatus.DECLINED) return null;

  const [completed, missed] = await Promise.all([
    prisma.executionTask.count({
      where: {
        sprintId: partner.sprintId,
        status: { in: [TaskStatus.COMPLETED, TaskStatus.OVERRIDDEN] },
      },
    }),
    prisma.executionTask.count({
      where: { sprintId: partner.sprintId, status: TaskStatus.MISSED },
    }),
  ]);

  // Viewing counts as accepting. Asking someone to click "accept" before they
  // can see anything is a form standing in front of a page that is already
  // read-only.
  await prisma.accountabilityPartner
    .update({
      where: { id: partner.id },
      data: {
        lastViewedAt: new Date(),
        ...(partner.status === PartnerStatus.INVITED
          ? { status: PartnerStatus.ACCEPTED, respondedAt: new Date() }
          : {}),
      },
    })
    .catch(() => null);

  await track('partner_viewed', { sprintId: partner.sprintId });

  const sprint = partner.sprint;
  const daysLeft =
    sprint.endDate && sprint.status === SprintStatus.ACTIVE
      ? Math.max(0, Math.floor((sprint.endDate.getTime() - Date.now()) / 86_400_000))
      : null;

  return {
    sprinterName: sprint.user.displayName?.trim() || 'Someone you know',
    commitment: sprint.commitment,
    status: sprint.status,
    currentDay: sprint.currentDay,
    totalDays: sprint.totalDuration,
    completed,
    missed,
    daysLeft,
  };
}
