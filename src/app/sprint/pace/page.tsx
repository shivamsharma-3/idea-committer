import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Prisma, SprintStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { PaceForm } from '@/components/pace-form';
import { EXPERIENCE_LEVELS, type ExperienceLevel } from '@/lib/experience';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Choose your pace',
  robots: { index: false, follow: false },
};

/** A generation started less than this ago is presumed still alive. */
const STALL_MS = 8 * 60_000;

export default async function PacePage() {
  const user = await getCurrentUser();
  if (!user) redirect('/register');

  const sprint = await prisma.sprint.findFirst({
    where: { userId: user.id, status: SprintStatus.ACTIVE },
    orderBy: { createdAt: 'desc' },
    include: { plan: { select: { id: true } } },
  });

  // Nothing to pace. Both of these are normal states, not errors.
  if (!sprint) redirect('/dashboard');
  if (sprint.plan) redirect('/dashboard');

  const run = await prisma.analyticsEvent.findFirst({
    where: {
      sprintId: sprint.id,
      name: { in: ['plan_requested', 'plan_generated', 'plan_failed'] },
    },
    orderBy: { createdAt: 'desc' },
  });

  const props = (run?.props ?? {}) as { ok?: boolean };
  const alreadyRunning =
    run !== null &&
    props.ok !== false &&
    Date.now() - run.createdAt.getTime() < STALL_MS;

  // The experience level was captured during L1 scoring, if they scored an
  // idea before registering. Reusing it saves asking the same question twice.
  const lastScore = user.l1SessionId
    ? await prisma.l1Score.findFirst({
        where: { sessionId: user.l1SessionId, followUp: { not: Prisma.DbNull } },
        orderBy: { createdAt: 'desc' },
        select: { followUp: true },
      })
    : null;

  return (
    <div className="mx-auto w-full max-w-measure px-4 py-16 sm:px-6">
      <p className="eyebrow">Last step</p>
      <h1 className="display mt-4 text-[clamp(2rem,6vw,3rem)]">Set the pace.</h1>

      <PaceForm
        commitment={sprint.commitment}
        alreadyRunning={alreadyRunning}
        initial={{
          skills: user.skills,
          dailyHours: user.dailyHours,
          budget: user.budget,
          experienceLevel: readExperience(lastScore?.followUp),
          pace: user.preferredPace,
        }}
      />
    </div>
  );
}

/** The follow-up blob is loosely typed by design; read it defensively. */
function readExperience(followUp: unknown): ExperienceLevel | null {
  if (!followUp || typeof followUp !== 'object') return null;
  const value = (followUp as Record<string, unknown>).experienceLevel;
  return typeof value === 'string' && (EXPERIENCE_LEVELS as readonly string[]).includes(value)
    ? (value as ExperienceLevel)
    : null;
}
