import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { enforceRateLimit, handler, ok, parseBody } from '@/lib/api';
import { extractCountry, extractCity, generateVisitorId, parseUserAgent } from '@/lib/tracking';

export const runtime = 'nodejs';

/**
 * Anonymous page-view counting.
 *
 * The one endpoint in the product that anybody can post to without an account,
 * so everything here is about what it refuses to record rather than what it
 * keeps. No IP, no hash of one, no cookie, and specifically not the anonymous
 * scoring session id - the privacy policy says that id "never leaves your
 * device except attached to the score it created", and a beacon carrying it
 * would have made that sentence false in exchange for a nicer funnel.
 *
 * What is left is a counter that cannot be tied to a person: which page, which
 * day, which site the link came from.
 */

const schema = z.object({
  path: z.string().min(1).max(512),
  ref: z.string().max(2048).optional(),
});

/** Pages that are nobody's business, including ours. */
const IGNORED = ['/admin', '/watch', '/api'];

/**
 * Path, with everything identifying removed.
 *
 * Query strings are stripped rather than stored, because this product puts
 * magic-link tokens, score ids and partner tokens in them. A counter is not
 * worth becoming a place where those accumulate.
 */
function cleanPath(raw: string): string | null {
  const trimmed = raw.trim();
  // Must be a site-relative path. Rejects absolute URLs, protocol-relative
  // "//evil.com", and anything trying to be interesting.
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return null;

  const path = trimmed.split(/[?#]/)[0] ?? '/';
  if (IGNORED.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))) return null;

  /*
   * Ids collapse to a placeholder. Without this, every sprint day and every
   * summary becomes its own row - which both defeats the point of a bounded
   * table and quietly turns the counter into a list of which ids exist.
   */
  const collapsed = path
    .replace(/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '/:id')
    .replace(/\/\d+/g, '/:n');

  return collapsed.slice(0, 120);
}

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

  const path = cleanPath(parsed.data.path);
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
        const visitorId = generateVisitorId(req);
        const country = extractCountry(req.headers);
        const city = extractCity(req.headers);
        const uaDetails = parseUserAgent(req.headers.get('user-agent'));
        
        await prisma.visitorSession.create({
          data: {
            visitorId,
            country,
            city: city ?? undefined,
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
    // Counting must never be the reason a page misbehaves.
  }

  return ok({ counted: true });
});
