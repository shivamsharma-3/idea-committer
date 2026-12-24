import { createHash, createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { env } from './env';

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/** Stable pseudonymous key for an IP. We never store the address itself. */
export function hashIp(ip: string): string {
  return createHmac('sha256', env.appSecret).update(`ip:${ip}`).digest('hex').slice(0, 32);
}

export function hmac(payload: string): string {
  return createHmac('sha256', env.appSecret).update(payload).digest('base64url');
}

export function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * Compact signed token: base64url(json).signature
 * Used for the session cookie. Stateless by design so L2 stays passwordless
 * without a session table on the read path.
 */
export function signPayload(payload: Record<string, unknown>): string {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${body}.${hmac(body)}`;
}

export function verifyPayload<T = Record<string, unknown>>(token: string): T | null {
  const idx = token.lastIndexOf('.');
  if (idx <= 0) return null;
  const body = token.slice(0, idx);
  const signature = token.slice(idx + 1);
  if (!safeEqual(signature, hmac(body))) return null;
  try {
    return JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as T;
  } catch {
    return null;
  }
}

/** Bearer-token check for cron and admin routes. Constant time. */
export function checkBearer(header: string | null, expected: string): boolean {
  if (!expected || !/^Bearer\s+/i.test(header ?? '')) return false;
  const provided = (header || '').replace(/^Bearer\s+/i, '');
  if (!provided) return false;
  return safeEqual(sha256(provided), sha256(expected));
}
