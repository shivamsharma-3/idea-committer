import { isHostedOrigin, isLoopback, strongSecret } from './release-policy.mjs';

// Public project identifier verified in ARCH Revenues → idea-committer.
export const previewProjectId = 'prj_oFQTADIpeXAI4SwUSNgeSfV71HWf';

// The dashboard APP_URL is shared with production. Never use it to build
// sign-in links, callback destinations or origin checks on a Vercel preview.
export function applicationOrigin(e) {
  // The original project still supplies its vercel.app URL. Keep browser
  // origin validation and emailed links on the same host as the public site.
  if (e.VERCEL_ENV === 'production' &&
      (e.VERCEL_PROJECT_ID === previewProjectId ||
       (!e.VERCEL_PROJECT_ID && e.APP_URL?.replace(/\/$/, '') === 'https://idea-committer.vercel.app'))) {
    return 'https://www.offpaper.site';
  }
  if (e.VERCEL_ENV !== 'preview') return e.APP_URL;
  const host = e.VERCEL_URL;
  if (
    e.VERCEL_PROJECT_ID !== previewProjectId ||
    !/^idea-committer-[a-z0-9-]+\.vercel\.app$/.test(host || '') ||
    host === e.VERCEL_PROJECT_PRODUCTION_URL
  )
    return '';
  return 'https://' + host;
}

// A preview or a partially provisioned staging environment must never become public.
export function privateStage(e) {
  return (
    e.VERCEL_ENV === 'preview' ||
    Boolean(
      e.IDEA_STAGE ||
      e.STAGING_ACCESS_KEY ||
      e.STAGING_TESTERS ||
      e.STAGING_DATABASE_HOSTS ||
      e.STAGING_SIMULATION,
    )
  );
}

// A disposable cloud run has no provider credentials or deliverable addresses.
// The connection comes directly from the fresh database provisioning response.
export function simulatedPreview(e) {
  return (
    e.STAGING_SIMULATION === 'synthetic' &&
    e.IDEA_STAGE === 'private' &&
    e.VERCEL_ENV === 'preview' &&
    !!applicationOrigin(e) &&
    e.STAGING_DATABASE_HOSTS === 'db.prisma.io' &&
    e.DATABASE_URL === e.DIRECT_URL &&
    e.GUARD_ENABLED === 'false' &&
    ![
      e.RESEND_API_KEY,
      e.RESEND_WEBHOOK_SECRET,
      e.EMAIL_FROM,
      e.EMAIL_REPLY_TO,
      e.EMAIL_REPLY_TO_DOMAIN,
      e.OPENAI_API_KEY,
      e.OPENAI_BASE_URL,
      e.OPENAI_MODERATION_KEY,
      e.GUARD_API_KEY,
      e.GUARD_BASE_URL,
    ].some(Boolean)
  );
}

// Real model calls with an isolated inbox, scoped to the same disposable Preview.
export function capturePreviewMail(e) {
  if (simulatedPreview(e)) return true;
  return e.STAGING_SIMULATION === 'inbox' &&
    e.OPENAI_BASE_URL === 'https://api.groq.com/openai/v1' &&
    !!e.OPENAI_API_KEY && e.GUARD_ENABLED === 'true' &&
    simulatedPreview({ ...e, STAGING_SIMULATION: 'synthetic', GUARD_ENABLED: 'false',
      OPENAI_API_KEY: '', OPENAI_BASE_URL: '' });
}

export function researchRehearsal(e) {
  return e.VERCEL_ENV === 'preview' && e.IDEA_STAGE === 'private' &&
    e.STAGING_RESEARCH === 'dry-run' && (!e.STAGING_SIMULATION || simulatedPreview(e)) &&
    Boolean(applicationOrigin(e)) && stageDatabaseOK(e);
}

export function rehearsal(e) {
  return (
    e.IDEA_STAGE === 'rehearsal' &&
    !e.VERCEL &&
    !e.VERCEL_ENV &&
    /^https:\/\/127\.0\.0\.1:\d+$/.test(e.APP_URL || '') &&
    isLoopback(e.DATABASE_URL)
  );
}

function list(value) {
  return (value || '').split(',').map((s) => s.trim().toLowerCase());
}

function mailbox(value) {
  return /^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(value);
}

