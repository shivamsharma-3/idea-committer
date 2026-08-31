import { env } from '../env';
import { hmac, safeEqual } from '../crypto';

/**
 * Check-in emails have a machine-readable Reply-To so a plain email reply is a
 * valid check-in (PART 1). The address carries the sprint id, the day number
 * and a short signature, so a guessed address cannot post to someone's sprint.
 *
 *   c.<sprintId>.<day>.<sig>@reply.example.com
 */

const PREFIX = 'c';
const SIG_LENGTH = 10;

function signature(sprintId: string, dayNumber: number): string {
  return hmac(`reply:${sprintId}:${dayNumber}`).slice(0, SIG_LENGTH);
}

export function replyAddress(sprintId: string, dayNumber: number): string | null {
  if (!env.emailReplyToDomain) return null;
  return `${PREFIX}.${sprintId}.${dayNumber}.${signature(sprintId, dayNumber)}@${env.emailReplyToDomain}`;
}

export type ParsedReplyAddress = { sprintId: string; dayNumber: number };

export function parseReplyAddress(address: string): ParsedReplyAddress | null {
  const local = address.trim().toLowerCase().split('@')[0];
  if (!local) return null;

  const parts = local.split('.');
  if (parts.length !== 4 || parts[0] !== PREFIX) return null;

  const [, sprintId, dayRaw, sig] = parts as [string, string, string, string];
  const dayNumber = Number(dayRaw);
  if (!Number.isInteger(dayNumber) || dayNumber < 1 || dayNumber > 30) return null;
  if (!safeEqual(sig, signature(sprintId, dayNumber))) return null;

  return { sprintId, dayNumber };
}

/**
 * Inbound providers hand us the whole message, quoted history included.
 * Everything from the first quote marker onward is dropped.
 */
export function stripQuotedReply(body: string): string {
  const markers = [
    /^\s*On .+ wrote:\s*$/im,
    /^\s*-{2,}\s*Original Message\s*-{2,}\s*$/im,
    /^\s*From:\s.+$/im,
    /^\s*_{10,}\s*$/m,
    /^\s*Sent from my /im,
  ];

  let cut = body.length;
  for (const marker of markers) {
    const match = marker.exec(body);
    if (match && match.index < cut) cut = match.index;
  }

  return body
    .slice(0, cut)
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('>'))
    .join('\n')
    .trim();
}
