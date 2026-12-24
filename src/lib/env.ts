/**
 * Environment access with one rule: anything that would let us silently ship a
 * broken build throws at import time; anything optional degrades to a
 * documented fallback so the check-in loop keeps running when a vendor is down.
 */

import { strongSecret, isHostedOrigin, isLoopback } from './release-policy.mjs';
import { applicationOrigin, privateStage } from './staging-policy.mjs';

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    // Next collects env during build; only fail hard at runtime.
    if (process.env.NEXT_PHASE === 'phase-production-build') return '';
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function optional(name: string, fallback = ''): string {
  return process.env[name] || fallback;
}

export const env = {
  get appUrl() {
    const value = applicationOrigin(process.env) ?? 'http://localhost:3000';
    if (!value) throw new Error('Unexpected Preview project or origin');
    const local = !process.env.VERCEL && isLoopback(value) && isLoopback(process.env.DATABASE_URL);
    if (
      process.env.NODE_ENV === 'production' &&
      process.env.NEXT_PHASE !== 'phase-production-build' &&
      !local &&
      !isHostedOrigin(value)
    ) {
      throw new Error('Configure a canonical HTTPS APP_URL');
    }
    return value.replace(/\/$/, '');
  },
  get appSecret() {
    const value = required('APP_SECRET');
    if (
      process.env.NODE_ENV === 'production' &&
      process.env.NEXT_PHASE !== 'phase-production-build' &&
      !strongSecret(value)
    ) {
      throw new Error('Configure a strong APP_SECRET');
    }
    return value;
  },
  get databaseUrl() {
    return required('DATABASE_URL');
  },

  // Email
  get resendApiKey() {
    return optional('RESEND_API_KEY');
  },
  get emailFrom() {
    return optional('EMAIL_FROM', 'Off Paper <checkin@localhost>');
  },
  get emailReplyToDomain() {
    return optional('EMAIL_REPLY_TO_DOMAIN');
  },
  /**
   * Where replies land when a message has no machine-readable reply address of
   * its own. The From address must belong to a domain the provider has
   * verified, which rules out a personal mailbox on a free provider - this is
   * how a human still receives the answer.
   */
  get emailReplyTo() {
    return optional('EMAIL_REPLY_TO');
  },
  get resendWebhookSecret() {
    return optional('RESEND_WEBHOOK_SECRET');
  },

  // OpenAI
  get openaiApiKey() {
    return optional('OPENAI_API_KEY');
  },
  /**
   * Point at any OpenAI-compatible provider. Blank means real OpenAI.
   * Gemini, Groq, Mistral, OpenRouter and Ollama all expose one of these.
   */
  get openaiBaseUrl() {
    return optional('OPENAI_BASE_URL');
  },
  /**
   * Moderation is an OpenAI-only endpoint and is free of charge there, so it
   * can run on a separate key even when generation is pointed elsewhere.
   * Unset means the keyword fallback in lib/moderation.ts carries the load.
   */
  get moderationApiKey() {
    return optional('OPENAI_MODERATION_KEY');
  },
  /**
   * Llama Guard, the free moderation path. Any OpenAI-compatible host that
   * serves a Llama Guard model works; Groq's free tier is the default target.
   * Falls back to the main key when only the base URL is set.
   */
  get guardApiKey() {
    return optional('GUARD_API_KEY') || optional('OPENAI_API_KEY');
  },
  get guardBaseUrl() {
    return optional('GUARD_BASE_URL') || optional('OPENAI_BASE_URL');
  },
  /**
   * Applies to every generative call. Ignored by non-reasoning models.
   */
  get reasoningEffort(): 'low' | 'medium' | 'high' {
    const value = optional('LLM_REASONING_EFFORT', 'low');
    return value === 'medium' || value === 'high' ? value : 'low';
  },
  /**
   * Pause between plan-expansion batches.
   *
   * Free tiers meter tokens per minute and count RESERVED output, not output
   * actually used. One expansion batch reserves its 3,200-token budget plus
   * the 2,000-token reasoning headroom, and sends roughly 1,400 tokens of
   * prompt with it - about 6,600 against Groq's 8,000-per-minute allowance.
   * That is one batch per minute, not three.
   *
   * At 20s this was measured failing every time: three retries, 78 seconds,
   * still 429, and every task in the batch written as a stub. The gap has to
   * clear the rolling window rather than merely be polite. Set to 0 on a paid
   * tier, where none of this applies.
   */
  get planBatchDelayMs() {
    const value = Number(optional('PLAN_BATCH_DELAY_MS', '58000'));
    return Number.isFinite(value) && value >= 0 ? value : 58_000;
  },
  /**
   * Gap between the three research passes. Each is a large request, and a
   * per-minute token budget is a rolling window rather than a bucket that
   * refills on a schedule, so the pause has to clear a full minute for the
   * previous pass to age out. This is a once-a-day job; the wall clock does
   * not matter.
   */
  get researchPassDelayMs() {
    const value = Number(optional('RESEARCH_PASS_DELAY_MS', '65000'));
    return Number.isFinite(value) && value >= 0 ? value : 65_000;
  },
  get guardModel() {
    return optional('GUARD_MODEL', 'openai/gpt-oss-safeguard-20b');
  },
  /** Explicitly disable the guard path, e.g. when OpenAI moderation is live. */
  get guardEnabled() {
    return process.env.GUARD_ENABLED !== 'false';
  },
  get scoringModel() {
    return optional('OPENAI_SCORING_MODEL', 'gpt-4o-mini');
  },
  get coachModel() {
    return optional('OPENAI_COACH_MODEL', 'gpt-4o-mini');
  },
  get summaryModel() {
    return optional('OPENAI_SUMMARY_MODEL', 'gpt-4o');
  },

  // Ops
  get cronSecret() {
    const key = optional('CRON_SECRET');
    return strongSecret(key) && key !== process.env.APP_SECRET && key !== process.env.ADMIN_TOKEN
      ? key
      : '';
  },
  get adminToken() {
    if (privateStage(process.env)) return '';
    const key = optional('ADMIN_TOKEN');
    return strongSecret(key) && key !== process.env.APP_SECRET && key !== process.env.CRON_SECRET
      ? key
      : '';
  },
  get safetyAlertEmails() {
    return optional('SAFETY_ALERT_EMAILS')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  },

  // ---- Third-party measurement (all free tiers, all optional) -------------
  // Every one of these is inert when its variable is unset, so a fresh clone
  // runs with no external accounts at all.
  get gaMeasurementId() {
    return optional('NEXT_PUBLIC_GA_MEASUREMENT_ID');
  },
  get sentryDsn() {
    return optional('NEXT_PUBLIC_SENTRY_DSN');
  },
  get googleSiteVerification() {
    return optional('GOOGLE_SITE_VERIFICATION');
  },
  get releaseTag() {
    return optional('VERCEL_GIT_COMMIT_SHA', 'dev').slice(0, 12);
  },

  get l3Enabled() {
    return process.env.NEXT_PUBLIC_L3_ENABLED === 'true';
  },
  get isProd() {
    return process.env.NODE_ENV === 'production';
  },
};

export const SPRINT_LENGTH_DAYS = 30;
