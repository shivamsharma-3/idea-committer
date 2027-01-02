import { NextRequest, NextResponse } from 'next/server';
// Only carry a public idea identifier through email sign-in.
export function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get('idea');
  const response = NextResponse.redirect(new URL('/register?intent=get-users', request.url));
  response.headers.set('Cache-Control', 'private, no-store');
  if (id && /^[0-9a-f-]{36}$/i.test(id) && request.headers.get('sec-fetch-site') !== 'cross-site')
    response.cookies.set('op-idea', id, {
      path: '/get-users',
      maxAge: 1800,
      sameSite: 'lax',
      secure: request.nextUrl.protocol === 'https:',
    });
  return response;
}
