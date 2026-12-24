import { prisma } from './prisma';
import { hashIp } from './crypto';

/**
 * Fixed-window rate limiting held in Postgres.
 *
 * The spec names express-rate-limit, which keeps counters in process memory.
 * On Vercel every request may hit a different lambda, so an in-memory counter
 * limits nothing. Same contract, durable store.
 */
export type RateLimitResult = {
  ok: boolean;
  remaining: number;
  resetAt: Date;
};

export async function rateLimit(
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<RateLimitResult> {
  const windowMs = windowSeconds * 1000;
  const windowEnd = new Date(Math.ceil(Date.now() / windowMs) * windowMs);

  try {
    const row = await prisma.rateLimit.upsert({
      where: { bucket_windowEnd: { bucket: key, windowEnd } },
      create: { bucket: key, windowEnd, count: 1 },
      update: { count: { increment: 1 } },
    });
    return {
      ok: row.count <= limit,
      remaining: Math.max(0, limit - row.count),
      resetAt: windowEnd,
    };
  } catch {
    // Authentication must not continue when its attempt counter is unavailable.
    const sensitive = key.startsWith('admin_login:') || key.startsWith('l2_register:');
    return { ok: !sensitive, remaining: sensitive ? 0 : limit, resetAt: windowEnd };
  }
}

export function clientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0]!.trim();
  return req.headers.get('x-real-ip') || '0.0.0.0';
}

export function ipBucket(req: Request, scope: string): string {
  return `${scope}:${hashIp(clientIp(req))}`;
}

/** Housekeeping for the cron job. Windows older than a day are dead weight. */
export async function pruneRateLimits(): Promise<number> {
  const { count } = await prisma.rateLimit.deleteMany({
    where: { windowEnd: { lt: new Date(Date.now() - 86_400_000) } },
  });
  return count;
}
