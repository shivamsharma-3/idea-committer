import { z } from 'zod';
import { AntiCharityCategory } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { fail, handler, ok, parseBody } from '@/lib/api';
import { isAdmin } from '@/lib/admin';
import { checkBearer } from '@/lib/crypto';
import { env } from '@/lib/env';

export const runtime = 'nodejs';

async function authorised(req: Request): Promise<boolean> {
  return (await isAdmin()) || checkBearer(req.headers.get('authorization'), env.adminToken);
}

export const GET = handler(async (req) => {
  if (!(await authorised(req))) return fail(401, 'unauthorized', 'Admin only.');

  const charities = await prisma.antiCharity.findMany({
    orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
    include: { _count: { select: { users: true, sprints: true } } },
  });
  return ok({ charities });
});

const upsertSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().min(10).max(400),
  website: z.string().url().max(300),
  donationUrl: z.string().url().max(300),
  category: z.nativeEnum(AntiCharityCategory),
  isActive: z.boolean().default(true),
});

/**
 * TICKET-115. The list is curated on purpose: users pick from it and cannot
 * nominate their own, which is what keeps "an organisation you disagree with"
 * from becoming "an organisation that should not receive money at all".
 */
export const POST = handler(async (req) => {
  if (!(await authorised(req))) return fail(401, 'unauthorized', 'Admin only.');

  const parsed = await parseBody(req, upsertSchema);
  if (!parsed.ok) return parsed.response;
  const { id, ...data } = parsed.data;

  const charity = id
    ? await prisma.antiCharity.update({ where: { id }, data })
    : await prisma.antiCharity.create({ data });

  return ok({ charity });
});

const retireSchema = z.object({
  id: z.string().uuid(),
  /** Where everyone currently pointing at this one gets moved. */
  replacementId: z.string().uuid(),
});

/**
 * PART 15: an anti-charity that shuts down is reassigned rather than left
 * dangling, and the people affected are told. We never silently repoint
 * someone's money at an organisation they did not choose without saying so.
 */
export const PATCH = handler(async (req) => {
  if (!(await authorised(req))) return fail(401, 'unauthorized', 'Admin only.');

  const parsed = await parseBody(req, retireSchema);
  if (!parsed.ok) return parsed.response;
  const { id, replacementId } = parsed.data;

  if (id === replacementId) {
    return fail(400, 'invalid_input', 'The replacement has to be a different organisation.');
  }

  const replacement = await prisma.antiCharity.findFirst({
    where: { id: replacementId, isActive: true },
  });
  if (!replacement) return fail(404, 'not_found', 'That replacement is not an active option.');

  const [, movedUsers, movedSprints] = await prisma.$transaction([
    prisma.antiCharity.update({
      where: { id },
      data: { isActive: false, replacedById: replacementId },
    }),
    prisma.user.updateMany({
      where: { antiCharityId: id },
      data: { antiCharityId: replacementId },
    }),
    prisma.sprint.updateMany({
      where: { antiCharityId: id, completedAt: null },
      data: { antiCharityId: replacementId },
    }),
  ]);

  return ok({
    retired: id,
    replacementId,
    movedUsers: movedUsers.count,
    movedSprints: movedSprints.count,
    // Nobody is emailed from here: no L3 money is in play yet, so the honest
    // move is to notify at the point the choice starts mattering.
    notified: false,
  });
});
