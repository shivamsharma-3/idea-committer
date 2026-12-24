// Keep arbitrary paths, search strings, and capability URLs out of metrics.
const routes = new Set([
  '/',
  '/ideas',
  '/begin',
  '/get-users',
  '/wall',
  '/terms',
  '/privacy',
  '/register',
  '/score',
  '/setup',
  '/dashboard',
  '/notifications',
  '/accountability',
  '/sprint/pace',
  '/sprint/plan',
  '/get-users/dashboard',
  '/get-users/plan',
  '/get-users/people',
  '/get-users/messaging',
  '/get-users/funnel',
]);
export function metricPath(value: string) {
  const path = value.split(/[?#]/)[0] ?? '';
  if (routes.has(path)) return path;
  if (/^\/sprint\/day\/(?:\d+|:n)$/.test(path)) return '/sprint/day/:n';
  for (const base of ['/sprint/summary/', '/score/']) {
    if (path.startsWith(base) && /^(?:[0-9a-f-]{36}|:id)$/i.test(path.slice(base.length)))
      return base + ':id';
  }
  return null;
}
export const CONSENT_KEY = 'ic-visit-details-v1';
export const VISIT_KEY = 'ic-tab-visit';
