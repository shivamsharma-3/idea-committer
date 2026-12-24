import { z } from 'zod';
import { IntensityLevel, ScheduleType, SprintStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { fail, handler, ok, parseBody } from '@/lib/api';
import { requireUser } from '@/lib/auth';
import { isValidTimeZone } from '@/lib/time';

export const runtime = 'nodejs';

/**
 * Wizard autosave (TICKET-028).
 *
 * Deliberately permissive: a half-typed commitment is a valid draft. The strict
 * validation lives on /setup, which is the only place a draft becomes a sprint.
 */
const draftSchema = z.object({
  sprintId: z.string().uuid().optional(),
  commitment: z.string().max(300).optional(),
  scheduleType: z.nativeEnum(ScheduleType).optional(),
  customDays: z.array(z.number().int().min(0).max(6)).max(7).optional(),
  timezone: z.string().refine(isValidTimeZone, 'Unknown timezone.').optional(),
  checkinMinute: z.number().int().min(0).max(1439).optional(),
  intensityLevel: z.nativeEnum(IntensityLevel).optional(),
  displayName: z.string().max(60).optional(),
  antiCharityId: z.string().uuid().nullable().optional(),
  setupStep: z.number().int().min(1).max(5).optional(),
});

export const POST = handler(async (req) => {
  const user = await requireUser();

  const parsed = await parseBody(req, draftSchema);
  if (!parsed.ok) return parsed.response;

  const { sprintId, displayName, ...sprintFields } = parsed.data;

  const draft = await prisma.sprint.findFirst({
    where: { id: sprintId, userId: user.id, status: SprintStatus.SETUP },
    orderBy: { createdAt: 'desc' },
  });
  if (!draft) return fail(404, 'not_found', 'There is no sprint being set up.');

  const saved = await prisma.$transaction(async (tx) => {
    const result = await tx.sprint.updateMany({
      where: { id: draft.id, userId: user.id, status: SprintStatus.SETUP },
      data: sprintFields,
    });
    if (!result.count) return false;
    // The display name lives on the account. The schedule stays on the draft until launch.
    if (displayName !== undefined && displayName.trim() !== (user.displayName ?? '')) {
      await tx.user.update({
        where: { id: user.id },
        data: { displayName: displayName.trim() || null },
      });
    }
    return true;
  });
  if (!saved) return fail(409, 'stale', 'This draft has already been launched.');
  return ok({ saved: true });
});
