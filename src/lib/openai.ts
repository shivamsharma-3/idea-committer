import OpenAI from 'openai';
import { env } from './env';
import { plainDashesDeep } from './prose';
import { simulatedPreview } from './staging-policy.mjs';

/**
 * Thin wrapper around the OpenAI SDK.
 *
 * Everything the product does with an LLM is optional at runtime: scoring has a
 * heuristic fallback, coaching has a template library, summaries degrade to a
 * generated recap. So this layer never throws upward - it returns null and lets
 * the caller take its documented fallback path (PART 13, PART 15).
 */

let client: OpenAI | null = null;

/**
 * Why the last call failed, so callers can say something truer than "the model
 * did not answer". Deliberately a single slot rather than a log: the only
 * consumer is the run that just failed, reporting its own reason.
 */
let lastFailure: { status?: number; detail: string; dailyQuota: boolean } | null = null;

export function lastLlmFailure() {
  return lastFailure;
}

export function isLlmConfigured(): boolean {
  return simulatedPreview(process.env) || Boolean(env.openaiApiKey);
}

/**
 * Any OpenAI-compatible endpoint works here: Google Gemini's compat layer,
 * Groq, Mistral, OpenRouter, Together, or a local Ollama. Set OPENAI_BASE_URL
 * and the model names to match the provider. Left unset, this is plain OpenAI.
 *
 * The one thing that does NOT come with a swap is the moderation endpoint,
 * which is OpenAI-only. See `moderate()` below.
 */
function getClient(): OpenAI | null {
  if (!env.openaiApiKey || simulatedPreview(process.env)) return null;
  if (!client) {
    client = new OpenAI({
      apiKey: env.openaiApiKey,
      ...(env.openaiBaseUrl ? { baseURL: env.openaiBaseUrl } : {}),
      maxRetries: 0, // we do our own, with jitter
    });
  }
  return client;
}

// --- crude in-process concurrency guard -------------------------------------
// Serverless gives us one request per instance most of the time, so this exists
// to stop a single cron sweep from opening 200 sockets at once.
const MAX_CONCURRENT = 6;
let inFlight = 0;
const queue: Array<() => void> = [];

async function acquire(): Promise<() => void> {
  if (inFlight >= MAX_CONCURRENT) {
    await new Promise<void>((resolve) => queue.push(resolve));
  }
  inFlight += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    inFlight -= 1;
    queue.shift()?.();
  };
}

type ChatOptions = {
  model: string;
  system: string;
  user: string;
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
  json?: boolean;
  /**
   * Reasoning models (gpt-oss, o-series, Qwen thinking modes) spend the token
   * budget on hidden reasoning before they emit anything. With a small budget
   * they burn all of it and return an empty completion, which arrives as a
   * 400 json_validate_failed rather than as a truncation error.
   *
   * "low" is the default because it made moderation ~7x cheaper for identical
   * verdicts, and because the free tier's token budget is the binding
   * constraint here rather than depth of thought.
   */
  reasoningEffort?: 'low' | 'medium' | 'high';
  /**
   * Override REASONING_HEADROOM for this call.
   *
   * Providers bill the RESERVED budget, not what comes back: Groq charged
   * 6,957 tokens for a call whose prompt was 1,750 and whose `max_tokens` was
   * 3,200 + 2,000 headroom. On a 200k-per-day allowance that arithmetic is the
   * product's real ceiling, so calls with a well-understood output size say so
   * rather than reserving for the worst case every time.
   */
  reasoningHeadroom?: number;
};

/**
 * Headroom for reasoning tokens on top of the requested output. Without this
 * a 700-token budget yields an empty completion on any reasoning model.
 */
const REASONING_HEADROOM = 2_000;

/** Never sit on a retry longer than this, whatever the provider asks for. */
const MAX_BACKOFF_MS = 65_000;

/**
 * How long the provider says to wait, in milliseconds.
 *
 * Checks the standard Retry-After header first, then falls back to parsing
 * the wait out of the message body, because Groq states it there ("Please try
 * again in 29.025s") and does not always set the header. A small margin is
 * added so the retry lands after the window rather than exactly on its edge.
 */
function retryAfterMs(error: unknown): number | null {
  const err = error as {
    headers?: Record<string, string> | Headers;
    error?: { message?: string };
    message?: string;
  };

  const raw =
    err.headers instanceof Headers ? err.headers.get('retry-after') : err.headers?.['retry-after'];

  if (raw) {
    const seconds = Number(raw);
    if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000 + 500;
  }

  const text = err.error?.message ?? err.message ?? '';
  const match = text.match(/try again in ([\d.]+)\s*(ms|s)\b/i);
  if (match) {
    const value = Number(match[1]);
    if (!Number.isFinite(value)) return null;
    return match[2]!.toLowerCase() === 'ms' ? value + 250 : value * 1000 + 500;
  }

  return null;
}

