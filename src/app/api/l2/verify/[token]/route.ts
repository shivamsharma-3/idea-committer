import { handler, routeParams } from '@/lib/api';
import { emailConfirmation } from '@/lib/email-confirmation';
import { forgetScore } from '@/lib/score-claim';
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { consumeMagicLink, setSession } from '@/lib/auth';
import { env } from '@/lib/env';
import { track } from '@/lib/analytics';
import { SprintStatus } from '@prisma/client';

export const runtime = 'nodejs';

/**
 * Magic link landing. Consumes the token, opens a session, and sends the user
 * to whichever place they actually need: setup if they have no sprint yet, the
 * dashboard if one is running, the summary if it has finished.
 */
export function GET() {
  return emailConfirmation('signin');
}

export const POST = handler(async (_req, ctx) => {
  const { token } = await routeParams<{ token: string }>(ctx);
  const result = await consumeMagicLink(token);

  if (!result.ok) {
    return NextResponse.redirect(`${env.appUrl}/link-expired?reason=${result.reason}`, 303);
  }

  await forgetScore();
  await setSession(result.user);
  await track('l2_magic_link_used', { userId: result.user.id });

  const sprint = await prisma.sprint.findFirst({
    where: { userId: result.user.id },
    orderBy: { createdAt: 'desc' },
  });

  /*
   * An asked-for destination wins over the sprint's own state.
   *
   * The override below used to run unconditionally, so somebody who requested
   * a Get Users link and happened to have an old sprint was still delivered to
   * that sprint - the link did the opposite of what they clicked. The sprint
   * state is the right default for a bare sign-in link and the wrong answer
   * for a link that already said where it was going.
   */
  const asked = result.redirect;
  let destination = asked ?? '/setup';
  const scoreId = asked?.match(/^\/setup\?score=([\da-f-]{36})$/i)?.[1];
  if (scoreId) {
    // Never reassign a score already claimed through another email.
    const claim = await prisma.l1Score.updateMany({
      where: { id: scoreId, userId: null },
      data: { userId: result.user.id },
    });
    if (!claim.count) destination = '/dashboard';
  }

  if (!asked && sprint) {
    if (sprint.status === SprintStatus.SETUP) destination = '/setup';
    else if (sprint.status === SprintStatus.ACTIVE || sprint.status === SprintStatus.PAUSED) {
      destination = '/dashboard';
    } else {
      destination = `/sprint/summary/${sprint.id}`;
    }
  }

  return NextResponse.redirect(`${env.appUrl}${destination}`, 303);
});
