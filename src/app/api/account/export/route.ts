import { prisma } from '@/lib/prisma';
import { fail } from '@/lib/api';
import { getCurrentUser } from '@/lib/auth';

export const runtime = 'nodejs';

/** Download the signed-in account's data without other scores from this browser. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return fail(401, 'unauthorized', 'You need to be signed in for that.');

  const [sprints, smokeTests, incidents, events, l1Scores, preferences, campaigns] =
    await Promise.all([
      prisma.sprint.findMany({
        where: { userId: user.id },
        include: {
          tasks: {
            orderBy: { dayNumber: 'asc' },
            include: { proofs: true, stuck: true, skips: true },
          },
          plan: true,
          salesProgress: true,
          wallEntry: true,
        },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.smokeTestResponse.findMany({ where: { userId: user.id } }),
      prisma.safetyIncident.findMany({ where: { userId: user.id } }),
      prisma.analyticsEvent.findMany({
        where: { userId: user.id },
        omit: { sessionId: true },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.l1Score.findMany({ where: { userId: user.id }, omit: { sessionId: true } }),
      prisma.userIdeaPreference.findMany({ where: { userId: user.id }, omit: { sessionId: true } }),
      prisma.campaign.findMany({
        where: { userId: user.id },
        include: { tasks: true, prospects: true, experiments: true },
      }),
    ]);

  const payload = {
    exportedAt: new Date().toISOString(),
    account: {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      timezone: user.timezone,
      skills: user.skills,
      interests: user.interests,
      problemFocus: user.problemFocus,
      budget: user.budget,
      dailyHours: user.dailyHours,
      notifications: {
        daily: !user.dailyOptOut,
        recovery: !(user.recoveryOptOut ?? user.marketingOptOut),
        updates: !user.marketingOptOut,
        reminderMinute: user.reminderMinute,
        mutedUntil: user.remindersMutedUntil,
        readAt: user.notificationsReadAt,
      },
      createdAt: user.createdAt,
      lastActiveAt: user.lastActiveAt,
    },
    l1Scores,
    preferences,
    toolSuggestions: await prisma.toolSuggestion.findMany({
      where: { suggestedByUserId: user.id },
    }),
    sprints,
    campaigns,
    smokeTests,
    safetyIncidents: incidents,
    analyticsEvents: events,
  };

  return new Response(JSON.stringify(payload, null, 2), {
    headers: {
      'Content-Type': 'application/json',
      'Content-Disposition': 'attachment; filename="off-paper-export.json"',
      'Cache-Control': 'private, no-store',
    },
  });
}