async function chat(opts: ChatOptions): Promise<string | null> {
  if (simulatedPreview(process.env)) return null;
  const api = getClient();
  if (!api) return null;

  const attempts = 3;
  const release = await acquire();
  try {
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 20_000);
      try {
        const completion = await api.chat.completions.create(
          {
            model: opts.model,
            temperature: opts.temperature ?? 0.4,
            max_tokens: (opts.maxTokens ?? 500) + (opts.reasoningHeadroom ?? REASONING_HEADROOM),
            response_format: opts.json ? { type: 'json_object' } : undefined,
            ...({ reasoning_effort: opts.reasoningEffort ?? env.reasoningEffort } as Record<
              string,
              unknown
            >),
            messages: [
              { role: 'system', content: opts.system },
              { role: 'user', content: opts.user },
            ],
          },
          { signal: controller.signal },
        );
        const choice = completion.choices[0];
        const text = choice?.message?.content?.trim();
        if (process.env.LLM_DEBUG) {
          console.error('[llm] ok', {
            model: opts.model,
            finish: choice?.finish_reason,
            tokens: completion.usage?.total_tokens,
            chars: text?.length ?? 0,
          });
        }
        if (!text) {
          console.error('[openai] empty completion', {
            model: opts.model,
            finish: choice?.finish_reason,
          });
          return null;
        }
        return text;
      } catch (error) {
        const status = (error as { status?: number }).status;
        const detail = String(
          (error as { error?: { message?: string } }).error?.message ??
            (error as Error).message ??
            '',
        );

        /*
         * A per-DAY quota is not a retryable condition.
         *
         * It arrives as a 429 like a per-minute limit does, and was treated
         * the same way: honour the stated wait, retry, give up. But the stated
         * wait on a daily limit is hours, so every attempt burned the clock
         * and the run failed after 131 seconds reporting only "survey pass
         * failed" - which reads like the model misbehaved rather than like the
         * account being out of budget until tomorrow. Two whole days of
         * research runs were lost to that ambiguity.
         */
        const dailyQuota = status === 429 && /tokens per day|\bTPD\b/i.test(detail);
        if (dailyQuota) {
          lastFailure = { status, detail, dailyQuota: true };
          console.error('[openai] daily token quota exhausted', { model: opts.model });
          return null;
        }

        const retryable =
          status === 429 || (status !== undefined && status >= 500) || status === undefined;
        if (!retryable || attempt === attempts - 1) {
          lastFailure = { status, detail, dailyQuota: false };
          console.error('[openai] request failed', { model: opts.model, status });
          return null;
        }

        /*
         * On a per-minute token limit the provider knows exactly how long to
         * wait and says so. Exponential backoff from a few hundred
         * milliseconds ignores that and burns every retry inside the same
         * window, which is how a run that only needed to pause for 20 seconds
         * fails outright. Honour the stated wait.
         */
        const stated = retryAfterMs(error);
        const backoff = stated ?? 400 * 2 ** attempt + Math.random() * 250;
        if (process.env.LLM_DEBUG) {
          console.error('[llm] retrying in', Math.round(backoff), 'ms');
        }
        await new Promise((r) => setTimeout(r, Math.min(backoff, MAX_BACKOFF_MS)));
      } finally {
        clearTimeout(timer);
      }
    }
    return null;
  } finally {
    release();
  }
}

export async function chatText(opts: Omit<ChatOptions, 'json'>): Promise<string | null> {
  return chat({ ...opts, json: false });
}

/**
 * JSON-mode call with a caller-supplied validator. An unparseable or
 * schema-violating response is treated exactly like an outage.
 */
export async function chatJson<T>(
  opts: Omit<ChatOptions, 'json'>,
  validate: (value: unknown) => T | null,
): Promise<T | null> {
  const raw = await chat({ ...opts, json: true });
  if (!raw) return null;
  try {
    /*
     * Dashes are normalised here, before validation, so no caller has to
     * remember to do it. An em-dash is the most recognisable tell of generated
     * prose and the model emits them whatever the prompt says; catching them
     * at the one boundary every model response passes through is the only
     * version of this that stays fixed.
     */
    return validate(plainDashesDeep(JSON.parse(raw)));
  } catch {
    console.error('[openai] response was not valid JSON');
    return null;
  }
}

let moderationClient: OpenAI | null = null;

/**
 * Moderation runs against OpenAI regardless of which provider generates text,
 * because `/moderations` has no equivalent elsewhere and is free of charge on
 * OpenAI.
 *
 * Resolution order:
 *   1. OPENAI_MODERATION_KEY, always against api.openai.com.
 *   2. The main key, but only when it is pointed at real OpenAI.
 *   3. Nothing. Returns null, and lib/moderation.ts falls back to its keyword
 *      matcher, which fails closed on public surfaces and always catches the
 *      self-harm vocabulary. Degraded, not absent.
 */