export function allowsMail(e, address, safety = false) {
  if (!privateStage(e)) return true;
  const recipient = address.trim().toLowerCase();
  return (
    mailbox(recipient) &&
    list(safety ? e.SAFETY_ALERT_EMAILS : e.STAGING_TESTERS).includes(recipient)
  );
}

export function stageDatabaseOK(e) {
  try {
    if (e.STAGING_SIMULATION && !capturePreviewMail(e)) return false;
    if ((e.VERCEL || e.VERCEL_ENV) && (e.VERCEL_ENV !== 'preview' || !applicationOrigin(e)))
      return false;
    const pooled = new URL(e.DATABASE_URL);
    const direct = new URL(e.DIRECT_URL);
    if (rehearsal(e)) {
      return (
        e.DATABASE_URL === e.DIRECT_URL &&
        pooled.protocol === 'postgresql:' &&
        pooled.host === '127.0.0.1:54329' &&
        pooled.pathname === '/postgres' &&
        /^\?schema=qa_[a-f0-9]{16}$/.test(pooled.search)
      );
    }
    const approved = list(e.STAGING_DATABASE_HOSTS);
    return (
      e.IDEA_STAGE === 'private' &&
      pooled.pathname === direct.pathname &&
      [pooled, direct].every(
        (u) =>
          ['postgresql:', 'postgres:'].includes(u.protocol) &&
          u.pathname.length > 1 &&
          u.hostname &&
          !isLoopback(u.href) &&
          approved.includes(u.hostname.toLowerCase()) &&
          u.searchParams.getAll('schema').length === 1 &&
          u.searchParams.get('schema') === 'staging' &&
          u.searchParams.getAll('sslmode').length === 1 &&
          ['require', 'verify-ca', 'verify-full'].includes(u.searchParams.get('sslmode')) &&
          !['host', 'hostaddr', 'options'].some((k) => u.searchParams.has(k)),
      )
    );
  } catch {
    return false;
  }
}

export function stagingIssues(e) {
  const issues = [];
  const local = rehearsal(e);
  const origin = applicationOrigin(e);
  if ((e.VERCEL || e.VERCEL_ENV) && (e.VERCEL_ENV !== 'preview' || !origin))
    issues.push(
      'Only the existing Idea Committer project and its generated Preview URL are allowed',
    );
  if (
    !local &&
    (e.IDEA_STAGE !== 'private' ||
      !isHostedOrigin(origin) ||
      new URL(origin).hostname.replace(/\.$/, '') === 'idea-committer.vercel.app' ||
      e.VERCEL_ENV === 'production')
  )
    issues.push('Set IDEA_STAGE=private and a dedicated HTTPS staging origin outside production');
  if (!stageDatabaseOK(e))
    issues.push(
      'Use approved staging database hosts, TLS and the staging schema for both connections',
    );
  if (e.ADMIN_TOKEN) issues.push('Unset ADMIN_TOKEN for private staging');
  const keys = [e.STAGING_ACCESS_KEY, e.CRON_SECRET, e.APP_SECRET];
  if (
    !keys.every(strongSecret) ||
    new Set(keys).size !== keys.length ||
    !/^[A-Za-z0-9_-]{32,128}$/.test(e.STAGING_ACCESS_KEY || '') ||
    [e.RESEND_API_KEY, e.OPENAI_API_KEY, e.GUARD_API_KEY, e.OPENAI_MODERATION_KEY].includes(
      e.STAGING_ACCESS_KEY,
    )
  )
    issues.push(
      'Use separate strong access, signing and scheduler keys with a URL-safe staging key',
    );
  if (
    ![e.STAGING_TESTERS, e.SAFETY_ALERT_EMAILS].every((v) =>
      list(v).every(
        (a) =>
          mailbox(a) &&
          (local || capturePreviewMail(e)
            ? a.endsWith('@example.invalid')
            : !/@(example\.(com|org|net)|.*\.(invalid|local|test))$/i.test(a)),
      ),
    )
  )
    issues.push('Provide explicit tester addresses and safety recipients');
  if (
    e.NEXT_PUBLIC_SENTRY_DSN ||
    e.NEXT_PUBLIC_L3_ENABLED === 'true' ||
    e.LLM_DEBUG ||
    (!local && (e.IDEA_LOCAL_CAPTURE_MAIL || e.IDEA_LOCAL_SERVER)) ||
    (local && (e.RESEND_API_KEY || e.OPENAI_MODERATION_KEY))
  )
    issues.push('Remove debug, external telemetry and incompatible delivery settings');
  return issues;
}
