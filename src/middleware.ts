import { NextRequest, NextResponse } from 'next/server';
import { createHash, timingSafeEqual } from 'node:crypto';
import {
  applicationOrigin,
  privateStage,
  stagingIssues,
  researchRehearsal,
} from './lib/staging-policy.mjs';

export const config = { runtime: 'nodejs' };

function protect(response: NextResponse) {
  response.headers.set('Cache-Control', 'private, no-store');
  response.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  response.headers.set('Referrer-Policy', 'no-referrer');
  return response;
}

function deny(status: number) {
  const response = new NextResponse(null, { status });
  if (status === 401) response.headers.set('WWW-Authenticate', 'Basic realm="Private staging"');
  return protect(response);
}

const digest = (value: string) => createHash('sha256').update(value).digest();

export function middleware(request: NextRequest) {
  const e = process.env;
  if (!privateStage(e)) {
    if (process.env.IDEA_PRIVATE_BUILD === '1') return deny(503);
    const host = request.headers.get('host');
    if (
      e.VERCEL_ENV === 'production' &&
      (host === 'idea-committer.vercel.app' || host === 'offpaper.site') &&
      applicationOrigin(e) === 'https://www.offpaper.site' &&
      ['GET', 'HEAD'].includes(request.method) &&
      !/^\/(?:api|_next)(?:\/|$)/.test(request.nextUrl.pathname)
    ) {
      const target = new URL('https://www.offpaper.site');
      target.pathname = request.nextUrl.pathname;
      target.search = request.nextUrl.search;
      return NextResponse.redirect(target, 307);
    }
    return NextResponse.next();
  }
  if (stagingIssues(e).length) return deny(503);
  const origin = new URL(applicationOrigin(e));
  if (request.headers.get('host') !== origin.host || request.nextUrl.protocol !== 'https:')
    return deny(403);
  const path = request.nextUrl.pathname;
  const research = /^\/api\/cron\/research\/?$/i.test(path);
  if (/^\/(?:api\/)?admin(?:\/|$)/i.test(path) || (research && !researchRehearsal(e)))
    return deny(404);
  // The route verifies the workflow identity and payload before accepting a dry run.
  if (research && request.method === 'POST') return protect(NextResponse.next());
  const job = research || /^\/api\/cron\/(checkins|lifecycle)$/.test(path);
  const expected = job
    ? 'Bearer ' + e.CRON_SECRET
    : 'Basic ' + Buffer.from('tester:' + e.STAGING_ACCESS_KEY).toString('base64');
  if (!timingSafeEqual(digest(request.headers.get('authorization') || ''), digest(expected))) {
    return deny(401);
  }
  const headers = new Headers(request.headers);
  if (!job) headers.delete('authorization');
  return protect(NextResponse.next({ request: { headers } }));
}
