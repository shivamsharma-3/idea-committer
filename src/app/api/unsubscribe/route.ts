import { NextResponse } from 'next/server';
import { unsubscribeToken } from '@/lib/email/subscriptions';
import { prisma } from '@/lib/prisma';
import { fail, ok } from '@/lib/api';
import { env } from '@/lib/env';

export const runtime = 'nodejs';

// GET is safe for mail scanners. Only a signed, scoped POST changes preferences.
export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get('token');
  return NextResponse.redirect(
    `${env.appUrl}/unsubscribe?token=${encodeURIComponent(token ?? '')}`,
  );
}

export async function POST(req: Request) {
  const url = new URL(req.url);
  let token = url.searchParams.get('token');

  // Some clients post the token in the body instead of keeping the query.
  if (!token) {
    const body = await req.text();
    token = new URLSearchParams(body).get('token');
  }

  const payload = token ? unsubscribeToken(token) : null;
  if (!payload) return fail(400, 'invalid_token', 'That unsubscribe link is not valid.');

  const { scope, uid } = payload;
  // Legacy check-in links cover both kinds of sprint reminder.
  if (scope === 'marketing') {
    // Freeze the legacy recovery preference before changing marketing.
    await prisma.user.updateMany({
      where: { id: uid, bannedAt: null, recoveryOptOut: null, marketingOptOut: false },
      data: { recoveryOptOut: false },
    });
  }
  const changes = {
    marketing: { marketingOptOut: true },
    checkins: { dailyOptOut: true, recoveryOptOut: true },
    daily: { dailyOptOut: true },
    recovery: { recoveryOptOut: true },
  };
  const updated = await prisma.user.updateMany({
    where: { id: uid, bannedAt: null },
    data: changes[scope],
  });
  if (!updated.count) return fail(404, 'not_found', 'That account no longer exists.');
  return ok({ scope, paused: false });
}
