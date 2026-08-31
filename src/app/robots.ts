import type { MetadataRoute } from 'next';
import { env } from '@/lib/env';

/**
 * Only the marketing surface is crawlable.
 *
 * Public sprints are public in the sense of "anyone with the link", which is
 * what the intensity dial promises. Handing them to a search index is a
 * different promise, and not one the user made.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/api/', '/p/', '/dashboard', '/setup', '/sprint/', '/score/', '/admin'],
      },
    ],
    sitemap: `${env.appUrl}/sitemap.xml`,
    host: env.appUrl,
  };
}
