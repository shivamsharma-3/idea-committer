import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { SprintStatus, SprintTier } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { SetupWizard, type WizardDraft } from '@/components/setup-wizard';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Set up your sprint',
  robots: { index: false, follow: false },
};

export default async function SetupPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/start');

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

  const sprint =
    existingDraft ??
    (await prisma.sprint.create({
      data: {
        userId: user.id,
        tier: SprintTier.L2,
        commitment: '',
        status: SprintStatus.SETUP,
        timezone: user.timezone,
      },
    }));

  const draft: WizardDraft = {
    sprintId: sprint.id,
    commitment: sprint.commitment,
    scheduleType: sprint.scheduleType,
    customDays: sprint.customDays,
    timezone: sprint.timezone,
    checkinMinute: sprint.checkinMinute,
    intensityLevel: sprint.intensityLevel,
    displayName: user.displayName ?? '',
    antiCharityId: sprint.antiCharityId ?? user.antiCharityId,
    setupStep: sprint.setupStep,
  };

  return (
    <div className="mx-auto w-full max-w-[42rem] px-6 py-14 sm:py-20">
      <SetupWizard draft={draft} antiCharities={antiCharities} />
    </div>
  );
}
