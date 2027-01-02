// Offline configuration lint. No SDK imports, DNS, network calls, or value output.
import { readFileSync, existsSync } from 'node:fs';
import { parseEnv } from 'node:util';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { isHostedOrigin, isLoopback } from '../src/lib/release-policy.mjs';
import { check } from '../src/lib/deployment-check.mjs';
import {
  applicationOrigin,
  previewProjectId,
  stageDatabaseOK,
} from '../src/lib/staging-policy.mjs';

function selfTest() {
  assert.ok(isLoopback('postgres://127.0.0.1:5432/db'));
  assert.ok(!isLoopback('postgres://127.0.0.1.example.org/db'));
  assert.ok(!isHostedOrigin('https://localhost'));
  const key = () => randomBytes(32).toString('hex');
  const db = 'postgresql://database.demo-host.com/app?sslmode=verify-full';
  const ok = {
    APP_URL: 'https://app.demo-host.com',
    APP_SECRET: key(),
    CRON_SECRET: key(),
    DATABASE_URL: db,
    DIRECT_URL: db,
    EMAIL_FROM: 'App <mail@demo-host.com>',
    SAFETY_ALERT_EMAILS: 'team@demo-host.com',
    RESEND_API_KEY: key(),
    OPENAI_API_KEY: key(),
  };
  assert.deepEqual(check(ok), []);
  for (const change of [
    { APP_SECRET: '' },
    { APP_URL: 'http://127.0.0.1' },
    { APP_URL: ok.APP_URL + '/path' },
    { CRON_SECRET: ok.APP_SECRET },
    { ADMIN_TOKEN: 'weak' },
    { DATABASE_URL: 'invalid' },
    { DIRECT_URL: db.split('?')[0] },
    { NEXT_PUBLIC_API_KEY: key() },
    { IDEA_LOCAL_CAPTURE_MAIL: '1' },
    { EMAIL_FROM: 'local@localhost' },
    { OPENAI_BASE_URL: ok.APP_URL, GUARD_ENABLED: 'false' },
    { SAFETY_ALERT_EMAILS: '' },
  ]) {
    assert.ok(check({ ...ok, ...change }).length);
  }
  const url = db + '&schema=staging';
  const privateEnv = {
    ...ok,
    IDEA_STAGE: 'private',
    STAGING_TESTERS: 'tester@demo-host.com',
    STAGING_DATABASE_HOSTS: 'database.demo-host.com',
    STAGING_ACCESS_KEY: key(),
    DATABASE_URL: url,
    DIRECT_URL: url,
  };
  assert.deepEqual(check(privateEnv, true), []);
  const preview = {
    ...privateEnv,
    VERCEL: '1',
    VERCEL_ENV: 'preview',
    VERCEL_PROJECT_ID: previewProjectId,
    VERCEL_URL: 'idea-committer-example-archrevenues.vercel.app',
    VERCEL_PROJECT_PRODUCTION_URL: 'idea-committer.vercel.app',
    APP_URL: 'https://idea-committer.vercel.app',
  };
  assert.deepEqual(check(preview, true), []);
  const temporaryUrl = 'postgresql://db.prisma.io/postgres?schema=staging&sslmode=require';
  const simulated = {
    ...preview,
    STAGING_SIMULATION: 'synthetic',
    STAGING_DATABASE_HOSTS: 'db.prisma.io',
    DATABASE_URL: temporaryUrl,
    DIRECT_URL: temporaryUrl,
    GUARD_ENABLED: 'false',
    RESEND_API_KEY: '',
    EMAIL_FROM: '',
    OPENAI_API_KEY: '',
    STAGING_TESTERS: 'tester@example.invalid',
    SAFETY_ALERT_EMAILS: 'alerts@example.invalid',
  };
  assert.deepEqual(check(simulated, true), []);
  assert.ok(check(simulated).length);
  const inbox = { ...simulated, STAGING_SIMULATION: 'inbox', OPENAI_API_KEY: key(),
    OPENAI_BASE_URL: 'https://api.groq.com/openai/v1', GUARD_ENABLED: 'true' };
  assert.deepEqual(check(inbox, true), []);
  for (const change of [{ VERCEL_ENV: 'production' }, { RESEND_API_KEY: key() },
    { OPENAI_API_KEY: '' }, { GUARD_ENABLED: 'false' }, { GUARD_BASE_URL: ok.APP_URL },
    { STAGING_TESTERS: 'test@demo-host.com' }, { OPENAI_BASE_URL: ok.APP_URL }])
    assert.ok(check({ ...inbox, ...change }, true).length);
  for (const change of [
    { VERCEL_ENV: 'production' },
    { VERCEL_PROJECT_ID: 'wrong' },
    { STAGING_SIMULATION: '' },
    { RESEND_API_KEY: key() },
    { EMAIL_FROM: ok.EMAIL_FROM },
    { OPENAI_API_KEY: key() },
    { STAGING_TESTERS: 'tester@demo-host.com' },
    { DIRECT_URL: url },
    { ADMIN_TOKEN: key() },
  ])
    assert.ok(check({ ...simulated, ...change }, true).length);
  const production = { VERCEL_ENV: 'production', VERCEL_PROJECT_ID: previewProjectId,
    APP_URL: 'https://idea-committer.vercel.app' };
  assert.equal(applicationOrigin(production), 'https://www.offpaper.site');
  assert.equal(applicationOrigin({ ...production, VERCEL_PROJECT_ID: 'another-project' }), production.APP_URL);
  assert.equal(applicationOrigin(preview), 'https://' + preview.VERCEL_URL);
  for (const changed of [
    { VERCEL_PROJECT_ID: 'another-project' },
    { VERCEL_URL: '' },
    { VERCEL_ENV: 'production' },
    { VERCEL_URL: preview.VERCEL_PROJECT_PRODUCTION_URL },
    { VERCEL_URL: preview.VERCEL_URL + '.example.org' },
    { VERCEL_PROJECT_PRODUCTION_URL: preview.VERCEL_URL },
  ]) {
    const invalid = { ...preview, ...changed };
    assert.ok(check(invalid, true).length);
    assert.ok(!stageDatabaseOK(invalid));
  }
  assert.ok(check(privateEnv).length);
  assert.ok(check(ok, true).length);
  for (const update of [
    { VERCEL_ENV: 'production' },
    { APP_URL: 'http://localhost:3000' },
    { ADMIN_TOKEN: key() },
    { APP_URL: 'https://idea-committer.vercel.app' },
    { STAGING_ACCESS_KEY: ok.CRON_SECRET },
    { STAGING_ACCESS_KEY: '' },
    { STAGING_TESTERS: '*' },
    { SAFETY_ALERT_EMAILS: 'test@example.invalid' },
    { DATABASE_URL: db },
    { DIRECT_URL: url + '&schema=public' },
    { STAGING_DATABASE_HOSTS: 'wrong.demo-host.com' },
    { NEXT_PUBLIC_STAGING_ACCESS_KEY: key() },
    { IDEA_LOCAL_CAPTURE_MAIL: '1' },
    { NEXT_PUBLIC_SENTRY_DSN: 'enabled' },
  ])
    assert.ok(check({ ...privateEnv, ...update }, true).length);
  console.log('PASS production and private staging configuration checks with generated fixtures');
}

const args = process.argv.slice(2);
if (args.length === 1 && args[0] === '--self-test') selfTest();
else if (args.length === 1 && ['--env', '--local-files', '--staging', '--hosted'].includes(args[0])) {
  const fromFiles = args[0] === '--local-files';
  const env = fromFiles ? Object.create(null) : process.env;
  if (fromFiles) {
    for (const name of ['.env', '.env.local']) {
      const file = new URL('../' + name, import.meta.url);
      if (existsSync(file)) Object.assign(env, parseEnv(readFileSync(file, 'utf8')));
    }
  }
  const staging = args[0] === '--staging' || (args[0] === '--hosted' && env.VERCEL_ENV !== 'production');
  const issues = check(env, staging);
  console.log(
    fromFiles ? 'Local file snapshot only, without variable expansion' : 'Process environment only',
  );
  for (const issue of issues) console.log('BLOCK  ' + issue);
  console.log(
    issues.length +
      ' configuration blockers. Provider behavior and deployment settings still require independent verification.',
  );
  if (issues.length) process.exitCode = 1;
} else {
  console.log('Choose --self-test, --local-files, --staging or --env');
  process.exitCode = 2;
}
