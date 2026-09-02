import { NextResponse } from 'next/server';
import { SprintStatus, TaskStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { handler, routeParams } from '@/lib/api';
import { sha256 } from '@/lib/crypto';
import { env } from '@/lib/env';
import { track } from '@/lib/analytics';
import { sweepSprint } from '@/lib/sprint';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * The undo link from the quit email.
 *
 * A GET that changes state, which is normally wrong, but this is a one-time
 * token in an email and the alternative is a page that asks someone mid-crisis
 * to click twice. It is single-use and short-lived, so a prefetching mail
 * client burning it is the only real cost - and burning it lands them on the
 * dashboard of a restored sprint, which is where they were going anyway.
 *
 * Redirects rather than returning JSON: a human clicked this, in a browser.
 */
export const GET = handler(async (req, ctx) => {
  const { token } = await routeParams<{ token: string }>(ctx);

  const record = await prisma.quitUndo.findUnique({
    where: { tokenHash: sha256(token) },
    include: { sprint: true },
  });

  if (!record || record.used || record.expiresAt.getTime() < Date.now()) {
    return NextResponse.redirect(`${env.appUrl}/link-expired`);
  }
  if (record.sprint.status !== SprintStatus.QUIT) {
    return NextResponse.redirect(`${env.appUrl}/dashboard`);
  }

  const now = new Date();

  await prisma.$transaction(async (tx) => {
    await tx.quitUndo.update({ where: { id: record.id }, data: { used: true } });

    await tx.sprint.update({
      where: { id: record.sprintId },
      data: {
        status: SprintStatus.ACTIVE,
        quitReason: null,
        quitDay: null,
        quitAt: null,
      },
    });

    // The quit marked every open day missed. Put back only the ones whose own
    // deadline has not passed: undoing a quit restores the sprint, it does not
    // hand back days that elapsed while it was closed.
    await tx.executionTask.updateMany({
      where: {
        sprintId: record.sprintId,
        status: TaskStatus.MISSED,
        completedAt: null,
        proofStatus: null,
        dueAt: { gt: now },
      },
      data: { status: TaskStatus.LOCKED, missedAt: null },
    });

    await tx.user.update({
      where: { id: record.userId },
      data: { banStatus: 'NONE', banLiftDate: null },
    });

    await tx.userBan.updateMany({
      where: { userId: record.userId, sprintId: record.sprintId, liftedAt: null },
      data: { liftedAt: now },
    });

    await tx.wallOfQuitters.updateMany({
      where: { sprintId: record.sprintId },
      data: { isVisible: false, undoneAt: now },
    });
  });

  // Re-derive day, phase and unlocks immediately, so the dashboard they land
  // on is correct rather than correct-in-an-hour.
  const restored = await prisma.sprint.findUnique({ where: { id: record.sprintId } });
  if (restored) await sweepSprint(restored, now);

  await track('sprint_quit_undone', {
    userId: record.userId,
    sprintId: record.sprintId,
    props: { withinHours: Math.round((now.getTime() - record.createdAt.getTime()) / 3_600_000) },
  });

  return NextResponse.redirect(`${env.appUrl}/dashboard?restored=1`);
});
