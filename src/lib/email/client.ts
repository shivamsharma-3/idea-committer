import { Resend } from 'resend';
import { prisma } from '../prisma';
import { env } from '../env';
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
  unsubscribeScope?: 'checkins' | 'marketing' | null;
};

export async function sendEmail(args: SendArgs): Promise<SendResult> {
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
  } catch {
    return { status: 'duplicate' };
  }

  const headers: Record<string, string> = {};
  if (args.unsubscribeScope && args.userId) {
    headers['List-Unsubscribe'] = `<${unsubscribeUrl(args.userId, args.unsubscribeScope)}>`;
    headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click';
  }

  const client = getResend();

  if (!client) {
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
    const result = await client.emails.send({
      from: env.emailFrom,
      to: args.to,
      subject: args.content.subject,
      html: args.content.html,
      text: args.content.text,
      // Per-message address first (check-ins carry one that encodes the
      // sprint and day), otherwise the account-wide fallback.
      replyTo: args.replyTo ?? env.emailReplyTo ?? undefined,
      headers,
    });

    if (result.error) throw new Error(result.error.message);

    await prisma.emailEvent.update({
      where: { id: eventId },
      data: { sentAt: new Date(), providerId: result.data?.id ?? null },
    });
    return { status: 'sent', providerId: result.data?.id ?? null };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'unknown error';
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
}): Promise<void> {
  const recipients = env.safetyAlertEmails;
  if (!recipients.length) return;

  const content = safetyAlertEmail(args);
  await Promise.all(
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
}
