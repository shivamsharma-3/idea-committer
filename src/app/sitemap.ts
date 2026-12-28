import type { MetadataRoute } from 'next';
import { env } from '@/lib/env';

/** Only stable public destinations belong in search results. */
export default function sitemap(): MetadataRoute.Sitemap {
  if (process.env.IDEA_PRIVATE_BUILD === '1') return [];
  const now = new Date();
  return [
    { url: `${env.appUrl}/`, lastModified: now, changeFrequency: 'weekly', priority: 1 },
    ...['ideas', 'begin', 'get-users'].map((route) => ({
      url: env.appUrl + '/' + route,
      lastModified: now,
      changeFrequency: 'weekly' as const,
      priority: 0.8,
    })),
    { url: `${env.appUrl}/privacy`, lastModified: now, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${env.appUrl}/terms`, lastModified: now, changeFrequency: 'yearly', priority: 0.3 },
  ];
}
