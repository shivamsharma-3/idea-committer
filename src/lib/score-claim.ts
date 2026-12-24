import { cookies } from 'next/headers';
import { signPayload, verifyPayload } from './crypto';
import { env } from './env';

const NAME = 'ic_pending_score';
type Grant = { scoreId: string; exp: number };

// Only the browser that scored an anonymous idea can request its transfer.
// The emailed sign-in may then finish that transfer on a different device.
export async function rememberScore(scoreId: string) {
  (await cookies()).set(NAME, signPayload({ scoreId, exp: Date.now() + 3600000 }), {
    path: '/',
    secure: env.isProd,
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 3600,
  });
}

export async function canClaimScore(id: string) {
  const raw = (await cookies()).get(NAME)?.value;
  const grant = raw ? verifyPayload<Grant>(raw) : null;
  return !!grant && grant.scoreId === id && grant.exp > Date.now();
}

export async function forgetScore() {
  (await cookies()).delete(NAME);
}
