import {
  applicationOrigin,
  privateStage,
  simulatedPreview,
  capturePreviewMail,
  stagingIssues,
} from './staging-policy.mjs';
import { present, strongSecret as secret, isHostedOrigin, isLoopback } from './release-policy.mjs';

export function check(env, staging = false) {
  const issues = [];
  const requireSetting = (ok, name) => {
    if (!ok) issues.push(name);
  };
  function endpoint(value, protocols) {
    try {
      const u = new URL(value);
      return (
        protocols.includes(u.protocol) &&
        !!u.hostname &&
        !/(^|\.)(localhost|local|invalid|test|example|example\.com)\.?$|^127\.|^0\.0\.0\.0$|^\[::1\]$/i.test(
          u.hostname,
        ) &&
        (u.protocol !== 'https:' || (!u.username && !u.password))
      );
    } catch {
      return false;
    }
  }
  const origin = staging ? applicationOrigin(env) : env.APP_URL;
  requireSetting(
    isHostedOrigin(origin) && endpoint(origin, ['https:']),
    'APP_URL needs a canonical HTTPS origin',
  );
  requireSetting(secret(env.APP_SECRET), 'APP_SECRET needs a strong independent value');
  requireSetting(secret(env.CRON_SECRET), 'CRON_SECRET needs a strong independent value');
  if (env.ADMIN_TOKEN)
    requireSetting(secret(env.ADMIN_TOKEN), 'ADMIN_TOKEN must be strong or disabled');
  const keys = [env.APP_SECRET, env.CRON_SECRET, env.ADMIN_TOKEN].filter(Boolean);
  requireSetting(
    new Set(keys).size === keys.length,
    'Application, admin and scheduler credentials must be distinct',
  );
  for (const name of ['DATABASE_URL', 'DIRECT_URL']) {
    const value = env[name];
    const valid = endpoint(value, ['postgres:', 'postgresql:']);
    requireSetting(
      valid &&
        ['require', 'verify-ca', 'verify-full'].includes(
          new URL(value).searchParams.get('sslmode'),
        ),
      name + ' needs a hosted PostgreSQL URL with explicit TLS',
    );
  }
  if (!(staging && capturePreviewMail(env))) {
    requireSetting(present(env.RESEND_API_KEY), 'RESEND_API_KEY missing or sample');
    const mailbox = (value) =>
      present(value) &&
      /^[^<>\s@,]+@[^<>\s@,]+\.[a-z]{2,}$/i.test(value) &&
      !/@(example\.(com|org|net)|.*\.(invalid|local|test))$/i.test(value);
    const sender = env.EMAIL_FROM?.trim();
    requireSetting(
      mailbox(sender?.match(/<([^<>]+)>$/)?.[1] || sender),
      'EMAIL_FROM needs a sending address',
    );
    requireSetting(
      env.SAFETY_ALERT_EMAILS?.split(',').every((v) => mailbox(v.trim())),
      'SAFETY_ALERT_EMAILS needs monitored recipients',
    );
  }
  if (!(staging && simulatedPreview(env))) {
    requireSetting(present(env.OPENAI_API_KEY), 'Generation key missing or sample');
    for (const name of ['OPENAI_BASE_URL', 'GUARD_BASE_URL']) {
      if (env[name])
        requireSetting(endpoint(env[name], ['https:']), name + ' needs a reviewed HTTPS endpoint');
    }
    const guard =
      env.GUARD_ENABLED !== 'false' &&
      (env.GUARD_BASE_URL || env.OPENAI_BASE_URL) &&
      present(env.GUARD_API_KEY || env.OPENAI_API_KEY);
    requireSetting(
      present(env.OPENAI_MODERATION_KEY) ||
        (!env.OPENAI_BASE_URL && present(env.OPENAI_API_KEY)) ||
        guard,
      'No configured moderation provider',
    );
  }
  requireSetting(
    !env.IDEA_LOCAL_CAPTURE_MAIL &&
      !env.IDEA_LOCAL_SERVER &&
      !env.LLM_DEBUG &&
      !Object.keys(env).some((k) => k.startsWith('IDEA_QA_') && env[k]),
    'Remove local mail, fixture and debug flags',
  );
  requireSetting(env.NEXT_PUBLIC_L3_ENABLED !== 'true', 'Keep L3 disabled for this release');
  requireSetting(
    !Object.keys(env).some(
      (k) =>
        /^NEXT_PUBLIC_.*(PASSWORD|TOKEN|PRIVATE|SECRET|DATABASE|API_KEY|ACCESS_KEY|DIRECT_URL|STAGING|EMAILS)/i.test(
          k,
        ) && env[k],
    ),
    'Review secret-like public build variables',
  );
  if (staging) {
    if (env.IDEA_STAGE !== 'private')
      issues.push('Explicit IDEA_STAGE=private required for hosted staging');
    issues.push(...stagingIssues(env));
  } else if (privateStage(env)) {
    issues.push('Staging variables present in production check');
  }
  return issues;
}
