import { sha256 } from '../crypto';
import type { Scope } from './subscriptions';
import { Resend } from 'resend';
import { Prisma } from '@prisma/client';
import { prisma } from '../prisma';
import { env } from '../env';
import { isLoopback } from '../release-policy.mjs';
import { allowsMail, capturePreviewMail } from '../staging-policy.mjs';
import { isQuietHours } from '../time';
import type { EmailContent } from './templates';
import { safetyAlertEmail, unsubscribeUrl } from './templates';

/**
 * Outbound email.
 *
 * Every send goes through the EmailEvent ledger first. That row is the
 * idempotency key, so an overlapping cron run, a retried lambda or a duplicate
 * webhook cannot send the same check-in twice - and it is the audit trail for
 * the "delivered within 60s of the scheduled minute" target in PART 14.
 */

let resend: Resend | null = null;

function getResend(): Resend | null {
  if (!env.resendApiKey) return null;
  if (!resend) resend = new Resend(env.resendApiKey);
  return resend;
}

export type SendResult =
  | { status: 'sent'; providerId: string | null }
  | { status: 'duplicate' }
  | { status: 'deferred'; reason: 'quiet_hours' }
  | { status: 'failed'; error: string };

export type SendArgs = {
  to: string;
  content: EmailContent;
  /** Stable label used for metrics and for the ledger. */
  kind: string;
  idempotencyKey: string;
  userId?: string | null;
  sprintId?: string | null;
  dayNumber?: number | null;
  replyTo?: string | null;
  scheduledFor?: Date | null;
  /**
   * Transactional mail (receipts, magic links, crisis responses) ignores quiet
   * hours because the user just asked for it. Everything else respects them.
   */
  transactional?: boolean;
  quietHoursTimezone?: string | null;
  /** Adds the List-Unsubscribe headers. Omitted for legally required mail. */
  unsubscribeScope?: Scope | null;
};

export async function sendEmail(args: SendArgs): Promise<SendResult> {
  if (!allowsMail(process.env, args.to, args.kind === 'safety_alert'))
    return { status: 'failed', error: 'Recipient outside private staging' };
  if (
    !args.transactional &&
    args.quietHoursTimezone &&
    isQuietHours(new Date(), args.quietHoursTimezone)
  ) {
    return { status: 'deferred', reason: 'quiet_hours' };
  }

  // Claim the send. A unique-constraint violation means someone beat us to it.
  let eventId: string;
  try {
    const event = await prisma.emailEvent.create({
      data: {
        idempotencyKey: args.idempotencyKey,
        kind: args.kind,
        userId: args.userId ?? null,
        sprintId: args.sprintId ?? null,
        dayNumber: args.dayNumber ?? null,
        scheduledFor: args.scheduledFor ?? null,
      },
    });
    eventId = event.id;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const prior = await prisma.emailEvent.findUniqueOrThrow({
        where: { idempotencyKey: args.idempotencyKey },
      });
      if (!prior.error || prior.sentAt) return { status: 'duplicate' };
      // Only one retry can reclaim a failed delivery. Keep the provider's
      // idempotency key for timeouts where delivery may have succeeded.
      const retry = await prisma.emailEvent.updateMany({
        where: { id: prior.id, error: prior.error, sentAt: null },
        data: { error: null, scheduledFor: args.scheduledFor ?? null, kind: args.kind },
      });
      if (!retry.count) return { status: 'duplicate' };
      eventId = prior.id;
    } else {
      throw error;
    }
  }

  const headers: Record<string, string> = {};
  if (args.unsubscribeScope && args.userId) {
    headers['List-Unsubscribe'] = `<${unsubscribeUrl(args.userId, args.unsubscribeScope)}>`;
    headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click';
  }

  if (capturePreviewMail(process.env)) {
    // Test inbox is only available to the temporary DB owner. Never log magic links.
    if (!args.to.endsWith('@example.invalid')) throw new Error('Invalid synthetic recipient');
    await prisma.$transaction([
      prisma.$executeRaw`INSERT INTO "staging"."PreviewInbox" (recipient, body) VALUES (${args.to}, ${args.content.text})`,
      prisma.emailEvent.update({
        where: { id: eventId },
        data: { sentAt: new Date(), providerId: 'preview-inbox' },
      }),
    ]);
    return { status: 'sent', providerId: 'preview-inbox' };
  }
  const client = getResend();

  if (!client) {
    const loopback = isLoopback(env.appUrl) && isLoopback(env.databaseUrl);
    if (!loopback || process.env.IDEA_LOCAL_CAPTURE_MAIL !== '1' || process.env.VERCEL) {
      const error = 'Email delivery is not configured';
      await prisma.emailEvent.update({ where: { id: eventId }, data: { error } });
      return { status: 'failed', error };
    }
    // Local development without an API key: log instead of sending, and mark
    // the ledger row so the flow behaves identically.
    console.info('[email:dev]', {
      to: args.to,
      subject: args.content.subject,
      replyTo: args.replyTo,
    });
    console.info(args.content.text);
    await prisma.emailEvent.update({
      where: { id: eventId },
      data: { sentAt: new Date(), providerId: 'dev-console' },
    });
    return { status: 'sent', providerId: 'dev-console' };
  }

  try {
    const result = await client.emails.send(
      {
        from: env.emailFrom,
        to: args.to,
        subject: args.content.subject,
        html: args.content.html,
        text: args.content.text,
        replyTo: args.replyTo ?? env.emailReplyTo ?? undefined,
        headers,
      },
      { idempotencyKey: sha256(args.idempotencyKey) },
    );

    if (result.error) throw new Error(result.error.message);
    if (!result.data?.id) throw new Error('Missing mail provider receipt');

    await prisma.emailEvent.update({
      where: { id: eventId },
      data: { sentAt: new Date(), providerId: result.data?.id ?? null },
    });
    return { status: 'sent', providerId: result.data?.id ?? null };
  } catch {
    const message = 'Provider did not confirm delivery';
    console.error('[email] send failed', { kind: args.kind, message });
    await prisma.emailEvent.update({
      where: { id: eventId },
      data: { error: message.slice(0, 500) },
    });
    return { status: 'failed', error: message };
  }
}

/**
 * Pages the on-call human for the self-harm protocol. Bypasses the ledger's
 * dedupe window deliberately: a repeat signal from the same person is exactly
 * the thing we want paged again.
 */
export async function sendSafetyAlert(args: {
  userId: string;
  incidentId: string | null;
  sprintId: string | null;
  categories: string[];
}): Promise<boolean> {
  const recipients = env.safetyAlertEmails;
  if (!recipients.length) return false;

  const content = safetyAlertEmail(args);
  const outcomes = await Promise.allSettled(
    recipients.map((to, index) =>
      sendEmail({
        to,
        content,
        kind: 'safety_alert',
        idempotencyKey: `safety:${args.incidentId ?? Date.now()}:${index}`,
        transactional: true,
      }),
    ),
  );
  // A queued duplicate or a failed send is not proof of provider acceptance.
  return outcomes.some((r) => r.status === 'fulfilled' && r.value.status === 'sent');
}
