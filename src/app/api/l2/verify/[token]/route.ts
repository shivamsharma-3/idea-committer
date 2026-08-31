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
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const result = await consumeMagicLink(token);

  if (!result.ok) {
    return NextResponse.redirect(`${env.appUrl}/link-expired?reason=${result.reason}`);
  }

  await setSession(result.user);
  await track('l2_magic_link_used', { userId: result.user.id });

  const sprint = await prisma.sprint.findFirst({
    where: { userId: result.user.id },
    orderBy: { createdAt: 'desc' },
  });

  let destination = result.redirect ?? '/setup';

  if (sprint) {
    if (sprint.status === SprintStatus.SETUP) destination = '/setup';
    else if (
      sprint.status === SprintStatus.ACTIVE ||
      sprint.status === SprintStatus.PAUSED
    ) {
      destination = '/dashboard';
    } else {
      destination = `/sprint/${sprint.id}/summary`;
    }
  }

  return NextResponse.redirect(`${env.appUrl}${destination}`);
}
