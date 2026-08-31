import { NextResponse } from 'next/server';
import { SprintStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { fail, ok } from '@/lib/api';
import { verifyPayload } from '@/lib/crypto';
import { env } from '@/lib/env';

export const runtime = 'nodejs';

/**
 * Unsubscribe (TICKET-109).
 *
 *  - GET  sends a human to the confirmation page. Pausing a sprint is a real
 *    consequence, so a person gets told before it happens.
 *  - POST is RFC 8058 one-click, used by the mail client's own unsubscribe
 *    button. It acts immediately, because at that point the person has already
 *    decided and a confirmation page they never see is not consent.
 *
 * Transactional mail (receipts, magic links, legal notices) is out of scope
 * here and has no unsubscribe header at all.
 */

type Token = { uid: string; scope: 'checkins' | 'marketing' };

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

  const payload = token ? verifyPayload<Token>(token) : null;
  if (!payload?.uid) return fail(400, 'invalid_token', 'That unsubscribe link is not valid.');

  const user = await prisma.user.findUnique({ where: { id: payload.uid } });
  if (!user) return fail(404, 'not_found', 'That account no longer exists.');

  if (payload.scope === 'marketing') {
    await prisma.user.update({ where: { id: user.id }, data: { marketingOptOut: true } });
    return ok({ scope: 'marketing', paused: false });
  }

  // Unsubscribing from check-ins pauses the sprint rather than leaving it
  // running silently with nobody being asked anything.
  const sprint = await prisma.sprint.findFirst({
    where: { userId: user.id, status: SprintStatus.ACTIVE },
    orderBy: { createdAt: 'desc' },
  });

  if (sprint) {
    await prisma.sprint.update({
      where: { id: sprint.id },
      data: { status: SprintStatus.PAUSED },
    });
  }

  return ok({ scope: 'checkins', paused: Boolean(sprint) });
}
