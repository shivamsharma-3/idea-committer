import { publicEntry } from '@/lib/wall';
import { prisma } from '@/lib/prisma';
import { enforceRateLimit, handler, ok, parseBody } from '@/lib/api';
import { reportSchema } from '@/lib/validation';
import { clientIp } from '@/lib/ratelimit';
import { hashIp } from '@/lib/crypto';

export const runtime = 'nodejs';

/**
 * Reports on public content (TICKET-095).
 *
 * A report starts a 7-day auto-takedown clock and a 48-hour review window. The
 * clock exists so that unreviewed content does not sit indefinitely; a human
 * decision at any point supersedes it.
 */
const AUTO_TAKEDOWN_DAYS = 7;

export const POST = handler(async (req) => {
  const limited = await enforceRateLimit(req, 'report', 10, 3600);
  if (limited) return limited;

  const parsed = await parseBody(req, reportSchema);
  if (!parsed.ok) return parsed.response;

  if (
    parsed.data.subjectType === 'public_sprint' &&
    !(await prisma.wallOfQuitters.findFirst({
      where: { ...publicEntry, sprintId: parsed.data.subjectId },
      select: { id: true },
    }))
  )
    return ok({ reported: true });
  await prisma.report.create({
    data: {
      subjectType: parsed.data.subjectType,
      subjectId: parsed.data.subjectId,
      reason: parsed.data.reason,
      detail: parsed.data.detail ?? null,
      reporterIpHash: hashIp(clientIp(req)),
      autoTakedownAt: new Date(Date.now() + AUTO_TAKEDOWN_DAYS * 86_400_000),
    },
  });

  return ok({ reported: true });
});
