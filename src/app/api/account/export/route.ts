import { prisma } from '@/lib/prisma';
import { fail } from '@/lib/api';
import { getCurrentUser } from '@/lib/auth';

export const runtime = 'nodejs';

/**
 * GDPR / CCPA data export (TICKET-104).
 *
 * Everything we hold that is about this person, in one JSON file, with no
 * request form and no waiting period.
 */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return fail(401, 'unauthorized', 'You need to be signed in for that.');

  const [sprints, smokeTests, incidents, events, l1Scores] = await Promise.all([
    prisma.sprint.findMany({
      where: { userId: user.id },
      include: {
        tasks: {
          orderBy: { dayNumber: 'asc' },
          include: { proofs: true, stuck: true, skips: true },
        },
        plan: true,
        wallEntry: true,
      },
      orderBy: { createdAt: 'asc' },
    }),
    prisma.smokeTestResponse.findMany({ where: { userId: user.id } }),
    prisma.safetyIncident.findMany({ where: { userId: user.id } }),
    prisma.analyticsEvent.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'asc' } }),
    user.l1SessionId
      ? prisma.l1Score.findMany({ where: { sessionId: user.l1SessionId } })
      : Promise.resolve([]),
  ]);

  const payload = {
    exportedAt: new Date().toISOString(),
    account: {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      timezone: user.timezone,
      createdAt: user.createdAt,
      lastActiveAt: user.lastActiveAt,
    },
    l1Scores,
    sprints,
    smokeTests,
    safetyIncidents: incidents,
    analyticsEvents: events,
  };

  return new Response(JSON.stringify(payload, null, 2), {
    headers: {
      'Content-Type': 'application/json',
      'Content-Disposition': 'attachment; filename="idea-committer-export.json"',
      'Cache-Control': 'private, no-store',
    },
  });
}
