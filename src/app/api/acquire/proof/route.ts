import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { enforceRateLimit, fail, handler, ok, parseBody } from '@/lib/api';
import { requireUser } from '@/lib/auth';
import { reviewEvidence } from '@/lib/acquire/evidence';

const schema = z.object({
  taskId: z.string().uuid(),
  content: z.string().trim().min(1).max(24000),
  confirmed: z.boolean().default(false),
});

export const POST = handler(async (req) => {
  const user = await requireUser();
  const limited = await enforceRateLimit(req, 'campaign_proof', 80, 3600);
  if (limited) return limited;
  const parsed = await parseBody(req, schema);
  if (!parsed.ok) return parsed.response;
  const { taskId, content, confirmed } = parsed.data;
  const where = { id: taskId, campaign: { userId: user.id, status: 'ACTIVE' as const } };
  const task = await prisma.campaignTask.findFirst({ where });
  if (!task) return fail(404, 'missing', 'This task is unavailable.');
  const stale = () =>
    fail(409, 'inactive', 'Only the current day accepts proof. Reload your week.');
  if (task.status !== 'UNLOCKED') return stale();
  const { results, manual } = reviewEvidence(task.proofKind, task.checks, content);
  const missing = results.filter((r) => !r.passed).map((r) => r.text);
  if (manual && !confirmed) missing.push('Confirm that you checked your work.');
  const passed = !missing.length;
  const note = passed
    ? manual
      ? 'Self-confirmed. No external review.'
      : 'Text and link counts checked locally.'
    : missing.join(' · ');
  const changed = await prisma.$transaction(async (tx) => {
    const update = await tx.campaignTask.updateMany({
      where: { ...where, status: 'UNLOCKED' },
      data: {
        proofType: task.proofKind === 'URL' ? 'URL' : 'TEXT',
        proofContent: content,
        proofReviewNote: note,
        proofStatus: passed ? 'APPROVED' : 'REJECTED',
        ...(passed ? { status: 'COMPLETED' as const, completedAt: new Date() } : {}),
      },
    });
    if (!update.count) return false;
    if (passed)
      await tx.campaignTask.updateMany({
        where: { campaignId: task.campaignId, dayNumber: task.dayNumber + 1, status: 'LOCKED' },
        data: { status: 'UNLOCKED' },
      });
    return true;
  });
  if (!changed) return stale();
  if (!passed) return fail(422, 'incomplete', note);
  return ok({ note });
});
