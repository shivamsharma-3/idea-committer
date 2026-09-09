import { createHash } from 'crypto';

export type UserAgentDetails = {
  device: 'Desktop' | 'Mobile' | 'Tablet';
  browser: 'Chrome' | 'Safari' | 'Firefox' | 'Edge' | 'Opera' | 'Other';
  os: 'Windows' | 'macOS' | 'iOS' | 'Android' | 'Linux' | 'Other';
};

export function parseUserAgent(uaString: string | undefined | null): UserAgentDetails {
  if (!uaString) {
    return { device: 'Desktop', browser: 'Other', os: 'Other' };
  }

  const ua = uaString.toLowerCase();

  // Device classification
  let device: UserAgentDetails['device'] = 'Desktop';
  if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/i.test(ua)) {
    device = 'Tablet';
  } else if (/Mobile|iP(hone|od)|Android|BlackBerry|IEMobile|Kindle|Silk-Accelerated|(hpw|web)OS|Opera M(obi|ini)/i.test(ua)) {
    device = 'Mobile';
  }

  // OS classification
  let os: UserAgentDetails['os'] = 'Other';
  if (/windows|win32|win64/i.test(ua)) {
    os = 'Windows';
  } else if (/iphone|ipad|ipod/i.test(ua)) {
    os = 'iOS';
  } else if (/mac os x|macintosh|mac_powerpc/i.test(ua)) {
    os = 'macOS';
  } else if (/android/i.test(ua)) {
    os = 'Android';
  } else if (/linux|ubuntu|debian|fedora|redhat/i.test(ua)) {
    os = 'Linux';
  }

  // Browser classification
  let browser: UserAgentDetails['browser'] = 'Other';
  if (/edg\/|edge\//i.test(ua)) {
    browser = 'Edge';
  } else if (/opr\/|opera/i.test(ua)) {
    browser = 'Opera';
  } else if (/chrome|crios/i.test(ua) && !/edg\/|edge\//i.test(ua)) {
    browser = 'Chrome';
  } else if (/safari/i.test(ua) && !/chrome|crios|android/i.test(ua)) {
    browser = 'Safari';
  } else if (/firefox|fxios/i.test(ua)) {
    browser = 'Firefox';
  }

  return { device, browser, os };
}

export function extractCountry(headers: Headers): string {
  // Check common deployment headers for country info (Vercel, Cloudflare, AWS CloudFront, Fastly)
  const country =
    headers.get('x-vercel-ip-country') ||
    headers.get('cf-ipcountry') ||
    headers.get('cloudfront-viewer-country') ||
    headers.get('x-country-code') ||
    headers.get('x-country');

  if (country && country !== 'XX' && country.trim().length === 2) {
    return country.toUpperCase();
  }

  // If no geo header at all, it's local dev or a non-geo CDN — be honest about it.
  return 'Local';
}

export function extractCity(headers: Headers): string | null {
  const city =
    headers.get('x-vercel-ip-city') ||
    headers.get('cf-ipcity') ||
    headers.get('cloudfront-viewer-city') ||
    headers.get('x-city');

  if (city && city.trim().length > 0) {
    // Vercel URL-encodes the city header (e.g. "New%20York")
    try {
      return decodeURIComponent(city.trim());
    } catch {
      return city.trim();
    }
  }

  return null;
}


export function generateVisitorId(req: Request): string {
  const ua = req.headers.get('user-agent') || '';
  const ip =
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip') ||
    '127.0.0.1';

  const acceptLang = req.headers.get('accept-language') || '';

  return createHash('sha256')
    .update(`${ip}:${ua}:${acceptLang}`)
    .digest('hex')
    .slice(0, 32);
}
