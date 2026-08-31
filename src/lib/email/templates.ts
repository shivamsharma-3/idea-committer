import { env } from '../env';
import { signPayload } from '../crypto';

/**
 * Email copy.
 *
 * Every string here is subject to PART 2: factual, warm, never guilt-inducing,
 * never a countdown. "Day 14 of 30", not "You're halfway there!". "We missed
 * you today", not "You missed your check-in".
 *
 * Plain HTML with no images and no external CSS - it renders the same in
 * Gmail, Outlook and a terminal mail client, and it keeps us out of the
 * promotions tab.
 */

export type EmailContent = {
  subject: string;
  html: string;
  text: string;
};

export function unsubscribeUrl(userId: string, scope: 'checkins' | 'marketing'): string {
  const token = signPayload({ uid: userId, scope, iat: Date.now() });
  // Points at the API route, not the page: RFC 8058 one-click unsubscribe
  // POSTs to this URL, and a page cannot handle a POST.
  return `${env.appUrl}/api/unsubscribe?token=${encodeURIComponent(token)}`;
}

const BODY_STYLE =
  'margin:0;padding:32px 16px;background:#faf8f5;color:#1c1917;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.6;';
const CARD_STYLE =
  'max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e7e2da;border-radius:12px;padding:32px;';
const MUTED = 'color:#6b6259;font-size:13px;line-height:1.5;';
const BUTTON_STYLE =
  'display:inline-block;background:#27453b;color:#faf8f5;text-decoration:none;padding:11px 20px;border-radius:8px;font-size:15px;font-weight:500;';

