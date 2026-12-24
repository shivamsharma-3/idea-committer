import { lookup } from 'node:dns/promises';
import { privateStage } from './staging-policy.mjs';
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
  /** A file exists in the repository's default branch, at this path. */
  | { type: 'github_file'; value: string }
  /** At least `count` commits landed on or after `value` (an ISO date). */
  | { type: 'github_commits_since'; value: string; count?: number }
  /** A video URL resolves to a real, publicly viewable video. */
  | { type: 'video_public' }
  /** That video runs at least this many seconds. */
  | { type: 'video_min_seconds'; count: number }
  /** The page or video declares a publication date on or after this one. */
  | { type: 'published_since'; value: string }
  /** A heading with this text exists, in the page or in the submitted text. */
  | { type: 'section_present'; value: string }
  /** Written proof of at least this many words. Needs no network. */
  | { type: 'min_words'; count: number }
  /*
   * ---- Distribution ------------------------------------------------------
   *
   * Acquisition work is mostly NOT machine-checkable, and these exist to cover
   * the part that is rather than to pretend the rest is. A list of prospects
   * can be checked - the URLs are distinct, they resolve, they are on the site
   * claimed. A public comment can be checked - it is there and it contains
   * what you said. A DM cannot be checked by anybody but the two people in it,
   * and the day page says so rather than inventing a test.
   */
  /** At least this many DISTINCT urls in the submission. */
  | { type: 'min_urls'; count: number }
  /** At least this many of those urls are on the named host. */
  | { type: 'urls_on_host'; value: string; count?: number };

/**
 * Which family of checks a day's deliverable belongs to.
 *
 * The families are not strictness levels - a repo day is not held to a higher
 * standard than a video day. They decide WHICH question is being asked, which
 * is a different axis entirely from how hard the answer is marked. Mixing the
 * two is what produced a single `url_resolves` check standing in for
 * "published a demo video".
 */
export type ProofFamily = 'REPO' | 'URL' | 'VIDEO' | 'DOCUMENT' | 'HUMAN';

/** The checks each family is allowed to use, for prompting and for validation. */
export const FAMILY_CHECKS: Record<ProofFamily, Check['type'][]> = {
  REPO: ['github_repo', 'github_pushed_since', 'github_file', 'github_commits_since'],
  URL: ['url_resolves', 'text_present', 'html_contains', 'form_present', 'link_present', 'image_present', 'published_since'],
  VIDEO: ['video_public', 'video_min_seconds', 'published_since'],
  DOCUMENT: ['min_words', 'section_present', 'text_present', 'url_resolves'],
  HUMAN: [],
};

export const FAMILY_LABEL: Record<ProofFamily, string> = {
  REPO: 'Code',
  URL: 'Something live on the web',
  VIDEO: 'A published video',
  DOCUMENT: 'A written document',
  HUMAN: 'Read by your coach',
};

/** What to ask for, in the submission box, per family. */
export const FAMILY_PROMPT: Record<ProofFamily, string> = {
  REPO: 'Paste the repository URL.',
  URL: 'Paste the live URL.',
  VIDEO: 'Paste the video URL.',
  DOCUMENT: 'Paste the document, or a link to it.',
  HUMAN: 'Describe what you did, and link anything that shows it.',
};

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
  title?: string;
};

function cleanTitle(raw: string): string {
  return raw
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;|&#x27;/g, "'")
    .replace(/\s*-\s*Google (?:Docs|Sheets|Slides|Drive)$/i, '')
    .trim();
}

function extractTitle(html: string): string | undefined {
  const ogMatch =
    html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1] ??
    html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i)?.[1];
  if (ogMatch) return cleanTitle(ogMatch);

  const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  if (titleMatch?.[1]) return cleanTitle(titleMatch[1]);

  return undefined;
}

/**
 * Google Docs, Sheets, and Slides serve interactive client-rendered web apps
 * without rendered text in the server HTML. But viewable documents have direct
 * export endpoints that return the document's structured HTML or CSV.
 */
