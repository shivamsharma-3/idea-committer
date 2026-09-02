import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

/**
 * Deterministic proof checking.
 *
 * Every proof used to go to a model. That is expensive, slow, and - worst -
 * arguable: "the reviewer thinks you did not do it" is a support ticket and a
 * grievance, where "your URL returns 404" is a fact. It also does not scale on
 * the budget this runs on. One review is roughly two thousand tokens against a
 * daily allowance of two hundred thousand shared with plan generation, so
 * model-reviewed proof alone caps the product at a few dozen daily users.
 *
 * So the planner now emits machine-runnable assertions alongside each
 * deliverable, and those run first. The model is the fallback, not the
 * mechanism.
 *
 * THREE OUTCOMES, NOT TWO. This is the load-bearing design decision. A check
 * that cannot decide returns `inconclusive` and the proof falls through to the
 * model, because a wrong rejection of real work is far more damaging than an
 * unanswered question. Everything here fails open.
 *
 * What deliberately is NOT offered:
 *
 *   "Is there a call to action?"  Not decidable. "A link whose text contains
 *                                 X" is, so that is what exists.
 *   "Was it created after the    Not knowable from a URL. It IS knowable for
 *    sprint began?"              a GitHub repository, so it is offered there
 *                                and nowhere else.
 *
 * Offering a check that quietly guesses would be worse than offering none: it
 * would put a confident wrong answer in front of someone who did the work.
 */

// ---------------------------------------------------------------------------
// The vocabulary
// ---------------------------------------------------------------------------

export type Check =
  /** The URL answers with a success status. */
  | { type: 'url_resolves' }
  /** Visible text on the page contains this, case-insensitively. */
  | { type: 'text_present'; value: string }
  /** The raw HTML matches this substring. For markup, not prose. */
  | { type: 'html_contains'; value: string }
  /** A form, or an email input, exists on the page. */
  | { type: 'form_present' }
  /** A link whose href contains this fragment exists. */
  | { type: 'link_present'; value: string }
  /** An <img> exists, optionally with this in its src. */
  | { type: 'image_present'; value?: string }
  /** A public GitHub repository exists at owner/repo. */
  | { type: 'github_repo'; value: string }
  /** That repository has been pushed to since the sprint started. */
  | { type: 'github_pushed_since'; value: string }
  /** Written proof of at least this many words. Needs no network. */
  | { type: 'min_words'; count: number };

export type CheckOutcome = 'pass' | 'fail' | 'inconclusive';

export type CheckResult = {
  check: Check;
  outcome: CheckOutcome;
  /** Shown to the user, so it has to say what would satisfy it. */
  detail: string;
};

export type Verification = {
  /** 'verified' and 'rejected' are decided. 'undecided' means ask the model. */
  verdict: 'verified' | 'rejected' | 'undecided';
  results: CheckResult[];
  /** The one-line reason, ready to show. */
  summary: string;
};

// ---------------------------------------------------------------------------
// Fetching, safely
// ---------------------------------------------------------------------------

const FETCH_TIMEOUT_MS = 10_000;
const MAX_BYTES = 1_500_000;
const MAX_REDIRECTS = 3;

/**
 * Blocks the ranges that make server-side fetching of user-supplied URLs
 * dangerous: loopback, private networks, link-local - which on every major
 * cloud includes the 169.254.169.254 metadata endpoint that hands out
 * credentials - carrier-grade NAT, and unique local IPv6.
 */
function isForbiddenAddress(address: string): boolean {
  if (address.includes(':')) {
    const v6 = address.toLowerCase();
    if (v6 === '::1' || v6 === '::') return true;
    if (v6.startsWith('fe80') || v6.startsWith('fc') || v6.startsWith('fd')) return true;
    // IPv4-mapped, e.g. ::ffff:127.0.0.1
    const mapped = v6.match(/::ffff:(\d+\.\d+\.\d+\.\d+)/);
    if (mapped?.[1]) return isForbiddenAddress(mapped[1]);
    return false;
  }

  const parts = address.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n))) return true;
  const [a, b] = parts as [number, number, number, number];

  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // link-local + cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // carrier-grade NAT
  if (a >= 224) return true; // multicast and reserved
  return false;
}