function layout(inner: string, footer: string): string {
  return `<!doctype html><html><body style="${BODY_STYLE}">
<div style="${CARD_STYLE}">
${inner}
</div>
<div style="max-width:560px;margin:20px auto 0;${MUTED}">
${footer}
</div>
</body></html>`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function paragraphs(text: string): string {
  return text
    .split('\n\n')
    .map((block) => `<p style="margin:0 0 16px;">${escapeHtml(block).replace(/\n/g, '<br>')}</p>`)
    .join('\n');
}

// ---------------------------------------------------------------------------
// Transactional
// ---------------------------------------------------------------------------

export function magicLinkEmail(url: string, isNew: boolean): EmailContent {
  const lead = isNew
    ? 'Here is the link that starts your sprint. It works once and expires in an hour.'
    : 'Here is your sign-in link. It works once and expires in an hour.';

  return {
    subject: isNew ? 'Your sprint link' : 'Your sign-in link',
    html: layout(
      `<p style="margin:0 0 16px;">${lead}</p>
<p style="margin:0 0 24px;"><a href="${url}" style="${BUTTON_STYLE}">${
        isNew ? 'Start my sprint' : 'Sign in'
      }</a></p>
<p style="${MUTED}margin:0;">If the button does not work, paste this into your browser:<br>
<span style="word-break:break-all;">${escapeHtml(url)}</span></p>`,
      'If you did not ask for this link, you can ignore this email. Nothing was created.',
    ),
    text: `${lead}\n\n${url}\n\nIf you did not ask for this link, you can ignore this email.`,
  };
}

export function sprintLaunchedEmail(args: {
  commitment: string;
  firstCheckinLabel: string;
  dashboardUrl: string;
  userId: string;
}): EmailContent {
  return {
    subject: 'Your sprint is running',
    html: layout(
      `<p style="margin:0 0 16px;">Day 1 of 30 has started.</p>
<p style="margin:0 0 16px;padding:14px 16px;background:#f5f2ec;border-radius:8px;">${escapeHtml(
        args.commitment,
      )}</p>
<p style="margin:0 0 16px;">Your first check-in arrives ${escapeHtml(args.firstCheckinLabel)}. You can reply straight to that email, or use the dashboard.</p>
<p style="margin:0 0 8px;"><a href="${args.dashboardUrl}" style="${BUTTON_STYLE}">Open dashboard</a></p>`,
      `You can stop the check-in emails at any time: <a href="${unsubscribeUrl(
        args.userId,
        'checkins',
      )}">pause this sprint</a>.`,
    ),
    text: `Day 1 of 30 has started.\n\n${args.commitment}\n\nYour first check-in arrives ${args.firstCheckinLabel}. Reply to that email, or use ${args.dashboardUrl}`,
  };
}

// ---------------------------------------------------------------------------
// Daily check-in
// ---------------------------------------------------------------------------

export function checkinEmail(args: {
  dayNumber: number;
  commitment: string;
  question: string;
  webUrl: string;
  userId: string;
  canReply: boolean;
}): EmailContent {
  const replyLine = args.canReply
    ? 'Reply to this email to check in. Anything you write comes straight back to your coach.'
    : 'Use the link below to check in.';

  return {
    subject: `Day ${args.dayNumber} of 30`,
    html: layout(
      `<p style="${MUTED}margin:0 0 20px;">Day ${args.dayNumber} of 30</p>
<p style="margin:0 0 20px;padding:14px 16px;background:#f5f2ec;border-radius:8px;${MUTED}">${escapeHtml(
        args.commitment,
      )}</p>
<p style="margin:0 0 20px;font-size:18px;line-height:1.5;">${escapeHtml(args.question)}</p>
<p style="${MUTED}margin:0 0 20px;">${replyLine}</p>
<p style="margin:0;"><a href="${args.webUrl}" style="${BUTTON_STYLE}">Check in on the web</a></p>`,
      `<a href="${unsubscribeUrl(args.userId, 'checkins')}">Pause these emails</a>`,
    ),
    text: `Day ${args.dayNumber} of 30\n\nYour commitment: ${args.commitment}\n\n${args.question}\n\n${replyLine}\n\n${args.webUrl}`,
  };
}

export function coachReplyEmail(args: {
  dayNumber: number;
  coachResponse: string;
  webUrl: string;
  userId: string;
}): EmailContent {
  return {
    subject: `Re: Day ${args.dayNumber} of 30`,
    html: layout(
      `${paragraphs(args.coachResponse)}
<p style="${MUTED}margin:24px 0 0;"><a href="${args.webUrl}">See your sprint</a></p>`,
      `<a href="${unsubscribeUrl(args.userId, 'checkins')}">Pause these emails</a>`,
    ),
    text: `${args.coachResponse}\n\n${args.webUrl}`,
  };
}

// ---------------------------------------------------------------------------
// Missed check-in sequence (PART 1). Warm, no shame, no countdown.
// ---------------------------------------------------------------------------

export type MissedStage = 'day2' | 'day3' | 'day5' | 'day7' | 'dormant';

const MISSED_COPY: Record<MissedStage, { subject: string; body: string }> = {
  day2: {
    subject: 'We missed you today',
    body: 'Hey, we missed you today. No judgment. Just checking in.\n\nYour sprint is exactly where you left it.',
  },
  day3: {
    subject: 'Checking in',
    body: 'It has been a few days. Want to talk about what is going on?\n\nYou can reply to this email with as much or as little as you like.',
  },
  day5: {
    subject: 'Still here',
    body: 'We are here whenever you are ready. Your sprint is still active.',
  },
  day7: {
    subject: 'Your sprint is paused, not failed',
    body: 'Your sprint is paused, not failed. Reply to restart whenever you want.\n\nNothing expires and nothing is lost.',
  },
  dormant: {
    subject: 'Your sprint is resting',
    body: 'Your sprint has gone quiet, so we have set it to dormant. That is a state, not a verdict.\n\nReply to any of our emails and it picks up from where it was.',
  },
};

export function missedCheckinEmail(args: {
  stage: MissedStage;
  webUrl: string;
  userId: string;
}): EmailContent {
  const copy = MISSED_COPY[args.stage];
  return {
    subject: copy.subject,
    html: layout(
      `${paragraphs(copy.body)}
<p style="margin:24px 0 0;"><a href="${args.webUrl}" style="${BUTTON_STYLE}">Open your sprint</a></p>`,
      `<a href="${unsubscribeUrl(args.userId, 'checkins')}">Pause these emails</a>`,
    ),
    text: `${copy.body}\n\n${args.webUrl}`,
  };
}

// ---------------------------------------------------------------------------
// Day 30
// ---------------------------------------------------------------------------

export function finalCheckinEmail(args: {
  commitment: string;
  webUrl: string;
  userId: string;
}): EmailContent {
  return {
    subject: 'Day 30 of 30',
    html: layout(
      `<p style="${MUTED}margin:0 0 20px;">Day 30 of 30</p>
<p style="margin:0 0 20px;">This is the final check-in. Four questions, and they take about five minutes.</p>
<p style="margin:0 0 20px;padding:14px 16px;background:#f5f2ec;border-radius:8px;${MUTED}">${escapeHtml(
        args.commitment,
      )}</p>
<p style="margin:0;"><a href="${args.webUrl}" style="${BUTTON_STYLE}">Finish my sprint</a></p>`,
      `<a href="${unsubscribeUrl(args.userId, 'checkins')}">Pause these emails</a>`,
    ),
    text: `Day 30 of 30.\n\nThis is the final check-in. Four questions.\n\n${args.commitment}\n\n${args.webUrl}`,
  };
}

export function summaryReadyEmail(args: { summaryUrl: string; userId: string }): EmailContent {
  return {
    subject: 'Your sprint summary',
    html: layout(
      `<p style="margin:0 0 16px;">Your sprint is complete. The summary has your check-in history, what you wrote, and a report you can download.</p>
<p style="margin:0;"><a href="${args.summaryUrl}" style="${BUTTON_STYLE}">View summary</a></p>`,
      `<a href="${unsubscribeUrl(args.userId, 'marketing')}">Unsubscribe</a>`,
    ),
    text: `Your sprint is complete.\n\n${args.summaryUrl}`,
  };
}

// ---------------------------------------------------------------------------
// Safety
// ---------------------------------------------------------------------------

export function crisisFollowUpEmail(resources: string): EmailContent {
  return {
    subject: 'Checking in on you',
    html: layout(
      `<p style="margin:0 0 16px;">We wanted to check in again after yesterday.</p>
<p style="margin:0 0 16px;">There is nothing you need to do here, and your sprint stays paused for as long as you want it to.</p>
${paragraphs(resources)}`,
      'This message was sent by a person, not automatically generated coaching.',
    ),
    text: `We wanted to check in again after yesterday.\n\nThere is nothing you need to do here, and your sprint stays paused for as long as you want it to.\n\n${resources}`,
  };
}

export function safetyAlertEmail(args: {
  userId: string;
  incidentId: string | null;
  sprintId: string | null;
  categories: string[];
}): EmailContent {
  const url = `${env.appUrl}/admin/safety`;
  return {
    subject: '[URGENT] Self-harm signal in a check-in',
    html: layout(
      `<p style="margin:0 0 12px;"><strong>A check-in triggered the self-harm protocol.</strong></p>
<p style="margin:0 0 12px;">User: ${escapeHtml(args.userId)}<br>
Sprint: ${escapeHtml(args.sprintId ?? 'n/a')}<br>
Incident: ${escapeHtml(args.incidentId ?? 'not recorded')}<br>
Categories: ${escapeHtml(args.categories.join(', ') || 'heuristic match')}</p>
<p style="margin:0 0 12px;">The crisis response has already been sent and the sprint is paused. A human follow-up is due within 24 hours.</p>
<p style="margin:0;"><a href="${url}">Open the safety queue</a></p>`,
      'Automated alert from Idea Committer.',
    ),
    text: `A check-in triggered the self-harm protocol.\nUser: ${args.userId}\nSprint: ${
      args.sprintId ?? 'n/a'
    }\nIncident: ${args.incidentId ?? 'not recorded'}\nCategories: ${args.categories.join(', ')}\n\n${url}`,
  };
}

/**
 * PART 8: when we remove something, the author is told what happened and why.
 * No warning count, no tone of a final notice, no implication about them.
 */
export function contentRemovedEmail(args: { reason: string }): EmailContent {
  return {
    subject: 'We removed something you wrote',
    html: layout(
      `<p style="margin:0 0 16px;">One of your check-ins has been taken down after review.</p>
${paragraphs(args.reason)}
<p style="margin:0;">Your sprint is unaffected and still running. If you think we got this wrong, reply to this email and a person will read it.</p>`,
      'Sent because of a moderation decision on your account.',
    ),
    text: `One of your check-ins has been taken down after review.\n\n${args.reason}\n\nYour sprint is unaffected and still running. If you think we got this wrong, reply to this email and a person will read it.`,
  };
}
