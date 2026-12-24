import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SprintStatus, SprintTier } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { cooldownUntil, getCurrentUser } from "@/lib/auth";
import { SetupWizard, type WizardDraft } from "@/components/setup-wizard";
import { SERIOUSNESS } from "@/lib/phases";
import { readOnboarding } from "@/lib/onboarding";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Set up your sprint",
  robots: { index: false, follow: false },
};

// Keep the full idea on the draft, even when the editable promise needs a shorter summary.
function initialCommitment(text = "") {
  if (text.length <= 300) return text;
  const excerpt = text.slice(0, 300);
  const end = excerpt.lastIndexOf(". ");
  return end >= 80 ? excerpt.slice(0, end + 1) : excerpt.slice(0, 299).replace(/\s+\S*$/, "") + "…";
}

export default async function SetupPage({
  searchParams,
}: {
  searchParams?: Promise<{ score?: string }>;
}) {
  const { score } = (await searchParams) ?? {};
  const user = await getCurrentUser();
  if (!user) redirect(score ? `/register?score=${encodeURIComponent(score)}` : "/register");
  if (cooldownUntil(user)) redirect("/dashboard");

  // A sprint that is already running cannot be reconfigured. That is the point.
  const running = await prisma.sprint.findFirst({
    where: {
      userId: user.id,
      status: { in: [SprintStatus.ACTIVE, SprintStatus.PAUSED] },
    },
  });
  if (running) redirect("/dashboard");

  const [existingDraft, antiCharities] = await Promise.all([
    prisma.sprint.findFirst({
      where: { userId: user.id, status: SprintStatus.SETUP },
      orderBy: { createdAt: "desc" },
    }),
    prisma.antiCharity.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, description: true, category: true },
    }),
  ]);

  // Browser session identifiers are analytics data, never ownership credentials.
  const chosen = await prisma.l1Score.findFirst({
    where: { userId: user.id, ...(score ? { id: score } : {}) },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      convertedToSprint: true,
      ideaLibraryId: true,
      ideaText: true,
      followUp: true,
    },
  });
  /*
   * The four onboarding answers, carried across the magic-link round trip on
   * the score row - the only thing that survives it, since no sprint exists
   * until this page runs.
   */
  const onboarding = readOnboarding(chosen?.followUp);

  let prepared = existingDraft;
  if (existingDraft && score && chosen && !chosen.convertedToSprint) {
    const newCommitment = initialCommitment(chosen.ideaText ?? "");
    const [updated] = await prisma.sprint.updateManyAndReturn({
      where: { id: existingDraft.id, userId: user.id, status: SprintStatus.SETUP },
      data: {
        commitment: newCommitment,
        ideaLibraryId: chosen.ideaLibraryId,
        ideaText: chosen.ideaText,
        seriousness: onboarding?.seriousness ?? "WANT_IT",
        dailyMinutes: onboarding?.dailyMinutes ?? null,
        targetDays: onboarding?.targetDays ?? null,
        intensityLevel: onboarding
          ? SERIOUSNESS[onboarding.seriousness].defaultIntensity
          : "PRIVATE",
        setupStep: onboarding ? 2 : 1,
      },
    });
    if (!updated) redirect("/dashboard");
    prepared = updated;
  }

  const sprint =
    prepared ??
    (await prisma.sprint.create({
      data: {
        userId: user.id,
        tier: SprintTier.L2,
        // The idea, in their own words, IS the commitment. Asking them to
        // rewrite it into a second sentence is a step that adds nothing.
        commitment: initialCommitment(chosen?.ideaText ?? ""),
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

  if (chosen && !chosen.convertedToSprint && (score || !existingDraft)) {
    await prisma.l1Score.updateMany({
      where: { id: chosen.id, userId: user.id },
      data: { convertedToSprint: true },
    });
  }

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
      sprint.intensityLevel === "COHORT"
        ? "ACCOUNTABLE"
        : (sprint.intensityLevel as "PRIVATE" | "ACCOUNTABLE" | "PUBLIC"),
    displayName: user.displayName ?? "",
    antiCharityId: sprint.antiCharityId ?? user.antiCharityId,
    setupStep: sprint.setupStep,
    detectTimezone: !existingDraft,
    fromOnboarding: sprint.commitment.trim().length >= 20,
    targetDays: sprint.targetDays,
    partnerEmail: "",
  };

  return (
    <div className="mx-auto w-full max-w-[42rem] px-4 py-7 sm:px-6 sm:py-14">
      <SetupWizard draft={draft} antiCharities={antiCharities} />
    </div>
  );
}