async function assertPublic(hostname: string): Promise<void> {
  const host = hostname.replace(/^\[|\]$/g, '');

  if (isIP(host)) {
    if (isForbiddenAddress(host)) throw new Error('address is not public');
    return;
  }

  const addresses = await lookup(host, { all: true });
  if (addresses.length === 0) throw new Error('host does not resolve');
  // Every address, not just the first: a hostname that resolves to one public
  // and one private address is the standard way this control is bypassed.
  for (const { address } of addresses) {
    if (isForbiddenAddress(address)) throw new Error('address is not public');
  }
}

export type Fetched = {
  status: number;
  html: string;
  /** Visible text, with script, style and tags removed. */
  text: string;
  finalUrl: string;
};

/**
 * Fetches a page for inspection. Redirects are followed by hand so that every
 * hop is re-checked - a public URL that redirects to 127.0.0.1 is exactly the
 * attack the address check exists to stop.
 */
export async function fetchForCheck(rawUrl: string): Promise<Fetched | null> {
  let current = rawUrl;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    let url: URL;
    try {
      url = new URL(current);
    } catch {
      return null;
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;

    try {
      await assertPublic(url.hostname);
    } catch {
      return null;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
      const response = await fetch(url, {
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          // Identify honestly. Some hosts block unknown agents, and a proof
          // check that fails because of that must not read as a missing page.
          'User-Agent': 'IdeaCommitter-ProofCheck/1.0 (+https://idea-committer.vercel.app)',
          Accept: 'text/html,application/xhtml+xml,*/*',
        },
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) return { status: response.status, html: '', text: '', finalUrl: url.href };
        current = new URL(location, url).href;
        continue;
      }

      const reader = response.body?.getReader();
      let html = '';
      if (reader) {
        const decoder = new TextDecoder();
        let received = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          received += value.byteLength;
          html += decoder.decode(value, { stream: true });
          if (received >= MAX_BYTES) {
            await reader.cancel();
            break;
          }
        }
      }

      return { status: response.status, html, text: visibleText(html), finalUrl: url.href };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  return null;
}

/** Strips scripts, styles and tags. Crude on purpose; it only feeds substring tests. */
function visibleText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Whether a page looks like a client-rendered shell.
 *
 * A React or Vue app serves almost no text and a pile of scripts; its content
 * appears only after JavaScript runs, which nothing here does. Text checks
 * against such a page would fail on work that is perfectly real, so they are
 * reported as inconclusive and handed to the model instead.
 */
function looksClientRendered(fetched: Fetched): boolean {
  const scripts = (fetched.html.match(/<script/gi) ?? []).length;
  return fetched.text.length < 220 && scripts > 0;
}

// ---------------------------------------------------------------------------
// Running the checks
// ---------------------------------------------------------------------------

const GITHUB_REPO = /^[\w.-]+\/[\w.-]+$/;

