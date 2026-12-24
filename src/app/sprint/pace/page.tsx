import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Prisma, SprintStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { PaceForm } from '@/components/pace-form';
import { EXPERIENCE_LEVELS, type ExperienceLevel } from '@/lib/experience';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Customize your plan',
  robots: { index: false, follow: false },
};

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
  if (sprint.currentDay > 0) redirect('/dashboard');
  // Only the plan page drives expansion. Resume it even after a tab closes.
  if (sprint.plan) redirect('/sprint/plan');

  // The experience level was captured during L1 scoring, if they scored an
  // idea before registering. Reusing it saves asking the same question twice.
  const lastScore = await prisma.l1Score.findFirst({
    where: {
      userId: user.id,
      convertedToSprint: true,
      followUp: { not: Prisma.DbNull },
      ...(sprint.ideaLibraryId
        ? { ideaLibraryId: sprint.ideaLibraryId }
        : { ideaText: sprint.ideaText ?? sprint.commitment }),
    },
    orderBy: { createdAt: 'desc' },
    select: { followUp: true },
  });

  return (
    <div className="mx-auto w-full max-w-[46rem] px-5 py-7 sm:px-6 sm:py-10">
      <p className="eyebrow">Last step</p>
      <h1 className="display mt-4 text-[clamp(2rem,6vw,3rem)]">Customize your plan</h1>

      <PaceForm
        commitment={sprint.commitment}
        initial={{
          skills: user.skills,
          dailyHours: user.dailyHours,
          dailyMinutes: sprint.dailyMinutes,
          targetDays: sprint.targetDays,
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
