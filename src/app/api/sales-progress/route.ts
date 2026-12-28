import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/prisma';
import { handler, ok, fail, parseBody } from '@/lib/api';
import { progressSchema } from '@/lib/sale-progress';

export const POST = handler(async (req) => {
  const user = await getCurrentUser();
  if (!user) return fail(401, 'unauthorized', 'Sign in to save progress.');
  const input = await parseBody(req, progressSchema);
  if (!input.ok) return input.response;
  const { sprintId, ...values } = input.data;
  const sprint = await prisma.sprint.findFirst({
    where: {
      id: sprintId,
      userId: user.id,
      status: { in: ['ACTIVE', 'PAUSED', 'COMPLETED', 'INCOMPLETE'] },
    },
    select: { id: true },
  });
  if (!sprint) return fail(404, 'missing', 'Sprint unavailable.');
  await prisma.salesProgress.upsert({ where: { sprintId }, create: input.data, update: values });
  return ok({ saved: true });
});
