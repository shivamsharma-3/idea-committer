import type { MetadataRoute } from 'next';
import { env } from '@/lib/env';

/** Four public pages. Everything else is behind a link or a session. */
export default function sitemap(): MetadataRoute.Sitemap {
  if (process.env.IDEA_PRIVATE_BUILD === '1') return [];
  const now = new Date();
  return [
    { url: `${env.appUrl}/`, lastModified: now, changeFrequency: 'weekly', priority: 1 },
    { url: `${env.appUrl}/start`, lastModified: now, changeFrequency: 'monthly', priority: 0.6 },
    { url: `${env.appUrl}/privacy`, lastModified: now, changeFrequency: 'yearly', priority: 0.3 },
    { url: `${env.appUrl}/terms`, lastModified: now, changeFrequency: 'yearly', priority: 0.3 },
  ];
}
