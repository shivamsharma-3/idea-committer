import { cookies } from 'next/headers';
import { prisma } from './prisma';
import { env } from './env';
import { randomToken, sha256, signPayload, verifyPayload } from './crypto';
import type { User } from '@prisma/client';

const SESSION_COOKIE = 'ic_session';
const SESSION_TTL_DAYS = 60;
const MAGIC_LINK_TTL_MINUTES = 60;

type SessionPayload = {
  uid: string;
  epoch: number;
  exp: number;
};

// ---------------------------------------------------------------------------
// Magic links
// ---------------------------------------------------------------------------

/**
 * Creates a single-use magic link. The raw token is returned once, for the
 * email body only; the database keeps a SHA-256 of it, so a database leak
 * cannot be replayed into anyone's account.
 */
export async function createMagicLink(
  email: string,
  redirect?: string,
): Promise<{ url: string; user: User; isNew: boolean }> {
  const normalized = email.trim().toLowerCase();

  const existing = await prisma.user.findUnique({ where: { email: normalized } });
  const user =
    existing ??
    (await prisma.user.create({
      data: { email: normalized },
    }));

  const token = randomToken(32);
  await prisma.magicLinkToken.create({
    data: {
      tokenHash: sha256(token),
      userId: user.id,
      email: normalized,
      redirect: redirect ?? null,
      expiresAt: new Date(Date.now() + MAGIC_LINK_TTL_MINUTES * 60_000),
    },
  });

  return {
    url: `${env.appUrl}/api/l2/verify/${token}`,
    user,
    isNew: !existing,
  };
}

export type MagicLinkResult =
  | { ok: true; user: User; redirect: string | null }
  | { ok: false; reason: 'not_found' | 'expired' | 'used' | 'banned' };

export async function consumeMagicLink(token: string): Promise<MagicLinkResult> {
  const record = await prisma.magicLinkToken.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: true },
  });

  if (!record) return { ok: false, reason: 'not_found' };
  if (record.usedAt) return { ok: false, reason: 'used' };
  if (record.expiresAt.getTime() < Date.now()) return { ok: false, reason: 'expired' };
  if (record.user.bannedAt) return { ok: false, reason: 'banned' };

  const claim = await prisma.magicLinkToken.updateMany({
    where: { id: record.id, usedAt: null, expiresAt: { gt: new Date() } },
    data: { usedAt: new Date() },
  });
  if (!claim.count) return { ok: false, reason: 'used' };
  await prisma.user.update({
    where: { id: record.userId },
    data: { lastActiveAt: new Date() },
  });

  return { ok: true, user: record.user, redirect: record.redirect };
}

// ---------------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------------

export function buildSessionCookie(user: Pick<User, 'id' | 'sessionEpoch'>) {
  const payload: SessionPayload = {
    uid: user.id,
    epoch: user.sessionEpoch,
    exp: Date.now() + SESSION_TTL_DAYS * 86_400_000,
  };
  return {
    name: SESSION_COOKIE,
    value: signPayload(payload),
    options: {
      httpOnly: true,
      secure: env.isProd,
      sameSite: 'lax' as const,
      path: '/',
      maxAge: SESSION_TTL_DAYS * 86_400,
    },
  };
}

export async function setSession(user: Pick<User, 'id' | 'sessionEpoch'>) {
  const cookie = buildSessionCookie(user);
  (await cookies()).set(cookie.name, cookie.value, cookie.options);
}

export async function clearSession() {
  (await cookies()).delete(SESSION_COOKIE);
}

/** Returns the signed-in user, or null. Never throws. */
export async function getCurrentUser(): Promise<User | null> {
  const raw = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!raw) return null;

  const payload = verifyPayload<SessionPayload>(raw);
  if (!payload || payload.exp < Date.now()) return null;

  const user = await prisma.user.findUnique({ where: { id: payload.uid } });
  if (!user || user.bannedAt) return null;
  // Epoch mismatch means every prior cookie was deliberately invalidated.
  if (user.sessionEpoch !== payload.epoch) return null;

  return user;
}

export async function requireUser(): Promise<User> {
  const user = await getCurrentUser();
  if (!user) throw new UnauthorizedError();
  return user;
}

/** An expired sprint cooldown must not lock the account until a cron job runs. */
export function cooldownUntil(user: Pick<User, 'banStatus' | 'banLiftDate'>): Date | null {
  return user.banStatus === 'BANNED' && user.banLiftDate && user.banLiftDate.getTime() > Date.now()
    ? user.banLiftDate
    : null;
}

export class UnauthorizedError extends Error {
  constructor() {
    super('Not signed in');
    this.name = 'UnauthorizedError';
  }
}

/** Housekeeping: expired magic links are useless and shouldn't linger. */
export async function pruneMagicLinks(): Promise<number> {
  const { count } = await prisma.magicLinkToken.deleteMany({
    where: { expiresAt: { lt: new Date(Date.now() - 86_400_000) } },
  });
  return count;
}
