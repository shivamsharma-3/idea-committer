import { z } from 'zod';
import { getNotifications } from '@/lib/notifications';
import { requireUser } from '@/lib/auth';
import { enforceRateLimit, handler, ok, parseBody } from '@/lib/api';
import { prisma } from '@/lib/prisma';
import { QUIET_END_MINUTE, QUIET_START_MINUTE } from '@/lib/time';

const schema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('read'), through: z.string().datetime() }).strict(),
  z
    .object({
      action: z.literal('snooze'),
      hours: z.union([z.literal(0), z.literal(24), z.literal(72)]),
    })
    .strict(),
  z
    .object({
      action: z.literal('settings'),
      daily: z.boolean().optional(),
      recovery: z.boolean().optional(),
      updates: z.boolean().optional(),
      minute: z.number().int().min(QUIET_END_MINUTE).lt(QUIET_START_MINUTE).nullable().optional(),
    })
    .strict(),
]);

export const POST = handler(async (req) => {
  const limit = await enforceRateLimit(req, 'notifications', 60, 60);
  if (limit) return limit;
  const user = await requireUser();
  const parsed = await parseBody(req, schema);
  if (!parsed.ok) return parsed.response;
  const data = parsed.data;
  if (data.action === 'read') {
    // A tab left open must not clear newer updates in another session.
    const at = new Date(Math.min(Date.parse(data.through), Date.now()));
    await prisma.user.updateMany({
      where: {
        id: user.id,
        OR: [{ notificationsReadAt: null }, { notificationsReadAt: { lt: at } }],
      },
      data: { notificationsReadAt: at },
    });
  } else if (data.action === 'snooze') {
    const until = data.hours ? new Date(Date.now() + data.hours * 3_600_000) : null;
    await prisma.user.update({ where: { id: user.id }, data: { remindersMutedUntil: until } });
  } else {
    // Apply only edited fields so a separate unsubscribe isn't silently undone.
    await prisma.user.update({
      where: { id: user.id },
      data: {
        dailyOptOut: data.daily === undefined ? undefined : !data.daily,
        recoveryOptOut:
          data.recovery !== undefined
            ? !data.recovery
            : data.updates !== undefined && user.recoveryOptOut === null
              ? user.marketingOptOut
              : undefined,
        marketingOptOut: data.updates === undefined ? undefined : !data.updates,
        reminderMinute: data.minute,
      },
    });
  }
  const updated = await prisma.user.findUniqueOrThrow({ where: { id: user.id } });
  return ok(await getNotifications(updated), { headers: { 'Cache-Control': 'private, no-store' } });
});
