import { createHmac, timingSafeEqual } from 'crypto';

/**
 * Inbound webhook signature verification (TICKET-103).
 *
 * Resend signs with Svix: base64(HMAC-SHA256(secret, "<id>.<timestamp>.<body>")).
 * The secret is `whsec_` + base64 key material. Timestamps outside a five
 * minute window are rejected so a captured request cannot be replayed.
 */

const TOLERANCE_SECONDS = 300;

export type VerifyResult = { ok: true } | { ok: false; reason: string };

export function verifySvixSignature(
  rawBody: string,
  headers: Headers,
  secret: string,
): VerifyResult {
  if (!secret) return { ok: false, reason: 'no_secret_configured' };

  const id = headers.get('svix-id') || headers.get('webhook-id');
  const timestamp = headers.get('svix-timestamp') || headers.get('webhook-timestamp');
  const signatureHeader = headers.get('svix-signature') || headers.get('webhook-signature');

  if (!id || !timestamp || !signatureHeader) return { ok: false, reason: 'missing_headers' };

  const age = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (!Number.isFinite(age) || age > TOLERANCE_SECONDS) {
    return { ok: false, reason: 'stale_timestamp' };
  }

  const key = secret.startsWith('whsec_')
    ? Buffer.from(secret.slice(6), 'base64')
    : Buffer.from(secret, 'utf8');

  const expected = createHmac('sha256', key)
    .update(`${id}.${timestamp}.${rawBody}`)
    .digest('base64');

  // The header can carry several space-separated versioned signatures.
  const provided = signatureHeader
    .split(' ')
    .map((part) => part.split(',').pop() ?? '')
    .filter(Boolean);

  const match = provided.some((candidate) => {
    const a = Buffer.from(candidate);
    const b = Buffer.from(expected);
    return a.length === b.length && timingSafeEqual(a, b);
  });

  return match ? { ok: true } : { ok: false, reason: 'signature_mismatch' };
}
