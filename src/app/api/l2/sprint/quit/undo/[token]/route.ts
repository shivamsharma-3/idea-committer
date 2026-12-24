import { emailConfirmation } from '@/lib/email-confirmation';
import { NextResponse } from 'next/server';
import { handler, routeParams } from '@/lib/api';
import { env } from '@/lib/env';
import { sha256 } from '@/lib/crypto';
import { restoreSprint } from '@/lib/restore-sprint';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export function GET() {
  return emailConfirmation('restore');
}

export const POST = handler(async (_req, ctx) => {
  const { token } = await routeParams<{ token: string }>(ctx);
  const restored = await restoreSprint({ tokenHash: sha256(token) });
  return NextResponse.redirect(
    env.appUrl + (restored ? '/dashboard?restored=1' : '/link-expired'),
    303,
  );
});