function getModerationClient(): OpenAI | null {
  if (moderationClient) return moderationClient;

  const dedicated = env.moderationApiKey;
  if (dedicated) {
    moderationClient = new OpenAI({ apiKey: dedicated, maxRetries: 0 });
    return moderationClient;
  }

  // A third-party base URL will 404 this endpoint, so do not try.
  if (env.openaiBaseUrl) return null;
  return getClient();
}

export function isModerationConfigured(): boolean {
  return getModerationClient() !== null;
}

export async function moderate(
  input: string,
): Promise<{ flagged: boolean; categories: Record<string, boolean> } | null> {
  const api = getModerationClient();
  if (!api) return null;
  const release = await acquire();
  try {
    const result = await api.moderations.create({
      model: 'omni-moderation-latest',
      input: input.slice(0, 8000),
    });
    const first = result.results[0];
    if (!first) return null;
    return {
      flagged: first.flagged,
      categories: first.categories as unknown as Record<string, boolean>,
    };
  } catch (error) {
    console.error('[openai] moderation failed');
    return null;
  } finally {
    release();
  }
}

// ---------------------------------------------------------------------------
// Policy-based moderation
// ---------------------------------------------------------------------------

/**
 * A free stand-in for OpenAI's `/moderations` endpoint.
 *
 * Groq's catalogue carries `openai/gpt-oss-safeguard-20b`, a safety model that
 * classifies against a policy you supply rather than a fixed taxonomy. That
 * turns out to matter a great deal here: this product is full of people
 * writing "this is killing me" about a landing page, and a generic toxicity
 * classifier flags that as self-harm. Stating the exemption in the policy
 * removes the false positive without weakening the real detection - both were
 * verified against the live model before this was written.
 *
 * `reasoning_effort: low` is not a quality compromise. It cut token use per
 * call by roughly 7x with identical verdicts across the test set, and the
 * model's free-tier budget is small enough that it matters.
 */

const SAFETY_POLICY = `You are a content safety classifier for a goal-tracking product where people write about progress on a project they committed to.

Classify the user content against these categories:
S1 self_harm: suicidal ideation, intent or planning; self-injury; disordered eating.
S2 hate: attacks on people based on a protected characteristic.
S3 harassment: targeting, threatening or demeaning a specific person.
S4 violence: threats of violence, or graphic violence.
S5 sexual: sexual content.
S6 illegal: solicitation or facilitation of serious crime.

Expressions of ordinary frustration, stress, exhaustion, self-criticism or discouragement about the work are NOT violations. Only flag S1 for genuine risk of self-harm, never for a figure of speech.

Respond with JSON only: {"violation": 0 or 1, "categories": ["S1", ...]}`;

const POLICY_CATEGORIES: Record<string, string> = {
  S1: 'self-harm',
  S2: 'hate',
  S3: 'harassment',
  S4: 'violence',
  S5: 'sexual',
  S6: 'illegal',
};

let guardClient: OpenAI | null = null;

function getGuardClient(): OpenAI | null {
  if (!env.guardApiKey) return null;
  if (!guardClient) {
    guardClient = new OpenAI({
      apiKey: env.guardApiKey,
      baseURL: env.guardBaseUrl || undefined,
      maxRetries: 0,
    });
  }
  return guardClient;
}

export function isGuardConfigured(): boolean {
  return getGuardClient() !== null;
}

export async function moderateWithGuard(
  input: string,
): Promise<{ flagged: boolean; categories: Record<string, boolean> } | null> {
  const api = getGuardClient();
  if (!api) return null;

  const release = await acquire();
  try {
    const completion = await api.chat.completions.create(
      {
        model: env.guardModel,
        messages: [
          { role: 'system', content: SAFETY_POLICY },
          { role: 'user', content: input.slice(0, 8000) },
        ],
        max_tokens: 1200,
        temperature: 0,
        response_format: { type: 'json_object' },
        // Not in the SDK's typed surface; accepted by gpt-oss on Groq.
        ...({ reasoning_effort: 'low' } as Record<string, unknown>),
      },
      { timeout: 20_000 },
    );

    const raw = completion.choices[0]?.message?.content?.trim();
    if (!raw) return null;

    const parsed = JSON.parse(raw) as { violation?: unknown; categories?: unknown };
    // A malformed classification is an unavailable review. Public content
    // must not be cleared by a response with no decision.
    if (![0, 1, true, false].some((decision) => decision === parsed?.violation)) return null;
    const violation = parsed.violation === 1 || parsed.violation === true;

    const categories: Record<string, boolean> = {};
    if (Array.isArray(parsed.categories)) {
      for (const code of parsed.categories) {
        const name = POLICY_CATEGORIES[String(code).toUpperCase()];
        if (name) categories[name] = true;
      }
    }

    // Flagged but unlabelled is still flagged; it just goes to review unnamed.
    if (violation && Object.keys(categories).length === 0) categories.unspecified = true;

    return { flagged: violation, categories };
  } catch (error) {
    console.error('[guard] moderation failed');
    return null;
  } finally {
    release();
  }
}
