import { BanReason, IntensityLevel, SprintStatus, TaskStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { enforceRateLimit, fail, handler, ok, parseBody } from '@/lib/api';
import { requireUser } from '@/lib/auth';
import { quitSchema } from '@/lib/validation';
import { summarise } from '@/lib/sprint';
import { BAN_DAYS, rulesFor, SERIOUSNESS } from '@/lib/phases';
import { moderateText, runSelfHarmProtocol } from '@/lib/moderation';
import { countryFromRequest } from '@/lib/crisis';
import { sendEmail } from '@/lib/email/client';
import { quitConfirmedEmail } from '@/lib/email/templates';
import { randomToken, sha256 } from '@/lib/crypto';
import { env } from '@/lib/env';
import { track } from '@/lib/analytics';

export const runtime = 'nodejs';
export const maxDuration = 60;

/**
 * Quitting. Deliberately not frictionless, and equally deliberately not
 * blocked: a product that traps people is a worse product than one they leave.
 *
 * Three things happen, in this order and for reasons:
 *
 *  1. The reason is moderated FIRST. Somebody quitting in distress needs the
 *     crisis path, not a wall entry and a ban. That branch pauses the
 *     sprint and returns before anything is recorded.
 *  2. The sprint closes and, if it was public or in a cohort, the wall entry
 *     is written. Private sprints publish nothing, ever.
 *  3. An undo token is minted, unless the phase says there is no undo. The
 *     window exists because most quits are a bad evening.
 *
 * The ban is real but it is not punishment for its own sake - it is what makes
 * the commitment mean anything. It lifts automatically.
 */
export const POST = handler(async (req) => {
  const user = await requireUser();

  const limited = await enforceRateLimit(req, 'quit', 5, 3600);
  if (limited) return limited;

  const parsed = await parseBody(req, quitSchema);
  if (!parsed.ok) return parsed.response;
  const { reason } = parsed.data;

  const sprint = await prisma.sprint.findFirst({
    where: { userId: user.id, status: { in: [SprintStatus.ACTIVE, SprintStatus.PAUSED] } },
    orderBy: { createdAt: 'desc' },
    include: { idea: true },
  });
  if (!sprint) return fail(404, 'not_found', 'No sprint is running.');

  // ---- 1. Distress outranks everything ------------------------------------
  const moderation = await moderateText(reason, { surface: 'private' });
  if (moderation.selfHarm) {
    const { response } = await runSelfHarmProtocol({
      userId: user.id,
      sprintId: sprint.id,
      categories: moderation.categories,
      countryCode: countryFromRequest(req),
    });
    return ok({ paused: true, quit: false, message: response });
  }

  const tasks = await prisma.executionTask.findMany({
    where: { sprintId: sprint.id },
    select: { status: true },
  });
  const progress = summarise(tasks);

  const now = new Date();
  const quitCount = await prisma.sprint.count({
    where: { userId: user.id, status: SprintStatus.QUIT },
  });

  const rules = rulesFor(sprint.currentPhase);
  const publishes =
    sprint.intensityLevel === IntensityLevel.PUBLIC ||
    sprint.intensityLevel === IntensityLevel.COHORT;

  /*
   * Exploring sprints do not carry the lockout.
   *
   * `SERIOUSNESS.bindsToBan` has said so since the mode was added and nothing
   * ever read it, so onboarding told people picking "Just exploring" that
   * "stopping costs you nothing" and then charged them the same fifteen days
   * as somebody who picked "I'm committing to finishing it".
   *
   * Honouring it is the right way round rather than deleting the promise. A
   * commitment device that is loose about its own terms has nothing left to
   * enforce, and a genuinely consequence-free trial is the point of offering
   * the softest answer at all.
   */
  const binds = SERIOUSNESS[sprint.seriousness].bindsToBan;
  const banLiftDate = binds ? new Date(now.getTime() + BAN_DAYS * 86_400_000) : null;

  // ---- 2. Close it --------------------------------------------------------
  await prisma.$transaction(async (tx) => {
    await tx.sprint.update({
      where: { id: sprint.id },
      data: {
        status: SprintStatus.QUIT,
        quitReason: reason,
        quitDay: sprint.currentDay,
        quitAt: now,
        quitCount: quitCount + 1,
      },
    });

    // Everything still open stops being answerable. Without this the sweeper
    // keeps marking days missed on a sprint nobody is running any more.
    await tx.executionTask.updateMany({
      where: {
        sprintId: sprint.id,
        status: { in: [TaskStatus.LOCKED, TaskStatus.UNLOCKED, TaskStatus.IN_PROGRESS] },
      },
      data: { status: TaskStatus.MISSED, missedAt: now },
    });

    if (banLiftDate) {
      await tx.user.update({
        where: { id: user.id },
        data: { banStatus: 'BANNED', banLiftDate },
      });

      await tx.userBan.create({
        data: {
          userId: user.id,
          reason: BanReason.QUIT,
          sprintId: sprint.id,
          banEndsAt: banLiftDate,
        },
      });
    }

    if (publishes) {
      await tx.wallOfQuitters.create({
        data: {
          userId: user.id,
          sprintId: sprint.id,
          displayName: user.displayName ?? 'Anonymous',
          idea: sprint.idea?.name ?? sprint.ideaText ?? sprint.commitment.slice(0, 120),
          quitDay: sprint.currentDay,
          totalDays: sprint.totalDuration,
          quitReason: reason,
          quitCount: quitCount + 1,
          blockerTag: parsed.data.blocker ?? null,
          helpWanted: parsed.data.helpWanted,
          isVisible: sprint.intensityLevel === IntensityLevel.PUBLIC,
        },
      });
    }

    // Library ideas carry an anonymised quit reason so the next person sees
    // why this one is harder than it looks.
    if (sprint.ideaLibraryId) {
      await tx.quitReason.create({
        data: { ideaId: sprint.ideaLibraryId, reason },
      });
      await tx.ideaLibrary.update({
        where: { id: sprint.ideaLibraryId },
        data: { quitCount: { increment: 1 } },
      });
    }
  });

  // ---- 3. The way back ----------------------------------------------------
  let undoUrl: string | null = null;
  if (rules.undoWindowHours > 0) {
    const token = randomToken(32);
    await prisma.quitUndo.create({
      data: {
        sprintId: sprint.id,
        userId: user.id,
        tokenHash: sha256(token),
        expiresAt: new Date(now.getTime() + rules.undoWindowHours * 3_600_000),
      },
    });
    undoUrl = `${env.appUrl}/api/l2/sprint/quit/undo/${token}`;
  }

  await sendEmail({
    to: user.email,
    content: quitConfirmedEmail({
      undoUrl,
      undoWindowHours: rules.undoWindowHours,
      dayNumber: sprint.currentDay,
      lockoutDays: binds ? BAN_DAYS : null,
      totalDays: sprint.totalDuration,
      onWall: publishes && sprint.intensityLevel === IntensityLevel.PUBLIC,
      userId: user.id,
    }),
    kind: 'sprint_quit',
    idempotencyKey: `quit:${sprint.id}`,
    userId: user.id,
    sprintId: sprint.id,
    transactional: true,
  });

  await track('sprint_quit', {
    userId: user.id,
    sprintId: sprint.id,
    props: {
      day: sprint.currentDay,
      phase: sprint.currentPhase,
      completed: progress.completed,
      total: progress.total,
      quitCount: quitCount + 1,
      undoWindowHours: rules.undoWindowHours,
    },
  });

  return ok({
    quit: true,
    undoWindowHours: rules.undoWindowHours,
    banLiftDate,
    completed: progress.completed,
    total: progress.total,
  });
});
