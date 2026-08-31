import { NextResponse } from 'next/server';
import { ZodError, type ZodTypeAny, type output as ZodOutput } from 'zod';
import { UnauthorizedError } from './auth';
import { rateLimit, ipBucket } from './ratelimit';
import { reportError } from './observability';

/**
 * Shared plumbing for route handlers: uniform envelopes, uniform error
 * handling, and the rate limiter applied in one place so no route can forget
 * it (a non-negotiable in PART 14).
 */

export type ApiError = {
  error: string;
  message: string;
  fields?: Record<string, string>;
};

export function ok<T extends object>(data: T, init?: ResponseInit) {
  return NextResponse.json(data, init);
}

export function fail(
  status: number,
  error: string,
  message: string,
  fields?: Record<string, string>,
) {
  return NextResponse.json<ApiError>({ error, message, ...(fields ? { fields } : {}) }, { status });
}

/**
 * Generic over the schema rather than over its output type, so a field with a
 * `.default()` reads as required downstream instead of leaking `| undefined`.
 */
export async function parseBody<S extends ZodTypeAny>(
  req: Request,
  schema: S,
): Promise<{ ok: true; data: ZodOutput<S> } | { ok: false; response: NextResponse }> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return { ok: false, response: fail(400, 'invalid_json', 'We could not read that request.') };
  }

  const result = schema.safeParse(raw);
  if (!result.success) {
    return { ok: false, response: fail(400, 'invalid_input', firstMessage(result.error), fieldMap(result.error)) };
  }
  return { ok: true, data: result.data };
}

function firstMessage(error: ZodError): string {
  return error.issues[0]?.message ?? 'Something in that request did not look right.';
}

function fieldMap(error: ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join('.') || '_';
    if (!fields[key]) fields[key] = issue.message;
  }
  return fields;
}

/**
 * Applies a fixed-window limit keyed on the caller's IP.
 * Returns a 429 response when the caller is over, otherwise null.
 */
export async function enforceRateLimit(
  req: Request,
  scope: string,
  limit: number,
  windowSeconds: number,
): Promise<NextResponse | null> {
  const result = await rateLimit(ipBucket(req, scope), limit, windowSeconds);
  if (result.ok) return null;

  const retryAfter = Math.max(1, Math.ceil((result.resetAt.getTime() - Date.now()) / 1000));
  return NextResponse.json<ApiError>(
    {
      error: 'rate_limited',
      message: `That is as many as we can take right now. Try again in ${formatWait(retryAfter)}.`,
    },
    { status: 429, headers: { 'Retry-After': String(retryAfter) } },
  );
}

function formatWait(seconds: number): string {
  if (seconds < 90) return `${seconds} seconds`;
  return `${Math.ceil(seconds / 60)} minutes`;
}

/**
 * Wraps a handler so unexpected throws become 500s instead of stack traces.
 *
 * `ctx` stays `unknown` rather than a concrete params type: Next generates a
 * per-route validator that requires the exported handler to accept its own
 * `{ params: Promise<...> }` shape, and only `unknown` is wide enough to
 * satisfy every route from one wrapper. Routes narrow it with `routeParams`.
 */
export function handler(fn: (req: Request, ctx: unknown) => Promise<Response>) {
  return async (req: Request, ctx: unknown): Promise<Response> => {
    try {
      return await fn(req, ctx);
    } catch (error) {
      if (error instanceof UnauthorizedError) {
        return fail(401, 'unauthorized', 'You need to be signed in for that.');
      }
      reportError(error, {
        scope: 'api',
        tags: { path: new URL(req.url).pathname, method: req.method },
      });
      return fail(500, 'server_error', 'Something went wrong on our side.');
    }
  };
}

/** Narrows the opaque route context to this route's dynamic segments. */
export function routeParams<P extends Record<string, string>>(ctx: unknown): Promise<P> {
  return (ctx as { params: Promise<P> }).params;
}
