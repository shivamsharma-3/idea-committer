import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { enforceRateLimit, fail, handler, ok, parseBody, routeParams } from '@/lib/api';
import { requireUser } from '@/lib/auth';
import { loadOwnedTask } from '@/lib/sprint';
import { answerQuestion } from '@/lib/adjudicate';
import { moderateText, runSelfHarmProtocol } from '@/lib/moderation';
import { countryFromRequest } from '@/lib/crisis';
import { track } from '@/lib/analytics';

export const runtime = 'nodejs';
export const maxDuration = 60;

const schema = z.object({
  question: z.string().trim().min(8).max(600),
});

type QuestionNote = {
  askedAt: string;
  question: string;
  answer: string;
  verdict: string;
};

/**
 * "Why am I doing this?"
 *
 * The answer is built from the plan's own structure - what this day consumes
 * and what consumes it - so it is a real explanation rather than a defence.
 * The verdict then points at the control that matches it: keep going, do it
 * your own way, move it, or drop it.
 *
 * Every exchange is appended to the task permanently. A reason that lives
 * inside a dismissed modal is a reason nobody has, and the second time the
 * same doubt arrives - usually on a worse day - it would have to be asked and
 * paid for again.
 */
export const POST = handler(async (req, ctx) => {
  const user = await requireUser();
  const { id } = await routeParams<{ id: string }>(ctx);

  const limited = await enforceRateLimit(req, 'task_question', 20, 3600);
  if (limited) return limited;

  const parsed = await parseBody(req, schema);
  if (!parsed.ok) return parsed.response;
  const { question } = parsed.data;

  const loaded = await loadOwnedTask(user.id, id);
  if (!loaded.ok) {
    if (loaded.reason === 'not_found') return fail(404, 'not_found', 'No such task.');
    if (loaded.reason === 'sprint_over') {
      return fail(409, 'sprint_over', 'That sprint is not running.');
    }
    return fail(409, 'locked', 'That day has not started yet.');
  }
  const { task } = loaded;

  // Free text reaches a model either way, and distress outranks the question.
  const moderation = await moderateText(question, { surface: 'private' });
  if (moderation.selfHarm) {
    const { response } = await runSelfHarmProtocol({
      userId: user.id,
      sprintId: task.sprintId,
      taskId: task.id,
      categories: moderation.categories,
      countryCode: countryFromRequest(req),
    });
    return ok({ paused: true, message: response });
  }

  /*
   * The causal chain, read from the plan rather than guessed.
   *
   * Both directions matter and they answer different halves of the question.
   * What this day needs says whether it is even possible yet; what needs this
   * day is the actual cost of not doing it, and it is the half that makes
   * "why am I doing this" answerable with a fact instead of an assurance.
   */
  const [needs, unlocks] = await Promise.all([
    task.dependsOn.length > 0
      ? prisma.executionTask.findMany({
          where: { sprintId: task.sprintId, dayNumber: { in: task.dependsOn } },
          orderBy: { dayNumber: 'asc' },
          select: { dayNumber: true, taskTitle: true },
        })
      : Promise.resolve([]),
    prisma.executionTask.findMany({
      where: { sprintId: task.sprintId, dependsOn: { has: task.dayNumber } },
      orderBy: { dayNumber: 'asc' },
      take: 4,
      select: { dayNumber: true, taskTitle: true },
    }),
  ]);

  const result = await answerQuestion({
    taskTitle: task.taskTitle,
    taskDescription: task.taskDescription,
    deliverable: task.deliverable,
    whyThisTask: task.whyThisTask,
    phase: task.phase,
    dependsOnTitles: needs.map((row) => `Day ${row.dayNumber}: ${row.taskTitle}`),
    unlocksTitles: unlocks.map((row) => `Day ${row.dayNumber}: ${row.taskTitle}`),
    question,
  });

  const existing = (Array.isArray(task.questions) ? task.questions : []) as QuestionNote[];
  const note: QuestionNote = {
    askedAt: new Date().toISOString(),
    question,
    answer: result.answer,
    verdict: result.verdict,
  };

  await prisma.executionTask.update({
    where: { id: task.id },
    data: {
      // Appended, capped, oldest dropped. A task somebody argued with six
      // times should not carry six screens of history into its own page.
      questions: [...existing, note].slice(-6) as unknown as Prisma.InputJsonValue,
    },
  });

  await track('task_questioned', {
    userId: user.id,
    sprintId: task.sprintId,
    props: { dayNumber: task.dayNumber, verdict: result.verdict, source: result.source },
  });

  return ok({
    verdict: result.verdict,
    answer: result.answer,
    // What each verdict actually offers them next, so the UI does not have to
    // re-derive the policy and drift from it.
    offers: {
      override: result.verdict === 'NEGOTIABLE' || result.verdict === 'DROP',
      defer: result.verdict === 'MOVEABLE' || result.verdict === 'DROP',
    },
    unlocks: unlocks.map((row) => ({ dayNumber: row.dayNumber, title: row.taskTitle })),
  });
});
