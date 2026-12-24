import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { enforceRateLimit, handler, ok, parseBody } from '@/lib/api';
import { metricPath } from '@/lib/page-metrics';
import { extractCountry, parseUserAgent } from '@/lib/tracking';

export const runtime = 'nodejs';

// Aggregate views require no identifier. The optional ID is random per tab.
const schema = z.object({
  path: z.string().min(1).max(512),
  ref: z.string().max(2048).optional(),
  visitorId: z.string().uuid().optional(),
});

/** The referrer's host, or "direct". Never the full URL. */
function cleanSource(raw: string | undefined, selfHost: string): string {
  if (!raw) return 'direct';
  try {
    const host = new URL(raw).hostname.toLowerCase().replace(/^www\./, '');
    if (!host || host === selfHost) return 'direct';
    return host.slice(0, 80);
  } catch {
    return 'direct';
  }
}

export const POST = handler(async (req) => {
  // Generous, because a real person clicking around a long page legitimately
  // fires this often. It exists to stop somebody scripting the counter, not to
  // ration ordinary browsing.
  const limited = await enforceRateLimit(req, 'page_view', 120, 3600);
  if (limited) return limited;

  const parsed = await parseBody(req, schema);
  // A malformed beacon is not worth an error anybody sees. It is a counter.
  if (!parsed.ok) return ok({ counted: false });

  const path = metricPath(parsed.data.path);
  if (!path) return ok({ counted: false });

  const selfHost = (() => {
    try {
      return new URL(req.url).hostname.toLowerCase().replace(/^www\./, '');
    } catch {
      return '';
    }
  })();

  const source = cleanSource(parsed.data.ref, selfHost);
  const now = new Date();
  const day = now.toISOString().slice(0, 10);
  // Hour of the day in UTC, so a "last 24 hours" window has something to draw.
  const hour = now.getUTCHours();

  try {
    await Promise.all([
      prisma.pageVisit.upsert({
        where: { day_hour_path_source: { day, hour, path, source } },
        create: { day, hour, path, source, count: 1 },
        update: { count: { increment: 1 } },
      }),
      (async () => {
        const { visitorId } = parsed.data;
        if (!visitorId) return;
        const country = extractCountry(req.headers);

        const uaDetails = parseUserAgent(req.headers.get('user-agent'));

        await prisma.visitorSession.create({
          data: {
            visitorId,
            country,

            device: uaDetails.device,
            browser: uaDetails.browser,
            os: uaDetails.os,
            path,
            referrer: source,
            lastSeenAt: now,
          },
        });
      })(),
    ]);
  } catch {
    return ok({ counted: false });
  }

  return ok({ counted: true });
});