async function runOne(
  check: Check,
  context: { url: string | null; page: Fetched | null; text: string },
): Promise<CheckResult> {
  const { url, page } = context;

  const needsPage = check.type !== 'min_words' && !check.type.startsWith('github_');
  if (needsPage && !url) {
    return { check, outcome: 'inconclusive', detail: 'No link was submitted, so this could not be checked.' };
  }
  if (needsPage && !page) {
    return {
      check,
      outcome: 'inconclusive',
      detail: 'That link could not be reached from our side. It may be private, or blocking automated requests.',
    };
  }

  switch (check.type) {
    case 'url_resolves': {
      const ok = page!.status >= 200 && page!.status < 300;
      return {
        check,
        outcome: ok ? 'pass' : 'fail',
        detail: ok ? `The page is live (HTTP ${page!.status}).` : `The page returned HTTP ${page!.status}.`,
      };
    }

    case 'text_present': {
      const found = page!.text.toLowerCase().includes(check.value.toLowerCase());
      if (found) return { check, outcome: 'pass', detail: `Found "${check.value}" on the page.` };
      if (looksClientRendered(page!)) {
        return {
          check,
          outcome: 'inconclusive',
          detail: 'The page renders its content in the browser, so its text cannot be read from the source.',
        };
      }
      return { check, outcome: 'fail', detail: `Could not find "${check.value}" anywhere on the page.` };
    }

    case 'html_contains': {
      const found = page!.html.toLowerCase().includes(check.value.toLowerCase());
      return {
        check,
        outcome: found ? 'pass' : looksClientRendered(page!) ? 'inconclusive' : 'fail',
        detail: found ? `The page contains ${check.value}.` : `The page does not contain ${check.value}.`,
      };
    }

    case 'form_present': {
      const html = page!.html.toLowerCase();
      const found = /<form[\s>]/.test(html) || /<input[^>]+type=["']?email/.test(html);
      return {
        check,
        outcome: found ? 'pass' : looksClientRendered(page!) ? 'inconclusive' : 'fail',
        detail: found ? 'A form is present on the page.' : 'No form or email input was found on the page.',
      };
    }

    case 'link_present': {
      const pattern = new RegExp(`<a[^>]+href=["'][^"']*${escapeRegExp(check.value)}`, 'i');
      const found = pattern.test(page!.html);
      return {
        check,
        outcome: found ? 'pass' : looksClientRendered(page!) ? 'inconclusive' : 'fail',
        detail: found
          ? `A link to ${check.value} is present.`
          : `No link pointing at ${check.value} was found.`,
      };
    }

    case 'image_present': {
      const html = page!.html;
      const found = check.value
        ? new RegExp(`<img[^>]+src=["'][^"']*${escapeRegExp(check.value)}`, 'i').test(html)
        : /<img[\s>]/i.test(html);
      return {
        check,
        outcome: found ? 'pass' : looksClientRendered(page!) ? 'inconclusive' : 'fail',
        detail: found ? 'An image is present on the page.' : 'No image was found on the page.',
      };
    }

    /*
     * GitHub, unauthenticated, is sixty requests an hour PER IP - and on a
     * serverless host that IP is shared by every user. So this check is the
     * least reliable in the set and will go inconclusive under any real load.
     *
     * That is survivable precisely because inconclusive falls through to the
     * model rather than rejecting, but it is the first thing to give a token
     * to if repositories become a common deliverable.
     */
    case 'github_repo':
    case 'github_pushed_since': {
      const repo = check.type === 'github_repo' ? check.value : repoFromUrl(url) ?? '';
      if (!GITHUB_REPO.test(repo)) {
        return { check, outcome: 'inconclusive', detail: 'No GitHub repository could be identified.' };
      }

      let data: { pushed_at?: string } | null = null;
      try {
        const response = await fetch(`https://api.github.com/repos/${repo}`, {
          headers: { Accept: 'application/vnd.github+json' },
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
        if (response.status === 404) {
          return { check, outcome: 'fail', detail: `No public repository at ${repo}.` };
        }
        if (!response.ok) {
          return { check, outcome: 'inconclusive', detail: 'GitHub did not answer, so this was not checked.' };
        }
        data = (await response.json()) as { pushed_at?: string };
      } catch {
        return { check, outcome: 'inconclusive', detail: 'GitHub could not be reached.' };
      }

      if (check.type === 'github_repo') {
        return { check, outcome: 'pass', detail: `The repository ${repo} exists and is public.` };
      }

      const pushed = data.pushed_at ? Date.parse(data.pushed_at) : NaN;
      const since = Date.parse(check.value);
      if (Number.isNaN(pushed) || Number.isNaN(since)) {
        return { check, outcome: 'inconclusive', detail: 'The repository has no readable push date.' };
      }
      const ok = pushed >= since;
      return {
        check,
        outcome: ok ? 'pass' : 'fail',
        detail: ok
          ? 'The repository has been pushed to during this sprint.'
          : 'The repository has not been pushed to since this sprint started.',
      };
    }

    case 'min_words': {
      const words = context.text.trim().split(/\s+/).filter(Boolean).length;
      const ok = words >= check.count;
      return {
        check,
        outcome: ok ? 'pass' : 'fail',
        detail: ok
          ? `${words} words written.`
          : `${words} words, and this day asks for at least ${check.count}.`,
      };
    }

    default:
      return { check, outcome: 'inconclusive', detail: 'Unknown check.' };
  }
}

function repoFromUrl(url: string | null): string | null {
  if (!url) return null;
  const match = url.match(/github\.com\/([\w.-]+\/[\w.-]+)/i);
  return match?.[1]?.replace(/\.git$/, '') ?? null;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Runs a day's checks against a submission.
 *
 * The page is fetched once and shared, so ten assertions about one URL cost
 * one request.
 */
export async function verifyProof(
  checks: Check[],
  submission: { url: string | null; text: string },
): Promise<Verification> {
  if (checks.length === 0) {
    return { verdict: 'undecided', results: [], summary: 'Nothing here could be checked automatically.' };
  }

  const wantsPage = checks.some(
    (check) => check.type !== 'min_words' && !check.type.startsWith('github_'),
  );
  const page = wantsPage && submission.url ? await fetchForCheck(submission.url) : null;

  const results: CheckResult[] = [];
  for (const check of checks) {
    results.push(await runOne(check, { url: submission.url, page, text: submission.text }));
  }

  const failed = results.filter((r) => r.outcome === 'fail');
  const unsure = results.filter((r) => r.outcome === 'inconclusive');

  if (failed.length > 0) {
    return {
      verdict: 'rejected',
      results,
      // The first failure is the one to lead with; a list of five is a wall.
      summary: failed[0]!.detail,
    };
  }

  if (unsure.length > 0) {
    return {
      verdict: 'undecided',
      results,
      summary: unsure[0]!.detail,
    };
  }

  return {
    verdict: 'verified',
    results,
    summary:
      results.length === 1
        ? results[0]!.detail
        : `All ${results.length} checks passed against the link you submitted.`,
  };
}

/** Parses whatever the planner produced, dropping anything unrecognised. */
export function readChecks(value: unknown): Check[] {
  if (!Array.isArray(value)) return [];
  const checks: Check[] = [];

  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as { type?: unknown; value?: unknown; count?: unknown };
    const type = typeof item.type === 'string' ? item.type : '';
    const text = typeof item.value === 'string' ? item.value.trim() : '';

    switch (type) {
      case 'url_resolves':
      case 'form_present':
        checks.push({ type });
        break;
      case 'text_present':
      case 'html_contains':
      case 'link_present':
      case 'github_repo':
      case 'github_pushed_since':
        if (text) checks.push({ type, value: text } as Check);
        break;
      case 'image_present':
        checks.push(text ? { type, value: text } : { type });
        break;
      case 'min_words': {
        const count = Number(item.count);
        if (Number.isFinite(count) && count > 0) checks.push({ type, count: Math.round(count) });
        break;
      }
      default:
        break;
    }
  }

  // A sane ceiling. The planner occasionally enumerates; ten assertions about
  // one page is already more than anyone needs to read after a rejection.
  return checks.slice(0, 8);
}

/**
 * A check in plain words, for showing BEFORE anything is submitted.
 *
 * Checks that only appear in a rejection are a trap: the person finds out the
 * bar by failing it. Stating them up front is the same principle the
 * deliverable already follows - say what done looks like, then hold to exactly
 * that and nothing more.
 */
export function describeCheck(check: Check): string {
  switch (check.type) {
    case 'url_resolves':
      return 'the link is live';
    case 'text_present':
      return `the page contains "${check.value}"`;
    case 'html_contains':
      return `the page includes ${check.value}`;
    case 'form_present':
      return 'the page has a form';
    case 'link_present':
      return `the page links to ${check.value}`;
    case 'image_present':
      return check.value ? `the page shows ${check.value}` : 'the page has an image';
    case 'github_repo':
      return `${check.value} exists and is public`;
    case 'github_pushed_since':
      return 'the repository has been pushed to during this sprint';
    case 'min_words':
      return `at least ${check.count} words`;
    default:
      return 'checked automatically';
  }
}