async function fetchGoogleWorkspaceDoc(rawUrl: string): Promise<Fetched | null> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  if (host !== 'docs.google.com') return null;

  const docMatch = url.pathname.match(/\/document\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]+)/i);
  const sheetMatch = url.pathname.match(/\/spreadsheets\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]+)/i);
  const presMatch = url.pathname.match(/\/presentation\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]+)/i);

  if (!docMatch && !sheetMatch && !presMatch) return null;

  const tryFetchExport = async (exportUrl: string): Promise<Fetched | null> => {
    try {
      await assertPublic('docs.google.com');
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
      try {
        const response = await fetch(exportUrl, {
          headers: {
            'User-Agent': 'IdeaCommitter-ProofCheck/1.0 (+https://idea-committer.vercel.app)',
            Accept: 'text/html,application/xhtml+xml,text/plain,*/*',
          },
          signal: controller.signal,
        });
        if (response.status === 200) {
          const html = await response.text();
          if (html.length > 0) {
            return {
              status: 200,
              html,
              text: visibleText(html),
              finalUrl: rawUrl,
              title: extractTitle(html),
            };
          }
        }
      } finally {
        clearTimeout(timer);
      }
    } catch {
      // Fall through
    }
    return null;
  };

  if (docMatch) {
    const docId = docMatch[1]!;
    const direct = await tryFetchExport(`https://docs.google.com/document/d/${docId}/export?format=html`);
    if (direct) return direct;

    // Resolve common typographical / font confusions in Google Doc IDs:
    // uppercase 'I' vs lowercase 'l', digit '1' vs 'l'
    const candidates = new Set<string>();
    if (docId.includes('I')) candidates.add(docId.replace(/I/g, 'l'));
    if (docId.includes('l')) candidates.add(docId.replace(/l/g, 'I'));
    if (docId.includes('1')) candidates.add(docId.replace(/1/g, 'l'));

    for (const cand of candidates) {
      const recovered = await tryFetchExport(`https://docs.google.com/document/d/${cand}/export?format=html`);
      if (recovered) return recovered;
    }
  }

  if (sheetMatch) {
    const sheetId = sheetMatch[1]!;
    const direct = await tryFetchExport(`https://docs.google.com/spreadsheets/d/${sheetId}/export?format=html`);
    if (direct) return direct;
  }

  if (presMatch) {
    const presId = presMatch[1]!;
    const direct = await tryFetchExport(`https://docs.google.com/presentation/d/${presId}/export/html`);
    if (direct) return direct;
  }

  return null;
}

/**
 * Fetches a page for inspection. Redirects are followed by hand so that every
 * hop is re-checked - a public URL that redirects to 127.0.0.1 is exactly the
 * attack the address check exists to stop.
 */
