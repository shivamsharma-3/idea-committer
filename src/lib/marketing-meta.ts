import type { Metadata } from 'next';
export function marketingMeta(path: string, title: string, description: string): Metadata {
  const shareTitle = path === '/' ? title : title + ' · Off Paper';
  const image = {
    url: '/share-card',
    width: 1200,
    height: 630,
    alt: 'Off Paper · Give your idea a launch date',
  };
  return {
    title: path === '/' ? { absolute: title } : title,
    description,
    alternates: { canonical: path },
    openGraph: {
      title: shareTitle,
      description,
      url: path,
      siteName: 'Off Paper',
      type: 'website',
      images: [image],
    },
    twitter: { title: shareTitle, description, card: 'summary_large_image', images: [image] },
  };
}
