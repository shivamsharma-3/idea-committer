import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { SprintStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentUser } from '@/lib/auth';
import { BeginFlow } from '@/components/begin-flow';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Start something',
  description: 'Four questions, and the plan is written.',
};

/**
 * The front door.
 *
 * Anyone who already has a sprint running is sent to it rather than being
 * offered a second one. Starting two at once is not a feature - it is the
 * first way somebody finishes neither, and this product exists to stop that.
 */
export default async function BeginPage() {
  const user = await getCurrentUser();

  if (user) {
    const sprint = await prisma.sprint.findFirst({
      where: { userId: user.id, status: { in: [SprintStatus.ACTIVE, SprintStatus.PAUSED] } },
    });
    if (sprint) redirect('/dashboard');
  }

  return (
    <div className="mx-auto w-full max-w-[44rem] px-6 py-14 sm:py-20">
      <BeginFlow />
    </div>
  );
}
