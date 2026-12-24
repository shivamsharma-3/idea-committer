import { randomUUID } from 'node:crypto';
import { bucketQuitReasons } from '@/lib/ideas';
import { STALL_LABEL } from '@/lib/blockers';
import { saveWallEntry, wallReview } from '@/lib/wall';
import { BanReason, IntensityLevel, SprintStatus, TaskStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { enforceRateLimit, fail, handler, ok, parseBody } from '@/lib/api';
import { requireUser } from '@/lib/auth';
import { quitSchema } from '@/lib/validation';
import { recordedProgress } from '@/lib/accountability';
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
  const progress = recordedProgress(tasks);

  const now = new Date();
  const quitCount = await prisma.sprint.count({
    where: { userId: user.id, status: SprintStatus.QUIT },
  });

  const rules = rulesFor(sprint.currentPhase);
  const publishes = sprint.intensityLevel === IntensityLevel.PUBLIC;
  const displayName = user.displayName?.trim() || 'Anonymous';
  const idea = sprint.idea?.name ?? sprint.ideaText ?? sprint.commitment.slice(0, 120);
  const review = publishes ? await wallReview(displayName, idea, reason) : null;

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
  const token = rules.undoWindowHours > 0 ? randomToken(32) : null;

  // ---- 2. Close it --------------------------------------------------------
  const closed = await prisma.$transaction(async (tx) => {
    const changed = await tx.sprint.updateMany({
      where: { id: sprint.id, status: { in: [SprintStatus.ACTIVE, SprintStatus.PAUSED] } },
      data: {
        status: SprintStatus.QUIT,
        quitReason: reason,
        quitDay: sprint.currentDay,
        quitAt: now,
        quitCount: quitCount + 1,
      },
    });

    if (!changed.count) return false;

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

    let wallStatus: typeof review = null;
    if (publishes && review) {
      const entry = {
        displayName,
        idea,
        moderation: review,
        quitDay: sprint.currentDay,
        totalDays: sprint.totalDuration,
        quitReason: reason,
        quitCount: quitCount + 1,
        blockerTag: parsed.data.blocker ?? null,
        helpWanted: parsed.data.helpWanted,
        isVisible: true,
      };
      if (await saveWallEntry(tx, { ...entry, userId: user.id, sprintId: sprint.id }))
        wallStatus = review;
    }

    // Library ideas carry an anonymised quit reason so the next person sees
    // why this one is harder than it looks.
    if (sprint.ideaLibraryId) {
      const category = parsed.data.blocker
        ? STALL_LABEL[parsed.data.blocker]
        : (bucketQuitReasons([{ reason, category: null }])[0]?.label ?? 'Other');
      await tx.quitReason.create({
        data: { ideaId: sprint.ideaLibraryId, reason: category, category },
      });
      await tx.ideaLibrary.update({
        where: { id: sprint.ideaLibraryId },
        data: { quitCount: { increment: 1 } },
      });
    }
    if (token) {
      const undo = {
        tokenHash: sha256(token),
        expiresAt: new Date(now.getTime() + rules.undoWindowHours * 3_600_000),
      };
      await tx.quitUndo.upsert({
        where: { sprintId: sprint.id },
        create: { ...undo, sprintId: sprint.id, userId: user.id },
        update: { ...undo, id: randomUUID(), used: false, createdAt: now },
      });
    }
    return { wallStatus };
  });
  if (!closed) return fail(409, 'sprint_over', 'This sprint has already closed.');
  const undoUrl = token ? `${env.appUrl}/api/l2/sprint/quit/undo/${token}` : null;

  await sendEmail({
    to: user.email,
    content: quitConfirmedEmail({
      undoUrl,
      undoWindowHours: rules.undoWindowHours,
      dayNumber: sprint.currentDay,
      lockoutDays: binds ? BAN_DAYS : null,
      totalDays: sprint.totalDuration,
      onWall: closed.wallStatus === 'APPROVED',
      userId: user.id,
    }),
    kind: 'sprint_quit',
    idempotencyKey: `quit:${sprint.id}:${now.getTime()}`,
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
    wallStatus: closed.wallStatus,
    undoWindowHours: rules.undoWindowHours,
    banLiftDate,
    completed: progress.completed,
    total: progress.total,
  });
});
