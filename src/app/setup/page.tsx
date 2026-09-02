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

  // The idea they actually chose.
  //
  // It is picked and scored before an account exists, so the only link back to
  // it is the anonymous L1 session stamped on the user at registration. Without
  // carrying it here the sprint has no idea attached at all: the planner falls
  // back to reading the commitment, and the library's "12 tried, 8 quit"
  // counters can never be attributed to anything.
  //
  // Prefer the score they converted from; otherwise the last one they ran.
  const chosen = user.l1SessionId
    ? ((await prisma.l1Score.findFirst({
        where: { sessionId: user.l1SessionId, convertedToSprint: true },
        orderBy: { createdAt: 'desc' },
        select: { ideaLibraryId: true, ideaText: true },
      })) ??
      (await prisma.l1Score.findFirst({
        where: { sessionId: user.l1SessionId },
        orderBy: { createdAt: 'desc' },
        select: { ideaLibraryId: true, ideaText: true },
      })))
    : null;

  const sprint =
    existingDraft ??
    (await prisma.sprint.create({
      data: {
        userId: user.id,
        tier: SprintTier.L2,
        commitment: '',
        status: SprintStatus.SETUP,
        timezone: user.timezone,
        ideaLibraryId: chosen?.ideaLibraryId ?? null,
        ideaText: chosen?.ideaText ?? null,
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
