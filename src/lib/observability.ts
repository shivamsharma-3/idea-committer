import { env } from './env';

/**
 * Error reporting that speaks Sentry's ingest protocol directly.
 *
 * TICKET-007 asks for Sentry. The official SDK pulls in a build plugin, a
 * bundler wrapper and three config files; the wire format it ultimately posts
 * is a two-line JSON envelope to a public DSN. This does that part, works
 * unchanged on the free tier, and costs zero bundle weight when NEXT_PUBLIC_
 * SENTRY_DSN is unset - which is the default.
 *
 * Swap this for @sentry/nextjs the day you want tracing and session replay.
 */

type Dsn = { origin: string; projectId: string; publicKey: string };

function parseDsn(raw: string): Dsn | null {
  // https://<publicKey>@<host>/<projectId>
  try {
    const url = new URL(raw);
    const projectId = url.pathname.replace(/^\//, '');
    if (!url.username || !projectId) return null;
    return { origin: url.origin, projectId, publicKey: url.username };
  } catch {
    return null;
  }
}

function endpoint(dsn: Dsn): string {
  return `${dsn.origin}/api/${dsn.projectId}/envelope/?sentry_key=${dsn.publicKey}&sentry_version=7`;
}

export type ErrorContext = {
  /** Where this came from, e.g. 'api/l1/score' or 'ui/setup-wizard'. */
  scope?: string;
  /** Anything safe to attach. Never put check-in text in here. */
  tags?: Record<string, string>;
};

function frames(stack: string | undefined) {
  if (!stack) return undefined;
  return {
    values: [
      {
        type: 'Error',
        value: stack.split('\n')[0] ?? 'Error',
        stacktrace: { frames: [] as unknown[] },
      },
    ],
  };
}

/**
 * Fire-and-forget. Never throws, never blocks a response, and never carries
 * user-written content: only the error itself and the tags you pass.
 */
export function reportError(error: unknown, context: ErrorContext = {}): void {
  const raw = env.sentryDsn;
  const err = error instanceof Error ? error : new Error(String(error));

  if (!raw) {
    // Local and self-hosted default: the platform log is the sink.
    if (!env.isProd) console.error(`[${context.scope ?? 'app'}]`, err);
    return;
  }

  const dsn = parseDsn(raw);
  if (!dsn) return;

  const eventId = crypto.randomUUID().replace(/-/g, '');
  const sentAt = new Date().toISOString();

  const event = {
    event_id: eventId,
    timestamp: Date.now() / 1000,
    platform: 'javascript',
    level: 'error',
    release: env.releaseTag,
    environment: env.isProd ? 'production' : 'development',
    logger: context.scope ?? 'app',
    tags: context.tags,
    exception: frames(err.stack) ?? {
      values: [{ type: err.name, value: err.message }],
    },
    message: { formatted: err.message },
  };

  const envelope =
    JSON.stringify({ event_id: eventId, sent_at: sentAt, dsn: raw }) +
    '\n' +
    JSON.stringify({ type: 'event' }) +
    '\n' +
    JSON.stringify(event) +
    '\n';

  try {
    void fetch(endpoint(dsn), {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-sentry-envelope' },
      body: envelope,
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Reporting an error must never become the error.
  }
}
