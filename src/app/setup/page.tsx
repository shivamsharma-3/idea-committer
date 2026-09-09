import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { SprintStatus, SprintTier } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { SetupWizard, type WizardDraft } from '@/components/setup-wizard';
import { SERIOUSNESS } from '@/lib/phases';
import { readOnboarding } from '@/lib/onboarding';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Set up your sprint',
  robots: { index: false, follow: false },
};

export default async function SetupPage({
  searchParams,
}: {
  searchParams?: Promise<{ score?: string }>;
}) {
  const { score } = (await searchParams) ?? {};
  const user = await getCurrentUser();
  if (!user) redirect(score ? `/register?score=${encodeURIComponent(score)}` : '/register');

  // A sprint that is already running cannot be reconfigured. That is the point.
  const running = await prisma.sprint.findFirst({
    where: { userId: user.id, status: { in: [SprintStatus.ACTIVE, SprintStatus.PAUSED] } },
  });
  if (running) redirect('/dashboard');

  const [existingDraft, antiCharities] = await Promise.all([
    prisma.sprint.findFirst({
      where: { userId: user.id, status: SprintStatus.SETUP },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.antiCharity.findMany({
      where: { isActive: true },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, description: true, category: true },
    }),
  ]);

  // The idea they actually chose.
  //
  // Prefer the score explicitly carried via searchParams; otherwise the one
  // converted from their session; otherwise the last one they ran.
  const chosen = score
    ? await prisma.l1Score.findFirst({
        where: { id: score },
        select: { id: true, ideaLibraryId: true, ideaText: true, followUp: true, sessionId: true },
      })
    : user.l1SessionId
    ? ((await prisma.l1Score.findFirst({
        where: { sessionId: user.l1SessionId, convertedToSprint: true },
        orderBy: { createdAt: 'desc' },
        select: { id: true, ideaLibraryId: true, ideaText: true, followUp: true, sessionId: true },
      })) ??
      (await prisma.l1Score.findFirst({
        where: { sessionId: user.l1SessionId },
        orderBy: { createdAt: 'desc' },
        select: { id: true, ideaLibraryId: true, ideaText: true, followUp: true, sessionId: true },
      })))
    : null;

  if (chosen) {
    await prisma.l1Score
      .update({ where: { id: chosen.id }, data: { convertedToSprint: true } })
      .catch(() => undefined);

    if (chosen.sessionId && user.l1SessionId !== chosen.sessionId) {
      await prisma.user
        .update({ where: { id: user.id }, data: { l1SessionId: chosen.sessionId } })
        .catch(() => undefined);
    }
  }

  /*
   * The four onboarding answers, carried across the magic-link round trip on
   * the score row - the only thing that survives it, since no sprint exists
   * until this page runs.
   */
  const onboarding = readOnboarding(chosen?.followUp);

  if (existingDraft && score && chosen) {
    const newCommitment = (chosen.ideaText ?? '').slice(0, 300);
    await prisma.sprint.update({
      where: { id: existingDraft.id },
      data: {
        commitment: newCommitment,
        ideaLibraryId: chosen.ideaLibraryId ?? null,
        ideaText: chosen.ideaText ?? null,
        ...(onboarding
          ? {
              seriousness: onboarding.seriousness,
              dailyMinutes: onboarding.dailyMinutes,
              targetDays: onboarding.targetDays,
              intensityLevel: SERIOUSNESS[onboarding.seriousness].defaultIntensity,
              setupStep: 2,
            }
          : {}),
      },
    });
    existingDraft.commitment = newCommitment;
    existingDraft.ideaLibraryId = chosen.ideaLibraryId ?? null;
    existingDraft.ideaText = chosen.ideaText ?? null;
    if (onboarding) {
      existingDraft.seriousness = onboarding.seriousness;
      existingDraft.dailyMinutes = onboarding.dailyMinutes;
      existingDraft.targetDays = onboarding.targetDays;
      existingDraft.intensityLevel = SERIOUSNESS[onboarding.seriousness].defaultIntensity;
      existingDraft.setupStep = 2;
    }
  }

  const sprint =
    existingDraft ??
    (await prisma.sprint.create({
      data: {
        userId: user.id,
        tier: SprintTier.L2,
        // The idea, in their own words, IS the commitment. Asking them to
        // rewrite it into a second sentence is a step that adds nothing.
        commitment: (chosen?.ideaText ?? '').slice(0, 300),
        status: SprintStatus.SETUP,
        timezone: user.timezone,
        ideaLibraryId: chosen?.ideaLibraryId ?? null,
        ideaText: chosen?.ideaText ?? null,
        ...(onboarding
          ? {
              seriousness: onboarding.seriousness,
              dailyMinutes: onboarding.dailyMinutes,
              targetDays: onboarding.targetDays,
              // The default follows what they said about themselves; step 3
              // still lets them change it, and it is still fixed at launch.
              intensityLevel: SERIOUSNESS[onboarding.seriousness].defaultIntensity,
              setupStep: 2,
            }
          : {}),
      },
    }));

  const draft: WizardDraft = {
    sprintId: sprint.id,
    commitment: sprint.commitment,
    scheduleType: sprint.scheduleType,
    customDays: sprint.customDays,
    timezone: sprint.timezone,
    checkinMinute: sprint.checkinMinute,
    // COHORT is the retired value. Existing drafts carrying it are shown the
    // control that replaced it rather than nothing at all.
    intensityLevel:
      sprint.intensityLevel === 'COHORT'
        ? 'ACCOUNTABLE'
        : (sprint.intensityLevel as 'PRIVATE' | 'ACCOUNTABLE' | 'PUBLIC'),
    displayName: user.displayName ?? '',
    antiCharityId: sprint.antiCharityId ?? user.antiCharityId,
    setupStep: sprint.setupStep,
    fromOnboarding: sprint.commitment.trim().length >= 20,
    targetDays: sprint.targetDays,
    partnerEmail: '',
  };

  return (
    <div className="mx-auto w-full max-w-[42rem] px-6 py-14 sm:py-20">
      <SetupWizard draft={draft} antiCharities={antiCharities} />
    </div>
  );
}