export async function fetchForCheck(rawUrl: string): Promise<Fetched | null> {
  if (privateStage(process.env)) return null;
  const googleWorkspace = await fetchGoogleWorkspaceDoc(rawUrl);
  if (googleWorkspace) return googleWorkspace;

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

      return { status: response.status, html, text: visibleText(html), finalUrl: url.href, title: extractTitle(html) };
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
  const metaMatches = [
    ...html.matchAll(/<meta\s+[^>]*(?:name|property)=["']([^"']*(?:description|title)[^"']*)["'][^>]*content=["']([^"']+)["'][^>]*>/gi),
    ...html.matchAll(/<meta\s+[^>]*content=["']([^"']+)["'][^>]*(?:name|property)=["']([^"']*(?:description|title)[^"']*)["'][^>]*>/gi),
  ];
  const metaTexts = metaMatches.map((m) => m[2] ?? m[1] ?? '').filter(Boolean).join(' ');

  const stripped = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');

  return `${stripped} ${metaTexts}`
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;|&#x27;/g, "'")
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
  try {
    const host = new URL(fetched.finalUrl).hostname.toLowerCase().replace(/^www\./, '');
    if (
      host === 'docs.google.com' ||
      host === 'drive.google.com' ||
      host === 'accounts.google.com' ||
      host.endsWith('.notion.site') ||
      host === 'notion.so' ||
      host === 'figma.com' ||
      host === 'canva.com' ||
      host === 'airtable.com'
    ) {
      return true;
    }
  } catch {}

  const lowerText = fetched.text.toLowerCase();
  if (
    lowerText.includes("javascript isn't enabled") ||
    lowerText.includes('enable javascript') ||
    lowerText.includes('requires javascript') ||
    lowerText.includes('javascript is required') ||
    lowerText.includes('javascript is disabled') ||
    lowerText.includes('enable and reload')
  ) {
    return true;
  }

  const scripts = (fetched.html.match(/<script/gi) ?? []).length;
  return (fetched.text.length < 500 && scripts > 0) || (fetched.text.length < 1000 && scripts >= 5);
}

// ---------------------------------------------------------------------------
// Running the checks
// ---------------------------------------------------------------------------

const GITHUB_REPO = /^[\w.-]+\/[\w.-]+$/;

/** Checks that can be answered without fetching anything. */
const OFFLINE_CHECKS = new Set<Check['type']>(['min_words', 'min_urls', 'urls_on_host']);

/**
 * Checks that read prose, and can therefore read the submitted text when no
 * link was given. A customer-interview report pasted into the box is a real
 * deliverable; refusing to look at it because there is no URL would send every
 * document day to the model for no reason.
 */
const PROSE_CHECKS = new Set<Check['type']>(['text_present', 'section_present']);

function needsNetwork(type: Check['type']): boolean {
  return !OFFLINE_CHECKS.has(type);
}

function formatWrongSubmissionReason(
  check: { type: string; value: string },
  context: {
    url: string | null;
    page: Fetched;
    taskTitle?: string;
    deliverable?: string;
    isSection?: boolean;
  },
): string {
  const { url, page, deliverable = '', taskTitle = '', isSection = false } = context;
  const targetDesc = isSection ? `a "${check.value}" section` : `"${check.value}"`;
  const combinedContext = `${deliverable} ${taskTitle}`.toLowerCase();
  const wantsDoc = /google doc|written doc|document/i.test(combinedContext);
  const wantsSheet = /sheet|spreadsheet|csv|excel/i.test(combinedContext);

  const title = page.title ? `"${page.title}"` : null;

  try {
    const parsed = new URL(url ?? page.finalUrl);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');

    // User submitted Google Sheets
    if (host === 'docs.google.com' && parsed.pathname.includes('/spreadsheets/')) {
      if (wantsDoc) {
        return `You submitted a Google Sheet link${title ? ` (${title})` : ''}, but this task asks for a Google Doc containing ${targetDesc}.`;
      }
      return `You submitted a Google Sheet${title ? ` (${title})` : ''}, but could not find ${targetDesc} in it.`;
    }

    // User submitted Google Docs
    if (host === 'docs.google.com' && parsed.pathname.includes('/document/')) {
      if (wantsSheet) {
        return `You submitted a Google Doc link${title ? ` (${title})` : ''}, but this task asks for a spreadsheet.`;
      }
      if (title) {
        return `You submitted the Google Doc ${title}, but could not find ${targetDesc} in it.`;
      }
      return `The Google Doc you submitted does not contain ${targetDesc}.`;
    }

    // User submitted Google Slides
    if (host === 'docs.google.com' && parsed.pathname.includes('/presentation/')) {
      return `You submitted a Google Slides presentation${title ? ` (${title})` : ''}, but this task asks for ${wantsDoc ? 'a Google Doc' : 'a page'} containing ${targetDesc}.`;
    }

    // User submitted Google Drive file / folder
    if (host === 'drive.google.com') {
      return `You submitted a Google Drive link, but could not find ${targetDesc} in it. Please submit the direct Google Doc link.`;
    }

    // User submitted GitHub repo
    if (host === 'github.com') {
      const repoPath = parsed.pathname.replace(/^\//, '').replace(/\/$/, '');
      if (wantsDoc) {
        return `You submitted a GitHub repository (${repoPath}), but this task asks for a Google Doc containing ${targetDesc}.`;
      }
      return `You submitted a GitHub repository (${repoPath}), but could not find ${targetDesc} in it.`;
    }

    // User submitted video link
    if (host === 'youtube.com' || host === 'youtu.be' || host === 'vimeo.com' || host === 'loom.com') {
      return `You submitted a video link on ${host}, but this task asks for a document or page containing ${targetDesc}.`;
    }

    // General website
    if (title) {
      return `You submitted a link to ${host} (${title}), but could not find ${targetDesc} anywhere on that page.`;
    }
    return `The page you submitted (${host}) does not contain ${targetDesc}.`;
  } catch {
    return `Could not find ${targetDesc} anywhere on the page you submitted.`;
  }
}

function detectServiceMismatch(
  check: { type: string; value: string },
  context: {
    url: string | null;
    page: Fetched;
    taskTitle?: string;
    deliverable?: string;
    isSection?: boolean;
  },
): string | null {
  const { url, page, deliverable = '', taskTitle = '', isSection = false } = context;
  const targetDesc = isSection ? `a "${check.value}" section` : `"${check.value}"`;
  const combinedContext = `${deliverable} ${taskTitle}`.toLowerCase();
  const wantsDoc = /google doc|written doc|document/i.test(combinedContext);
  const wantsSheet = /sheet|spreadsheet|csv|excel/i.test(combinedContext);
  const wantsRepo = /github|repository|repo\b/i.test(combinedContext);
  const wantsVideo = /video|recording|demo|loom|youtube/i.test(combinedContext);

  const title = page.title ? `"${page.title}"` : null;

  try {
    const parsed = new URL(url ?? page.finalUrl);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');

    // User submitted Google Sheets when Google Doc was asked
    if (host === 'docs.google.com' && parsed.pathname.includes('/spreadsheets/')) {
      if (wantsDoc) {
        return `You have submitted the wrong link: this is a Google Sheets spreadsheet${title ? ` (${title})` : ''}, but this task requires a Google Doc containing ${targetDesc}.`;
      }
    }

    // User submitted Google Docs when Google Sheets was asked
    if (host === 'docs.google.com' && parsed.pathname.includes('/document/')) {
      if (wantsSheet) {
        return `You have submitted the wrong link: this is a Google Doc${title ? ` (${title})` : ''}, but this task requires a Google Spreadsheet.`;
      }
    }

    // User submitted GitHub repo when Doc or Video was asked
    if (host === 'github.com') {
      const repoPath = parsed.pathname.replace(/^\//, '').replace(/\/$/, '');
      if (wantsDoc) {
        return `You have submitted the wrong link: this is a GitHub repository (${repoPath}), but this task requires a Google Doc containing ${targetDesc}.`;
      }
      if (wantsVideo) {
        return `You have submitted the wrong link: this is a GitHub repository (${repoPath}), but this task requires a video demonstration.`;
      }
    }

    // User submitted video link when Doc or Repo was asked
    if (host === 'youtube.com' || host === 'youtu.be' || host === 'vimeo.com' || host === 'loom.com') {
      if (wantsDoc) {
        return `You have submitted the wrong link: this is a video link (${host}), but this task requires a Google Doc containing ${targetDesc}.`;
      }
      if (wantsRepo) {
        return `You have submitted the wrong link: this is a video link (${host}), but this task requires a GitHub repository.`;
      }
    }
  } catch {}

  return null;
}

async function runOne(
  check: Check,
  context: {
    url: string | null;
    page: Fetched | null;
    text: string;
    taskTitle?: string;
    deliverable?: string;
  },
): Promise<CheckResult> {
  const { url, page } = context;

  // Prose checks fall back to the submitted text, so they only need a page
  // when there is no text to read either.
  if (PROSE_CHECKS.has(check.type) && !url && context.text.trim().length > 0) {
    const value = (check as { value: string }).value;
    const found =
      check.type === 'section_present'
        ? hasHeading(context.text, value)
        : context.text.toLowerCase().includes(value.toLowerCase());
    return {
      check,
      outcome: found ? 'pass' : 'fail',
      detail: found
        ? `Found "${value}" in what you wrote.`
        : `Could not find "${value}" in what you wrote.`,
    };
  }

  const needsPage =
    needsNetwork(check.type) &&
    !check.type.startsWith('github_') &&
    !check.type.startsWith('video_');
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

  const isPrivateOrUnreachable =
    page !== null &&
    (page.status < 200 ||
      page.status >= 300 ||
      page.finalUrl.includes('accounts.google.com') ||
      page.finalUrl.includes('/login') ||
      page.finalUrl.includes('/signin'));

  if (check.type !== 'url_resolves' && isPrivateOrUnreachable) {
    return {
      check,
      outcome: 'inconclusive',
      detail: 'That link could not be reached or requires sign-in. Your coach will review it.',
    };
  }

  switch (check.type) {
    case 'url_resolves': {
      const ok = page!.status >= 200 && page!.status < 300;
      if (ok) {
        return { check, outcome: 'pass', detail: `The page is live (HTTP ${page!.status}).` };
      }
      let host = 'The page';
      try {
        if (url) host = new URL(url).hostname.replace(/^www\./, '');
      } catch {}
      if (page!.status === 404) {
        return {
          check,
          outcome: 'fail',
          detail: `The link you submitted (${host}) returned HTTP 404 (Not Found). Please check that the URL was copied completely.`,
        };
      }
      if (page!.status === 403 || page!.status === 401) {
        return {
          check,
          outcome: 'fail',
          detail: `The link you submitted (${host}) returned HTTP ${page!.status} (Access Denied). Please check sharing permissions.`,
        };
      }
      return {
        check,
        outcome: 'fail',
        detail: `The link you submitted (${host}) returned HTTP ${page!.status}.`,
      };
    }

    case 'text_present': {
      const found = page!.text.toLowerCase().includes(check.value.toLowerCase());
      if (found) return { check, outcome: 'pass', detail: `Found "${check.value}" on the page.` };
      const mismatch = detectServiceMismatch(check, {
        url,
        page: page!,
        taskTitle: context.taskTitle,
        deliverable: context.deliverable,
      });
      if (mismatch) {
        return { check, outcome: 'fail', detail: mismatch };
      }
      if (looksClientRendered(page!)) {
        return {
          check,
          outcome: 'inconclusive',
          detail: 'The page renders its content in the browser, so its text cannot be read from the source.',
        };
      }
      return {
        check,
        outcome: 'fail',
        detail: formatWrongSubmissionReason(check, {
          url,
          page: page!,
          taskTitle: context.taskTitle,
          deliverable: context.deliverable,
        }),
      };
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

    /*
     * A named file exists in the default branch.
     *
     * "Push working authentication" is not checkable; "src/auth exists and the
     * repo has commits from this week" is. The check is deliberately about
     * presence, not correctness - claiming to have verified that the auth
     * WORKS, from a file listing, would be exactly the confident wrong answer
     * this module refuses to give.
     */
    case 'github_file': {
      const [repoPart, pathPart] = splitRepoPath(check.value, url);
      if (!repoPart || !pathPart) {
        return { check, outcome: 'inconclusive', detail: 'No GitHub path could be identified.' };
      }
      const response = await githubGet(
        `https://api.github.com/repos/${repoPart}/contents/${encodeURI(pathPart)}`,
      );
      if (response === 'unreachable') {
        return { check, outcome: 'inconclusive', detail: 'GitHub could not be reached.' };
      }
      if (response === 'not_found') {
        return { check, outcome: 'fail', detail: `No file at ${pathPart} in ${repoPart}.` };
      }
      return { check, outcome: 'pass', detail: `${pathPart} exists in ${repoPart}.` };
    }

    case 'github_commits_since': {
      const repo = repoFromUrl(url) ?? (GITHUB_REPO.test(check.value) ? check.value : '');
      if (!GITHUB_REPO.test(repo)) {
        return { check, outcome: 'inconclusive', detail: 'No GitHub repository could be identified.' };
      }
      const since = Date.parse(check.value);
      if (Number.isNaN(since)) {
        return { check, outcome: 'inconclusive', detail: 'This check has no readable date.' };
      }
      const wanted = Math.max(1, check.count ?? 1);
      const body = await githubGet(
        `https://api.github.com/repos/${repo}/commits?since=${new Date(since).toISOString()}&per_page=${Math.min(100, wanted)}`,
      );
      if (body === 'unreachable') {
        return { check, outcome: 'inconclusive', detail: 'GitHub could not be reached.' };
      }
      if (body === 'not_found') {
        return { check, outcome: 'fail', detail: `No public repository at ${repo}.` };
      }
      const commits = Array.isArray(body) ? body.length : 0;
      const ok = commits >= wanted;
      return {
        check,
        outcome: ok ? 'pass' : 'fail',
        detail: ok
          ? `${commits} ${commits === 1 ? 'commit' : 'commits'} on ${repo} since this day opened.`
          : `${commits} of the ${wanted} commits this day asks for.`,
      };
    }

    /*
     * Video.
     *
     * oEmbed is the reliable half: YouTube and Vimeo both answer it without a
     * key, and an answer means the video exists and is viewable by someone who
     * is not signed in. That is the question worth asking.
     *
     * Duration and publication date are the unreliable half. They live in page
     * metadata that is present most of the time and absent the rest, so when
     * they cannot be read this returns inconclusive and the model decides.
     * Guessing "probably long enough" would be worse than not checking.
     */
    case 'video_public': {
      if (!url) {
        return { check, outcome: 'inconclusive', detail: 'No video link was submitted.' };
      }
      const embed = await oEmbed(url);
      if (embed === 'unsupported') {
        // Not YouTube or Vimeo. A self-hosted video still counts; the page
        // fetch is the best available evidence and the model reads the rest.
        return {
          check,
          outcome: page && page.status >= 200 && page.status < 300 ? 'inconclusive' : 'fail',
          detail:
            page && page.status < 300
              ? 'That link is live, but it is not a video host we can query. Your coach will look at it.'
              : 'That link could not be reached.',
        };
      }
      if (embed === 'unreachable') {
        return { check, outcome: 'inconclusive', detail: 'The video host did not answer.' };
      }
      if (embed === 'not_found') {
        return {
          check,
          outcome: 'fail',
          detail: 'That video is not publicly viewable. It may be private, or deleted.',
        };
      }
      return { check, outcome: 'pass', detail: `"${embed.title}" is published and publicly viewable.` };
    }

    case 'video_min_seconds': {
      const seconds = page ? durationSeconds(page.html) : null;
      if (seconds === null) {
        return {
          check,
          outcome: 'inconclusive',
          detail: 'The video length could not be read from the page, so your coach will check it.',
        };
      }
      const ok = seconds >= check.count;
      return {
        check,
        outcome: ok ? 'pass' : 'fail',
        detail: ok
          ? `The video runs ${formatSeconds(seconds)}.`
          : `The video runs ${formatSeconds(seconds)}, and this day asks for at least ${formatSeconds(check.count)}.`,
      };
    }

    case 'published_since': {
      const published = page ? publishedAt(page.html) : null;
      const since = Date.parse(check.value);
      if (published === null || Number.isNaN(since)) {
        return {
          check,
          outcome: 'inconclusive',
          detail: 'No publication date could be read from the page.',
        };
      }
      const ok = published >= since;
      return {
        check,
        outcome: ok ? 'pass' : 'fail',
        detail: ok
          ? 'It was published during this sprint.'
          : 'The page says it was published before this sprint started.',
      };
    }

    case 'section_present': {
      const haystack = page ? page.text : context.text;
      const found = hasHeading(page ? page.html : context.text, check.value) ||
        haystack.toLowerCase().includes(check.value.toLowerCase());
      if (found) return { check, outcome: 'pass', detail: `The "${check.value}" section is there.` };
      if (page) {
        const mismatch = detectServiceMismatch(check, {
          url,
          page,
          taskTitle: context.taskTitle,
          deliverable: context.deliverable,
          isSection: true,
        });
        if (mismatch) {
          return { check, outcome: 'fail', detail: mismatch };
        }
      }
      if (page && looksClientRendered(page)) {
        return {
          check,
          outcome: 'inconclusive',
          detail: 'The document renders in the browser, so its headings cannot be read from the source.',
        };
      }
      if (page) {
        return {
          check,
          outcome: 'fail',
          detail: formatWrongSubmissionReason(check, {
            url,
            page,
            taskTitle: context.taskTitle,
            deliverable: context.deliverable,
            isSection: true,
          }),
        };
      }
      return {
        check,
        outcome: 'fail',
        detail: `No "${check.value}" section was found in what you wrote. This day asks for one.`,
      };
    }

    /*
     * Distribution. Both read the submitted text rather than fetching, because
     * a prospect list is twenty links and fetching all of them would be twenty
     * outbound requests per submission - and the claim being checked is about
     * the LIST, not about whether each page is up today.
     */
    case 'min_urls': {
      const urls = distinctUrls(context.text);
      const ok = urls.length >= check.count;
      return {
        check,
        outcome: ok ? 'pass' : 'fail',
        detail: ok
          ? `${urls.length} distinct links.`
          : `${urls.length} distinct ${urls.length === 1 ? 'link' : 'links'}, and this day asks for ${check.count}. Repeats of the same link only count once.`,
      };
    }

    case 'urls_on_host': {
      const host = check.value.toLowerCase().replace(/^www\./, '');
      const wanted = Math.max(1, check.count ?? 1);
      const matching = distinctUrls(context.text).filter((url) => {
        try {
          return new URL(url).hostname.toLowerCase().replace(/^www\./, '').endsWith(host);
        } catch {
          return false;
        }
      });
      const ok = matching.length >= wanted;
      return {
        check,
        outcome: ok ? 'pass' : 'fail',
        detail: ok
          ? `${matching.length} of them are on ${check.value}.`
          : `${matching.length} of the links are on ${check.value}, and this day asks for ${wanted}.`,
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

/**
 * Distinct URLs in a blob of text.
 *
 * Deduplicated on host+path with the query and fragment dropped, because the
 * same profile pasted twice with different tracking parameters is one prospect,
 * and a list of twenty that is really the same five links is the thing this
 * check exists to catch.
 */
function distinctUrls(text: string): string[] {
  const found = text.match(/https?:\/\/[^\s<>"')\]]+/gi) ?? [];
  const seen = new Map<string, string>();

  for (const raw of found) {
    const cleaned = raw.replace(/[.,;:]+$/, '');
    try {
      const url = new URL(cleaned);
      const key = `${url.hostname.toLowerCase().replace(/^www\./, '')}${url.pathname.replace(/\/$/, '')}`;
      if (!seen.has(key)) seen.set(key, cleaned);
    } catch {
      // Not a URL after trimming punctuation. Ignore it rather than counting it.
    }
  }
  return [...seen.values()];
}

function repoFromUrl(url: string | null): string | null {
  if (!url) return null;
  const match = url.match(/github\.com\/([\w.-]+\/[\w.-]+)/i);
  return match?.[1]?.replace(/\.git$/, '') ?? null;
}

/**
 * One GitHub GET, with the three answers that matter kept apart.
 *
 * 'not_found' is a fact about the repository; 'unreachable' is a fact about
 * us, and the two must never collapse into the same verdict. Unauthenticated
 * GitHub is sixty requests an hour per IP, shared across every user on a
 * serverless host, so 'unreachable' is a normal outcome here rather than an
 * exception - and it falls through to the model, which is why that is safe.
 */
async function githubGet(url: string): Promise<unknown | 'not_found' | 'unreachable'> {
  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (response.status === 404) return 'not_found';
    if (!response.ok) return 'unreachable';
    return (await response.json()) as unknown;
  } catch {
    return 'unreachable';
  }
}

/**
 * Splits "owner/repo:path" or a bare path into repo and path, taking the repo
 * from the submitted URL when the check only names a file.
 */
function splitRepoPath(value: string, url: string | null): [string | null, string | null] {
  const [left, right] = value.includes(':') ? value.split(':', 2) : [null, value];
  const repo = left && GITHUB_REPO.test(left.trim()) ? left.trim() : repoFromUrl(url);
  const path = (right ?? '').trim().replace(/^\/+/, '');
  return [repo && GITHUB_REPO.test(repo) ? repo : null, path || null];
}

type EmbedInfo = { title: string };

/**
 * Asks a video host whether a video is real and public, without a key.
 *
 * oEmbed answers exactly one question and answers it well: a 200 means the
 * video exists and can be seen by someone who is not signed in. It carries no
 * duration and no publication date, which is why those are read separately and
 * are allowed to come back unknown.
 */
async function oEmbed(rawUrl: string): Promise<EmbedInfo | 'not_found' | 'unreachable' | 'unsupported'> {
  let host: string;
  try {
    host = new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return 'unsupported';
  }

  const endpoint =
    host === 'youtube.com' || host === 'youtu.be' || host === 'm.youtube.com'
      ? `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(rawUrl)}`
      : host === 'vimeo.com' || host === 'player.vimeo.com'
        ? `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(rawUrl)}`
        : null;
  if (!endpoint) return 'unsupported';

  try {
    const response = await fetch(endpoint, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    // Both hosts answer 401/403/404 for private, removed, or nonexistent.
    if (response.status === 404 || response.status === 401 || response.status === 403) {
      return 'not_found';
    }
    if (!response.ok) return 'unreachable';
    const body = (await response.json()) as { title?: unknown };
    return { title: typeof body.title === 'string' ? body.title : 'Untitled' };
  } catch {
    return 'unreachable';
  }
}

/** Video length from page metadata, in seconds. Null when it is not stated. */
function durationSeconds(html: string): number | null {
  // ISO 8601, as YouTube publishes it: <meta itemprop="duration" content="PT4M13S">
  const iso = html.match(/itemprop=["']duration["'][^>]*content=["']([^"']+)["']/i)?.[1] ??
    html.match(/content=["']([^"']+)["'][^>]*itemprop=["']duration["']/i)?.[1];
  if (iso) {
    const parts = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/i);
    if (parts) {
      const [, h, m, s] = parts;
      const total = Number(h ?? 0) * 3600 + Number(m ?? 0) * 60 + Number(s ?? 0);
      if (total > 0) return Math.round(total);
    }
  }

  // Plain seconds, as Vimeo and Open Graph publish it.
  const og = html.match(/property=["']og:video:duration["'][^>]*content=["'](\d+)["']/i)?.[1];
  if (og) return Number(og);
  const lengthSeconds = html.match(/"lengthSeconds"\s*:\s*"?(\d+)"?/)?.[1];
  if (lengthSeconds) return Number(lengthSeconds);

  return null;
}

/** Publication timestamp from page metadata. Null when it is not stated. */
function publishedAt(html: string): number | null {
  const candidates = [
    /property=["']article:published_time["'][^>]*content=["']([^"']+)["']/i,
    /itemprop=["']datePublished["'][^>]*content=["']([^"']+)["']/i,
    /content=["']([^"']+)["'][^>]*itemprop=["']datePublished["']/i,
    /"publishDate"\s*:\s*"([^"]+)"/,
    /"uploadDate"\s*:\s*"([^"]+)"/,
  ];
  for (const pattern of candidates) {
    const raw = html.match(pattern)?.[1];
    if (!raw) continue;
    const parsed = Date.parse(raw);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return null;
}

function formatSeconds(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest === 0 ? `${minutes}m` : `${minutes}m ${rest}s`;
}

/**
 * Whether `text` carries a heading with this label.
 *
 * Matches a Markdown heading, an HTML heading, or the label on its own line -
 * which is how people actually write section titles into a textarea. Falling
 * back to a plain substring test would pass a report that merely mentions
 * "pricing" in a sentence, which is not the same as having a pricing section.
 */
function hasHeading(text: string, label: string): boolean {
  const escaped = escapeRegExp(label.trim());
  const patterns = [
    new RegExp(`^\\s*#{1,6}\\s*${escaped}\\b`, 'im'),
    new RegExp(`<h[1-6][^>]*>\\s*(?:<[^>]+>\\s*)*${escaped}`, 'i'),
    new RegExp(`^\\s*(?:\\d+[.)]\\s*)?${escaped}\\s*:?\\s*$`, 'im'),
    new RegExp(`^\\s*\\*\\*\\s*${escaped}\\s*\\*\\*`, 'im'),
    new RegExp(`<(?:b|strong|th)[^>]*>\\s*(?:<[^>]+>\\s*)*${escaped}`, 'i'),
  ];
  return patterns.some((pattern) => pattern.test(text));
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
export type VerificationSubmission = {
  url: string | null;
  text: string;
  taskTitle?: string;
  deliverable?: string;
};

export async function verifyProof(
  checks: Check[],
  submission: VerificationSubmission,
): Promise<Verification> {
  if (privateStage(process.env) && checks.some(c => needsNetwork(c.type))) {
    return { verdict: 'undecided', results: [], summary: 'External link checks are disabled in private staging.' };
  }
  if (checks.length === 0) {
    return { verdict: 'undecided', results: [], summary: 'Nothing here could be checked automatically.' };
  }

  // Video checks read the same page as everything else; only the offline and
  // GitHub families need no fetch at all.
  const wantsPage = checks.some(
    (check) => needsNetwork(check.type) && !check.type.startsWith('github_'),
  );
  const page = wantsPage && submission.url ? await fetchForCheck(submission.url) : null;

  const results: CheckResult[] = [];
  for (const check of checks) {
    results.push(
      await runOne(check, {
        url: submission.url,
        page,
        text: submission.text,
        taskTitle: submission.taskTitle,
        deliverable: submission.deliverable,
      }),
    );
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
      case 'video_public':
        checks.push({ type });
        break;
      case 'text_present':
      case 'html_contains':
      case 'link_present':
      case 'github_repo':
      case 'github_pushed_since':
      case 'github_file':
      case 'published_since':
      case 'section_present':
        if (text) checks.push({ type, value: text } as Check);
        break;
      case 'github_commits_since': {
        if (!text) break;
        const count = Number(item.count);
        checks.push({
          type,
          value: text,
          count: Number.isFinite(count) && count > 0 ? Math.round(count) : 1,
        });
        break;
      }
      case 'image_present':
        checks.push(text ? { type, value: text } : { type });
        break;
      case 'urls_on_host': {
        if (!text) break;
        const count = Number(item.count);
        checks.push({
          type,
          value: text,
          count: Number.isFinite(count) && count > 0 ? Math.round(count) : 1,
        });
        break;
      }
      case 'min_urls':
      case 'video_min_seconds':
      case 'min_words': {
        const count = Number(item.count);
        if (Number.isFinite(count) && count > 0) {
          checks.push({ type, count: Math.round(count) } as Check);
        }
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
    case 'github_file':
      return `${check.value.includes(':') ? check.value.split(':')[1] : check.value} exists in the repository`;
    case 'github_commits_since':
      return `at least ${check.count ?? 1} ${(check.count ?? 1) === 1 ? 'commit' : 'commits'} since this day opened`;
    case 'video_public':
      return 'the video is published and anyone can watch it';
    case 'video_min_seconds':
      return `the video runs at least ${formatSeconds(check.count)}`;
    case 'published_since':
      return 'it was published during this sprint';
    case 'section_present':
      return `it has a "${check.value}" section`;
    case 'min_urls':
      return `at least ${check.count} different links`;
    case 'urls_on_host':
      return `${check.count ?? 1} of them on ${check.value}`;
    case 'min_words':
      return `at least ${check.count} words`;
    default:
      return 'checked automatically';
  }
}
