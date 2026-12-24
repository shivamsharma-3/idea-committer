import type { Scope } from './subscriptions';
import { estimate } from '../task-display';
import { env } from '../env';
import { signPayload } from '../crypto';
import { stripMarkdown } from '../prose';
import { AUTH_INTENT, type AuthIntent } from '../auth-intent';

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

export function unsubscribeUrl(userId: string, scope: Scope): string {
  const token = signPayload({ uid: userId, scope });
  // Points at the API route, not the page: RFC 8058 one-click unsubscribe
  // POSTs to this URL, and a page cannot handle a POST.
  return `${env.appUrl}/api/unsubscribe?token=${encodeURIComponent(token)}`;
}

const BODY_STYLE =
  'margin:0;padding:32px 16px;background:#faf8f5;color:#1c1917;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.6;';
const CARD_STYLE =
  'max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e7e2da;border-radius:14px;padding:28px;overflow-wrap:anywhere;';
const MUTED = 'color:#6b6259;font-size:13px;line-height:1.5;';
const BUTTON_STYLE =
  'display:inline-block;background:#27453b;color:#faf8f5;text-decoration:none;padding:11px 20px;border-radius:8px;font-size:15px;font-weight:500;';

function layout(inner: string, footer: string): string {
  return `<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="${BODY_STYLE}">
<div style="${CARD_STYLE}">
<div style="font:600 20px Georgia,serif;letter-spacing:-.5px;color:#27453b;padding-bottom:18px;margin-bottom:22px;border-bottom:1px solid #e7e2da;">Off Paper</div>
${inner}
</div>
<div style="max-width:560px;margin:20px auto 0;text-align:center;${MUTED}">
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

export function magicLinkEmail(
  url: string,
  isNew: boolean,
  intent: AuthIntent = 'sprint',
): EmailContent {
  /*
   * The wording follows what they were doing, not what the product does most
   * of. Somebody who asked for a Get Users link used to receive an email
   * headed "Start my sprint", which then opened a page asking what they would
   * have built by the end - two products behind one front door, and the door
   * only knew about one of them.
   */
  const config = AUTH_INTENT[intent];
  const lead = isNew
    ? config.newLead
    : 'Here is your sign-in link. It works once and expires in an hour.';

  return {
    subject: isNew ? config.newSubject : 'Your sign-in link',
    html: layout(
      `<p style="margin:0 0 16px;">${lead}</p>
<p style="margin:0 0 24px;"><a href="${url}" style="${BUTTON_STYLE}">${
        isNew ? config.newCta : 'Sign in'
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
  const body = `Your sprint is running.\n\n${args.commitment}\n\nYour first scheduled check-in opens ${args.firstCheckinLabel}. You can start as soon as the plan is ready.`;
  return {
    subject: 'Your sprint is running',
    html: layout(
      `${paragraphs(body)}<a href="${args.dashboardUrl}" style="${BUTTON_STYLE}">Open dashboard</a>`,
      `<a href="${env.appUrl}/notifications">Manage email reminders</a>`,
    ),
    text: `${body}\n\n${args.dashboardUrl}\n\nManage reminders: ${env.appUrl}/notifications`,
  };
}

function reminderFooter(userId: string, scope: 'daily' | 'recovery') {
  const link = unsubscribeUrl(userId, scope);
  const settings = `${env.appUrl}/notifications`;
  const label = scope === 'daily' ? 'Stop daily task emails' : 'Stop recovery and review emails';
  return {
    html: `<a style="color:#345c50;" href="${settings}">Manage reminders</a> &nbsp; · &nbsp; <a style="color:#345c50;" href="${link}">${label}</a>`,
    text: `Manage reminders: ${settings}\n${label}: ${link}`,
  };
}

export function dailyTaskEmail(args: {
  dayNumber: number;
  totalDays: number;
  phaseLabel: string;
  deadline: string | null;
  recovery: boolean;
  taskTitle: string;
  taskDescription: string;
  deliverable: string;
  estimatedHours: number;
  tool: string | null;
  toolUrl: string | null;
  webUrl: string;
  userId: string;
}): EmailContent {
  const counter = `Day ${args.dayNumber} of ${args.totalDays}`;
  const footer = reminderFooter(args.userId, args.recovery ? 'recovery' : 'daily');
  const lead = args.recovery
    ? 'Start with ten minutes on this task. If something is in the way, use “I’m stuck” on the task page.'
    : args.dayNumber === args.totalDays
      ? 'Last task. Submit your proof to finish the day.'
      : '';
  const timing = `About ${estimate(args.estimatedHours)}${args.deadline ? ' · Submit by ' + args.deadline : ''}`;
  const description = stripMarkdown(args.taskDescription);
  const proof = stripMarkdown(args.deliverable);
  const tool = args.tool ? escapeHtml(args.tool) : '';
  const toolUrl =
    args.toolUrl && /^https?:\/\//i.test(args.toolUrl) ? escapeHtml(args.toolUrl) : null;
  return {
    subject: args.recovery
      ? `A small step back into day ${args.dayNumber}`
      : `${counter} · ${args.taskTitle}`,
    html: layout(
      `<p style="${MUTED}margin:0 0 12px;">${counter} · ${escapeHtml(args.phaseLabel)}</p>
<h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;">${escapeHtml(args.taskTitle)}</h1>
<p style="${MUTED}margin:0 0 20px;">${escapeHtml(timing)}</p>
${lead ? paragraphs(lead) : ''}
${paragraphs(description)}
<p style="margin:0 0 20px;padding:14px 16px;background:#f5f2ec;border-radius:8px;"><strong>Done looks like</strong><br>${escapeHtml(proof)}</p>
${tool ? `<p style="${MUTED}">Suggested tool · ${toolUrl ? `<a href="${toolUrl}">${tool}</a>` : tool}</p>` : ''}
<a href="${args.webUrl}" style="${BUTTON_STYLE}">Open day ${args.dayNumber}</a>`,
      footer.html,
    ),
    text: [
      `${counter} · ${args.taskTitle}`,
      timing,
      ...(lead ? [lead] : []),
      description,
      `Done looks like\n${proof}`,
      ...(args.tool ? [`Suggested tool · ${args.tool}`] : []),
      args.webUrl,
      footer.text,
    ].join('\n\n'),
  };
}

export function reviewOpenedEmail(args: {
  missedDays: number;
  deadline: string;
  webUrl: string;
  userId: string;
}): EmailContent {
  const footer = reminderFooter(args.userId, 'recovery');
  const body = `After ${args.missedDays} missed days, your sprint is open for review. Tell us what got in the way so you can adjust the remaining work.

The review window ends ${args.deadline}. Your sprint is still running, so another missed day can end it sooner.`;
  return {
    subject: 'Review your sprint and adjust the plan',
    html: layout(
      `${paragraphs(body)}
<a href="${args.webUrl}" style="${BUTTON_STYLE}">Review my plan</a>`,
      footer.html,
    ),
    text: `${body}\n\n${args.webUrl}\n\n${footer.text}`,
  };
}

/**
 * Quit confirmation, carrying the undo link.
 *
 * The undo window is the most important thing in this email, so it is the
 * first line and the button. A quit at 2am on a bad night is precisely the
 * case this product exists to survive.
 */
export function quitConfirmedEmail(args: {
  undoUrl: string | null;
  undoWindowHours: number;
  dayNumber: number;
  totalDays: number;
  onWall: boolean;
  /** Null when this mode carries no lockout, which is worth saying out loud. */
  lockoutDays: number | null;
  userId: string;
}): EmailContent {
  const undoBlock = args.undoUrl
    ? `<p style="margin:0 0 16px;">If that was a bad night rather than a decision, you have ${args.undoWindowHours} hours to take it back. Everything returns exactly as it was.</p>
<p style="margin:0 0 24px;"><a href="${args.undoUrl}" style="${BUTTON_STYLE}">Undo the quit</a></p>`
    : `<p style="margin:0 0 24px;">This one cannot be undone.</p>`;

  const wallLine = args.onWall
    ? 'Your sprint is on the Wall. You can remove your entry from Accountability on the dashboard.'
    : 'There is no published Wall entry right now. Review your visibility from the dashboard.';

  /*
   * Said plainly either way. The lockout is the main thing quitting costs and
   * this email never mentioned it, so the first anybody heard of it was being
   * refused a new sprint. And where there is no lockout, that is good news the
   * person earned by taking the honest exit rather than vanishing - not a
   * silence they should have to test for.
   */
  const lockoutLine =
    args.lockoutDays === null
      ? 'You were on a short exploring run, so there is no lockout. Start something else whenever you want.'
      : `You cannot start another sprint for ${args.lockoutDays} days. That was the deal you saw before you launched.`;

  return {
    subject: 'Your sprint has ended',
    html: layout(
      `<p style="margin:0 0 16px;">Your sprint ended on day ${args.dayNumber} of ${args.totalDays}.</p>
${undoBlock}
<p style="margin:0 0 12px;">${lockoutLine}</p>
<p style="${MUTED}margin:0;">${wallLine}</p>`,
      `<a href="${env.appUrl}/notifications">Manage reminders</a>`,
    ),
    text: [
      `Your sprint ended on day ${args.dayNumber} of ${args.totalDays}.`,
      '',
      args.undoUrl
        ? `You have ${args.undoWindowHours} hours to take it back: ${args.undoUrl}`
        : 'This one cannot be undone.',
      '',
      lockoutLine,
      '',
      wallLine,
    ].join('\n'),
  };
}

/** The end of the road, reached by misses rather than by choice. */
export function sprintFailedEmail(args: {
  completed: number;
  total: number;
  webUrl: string;
  userId: string;
}): EmailContent {
  const body = `Your sprint has closed. You finished ${args.completed} of ${args.total} days.

Your summary keeps the work you submitted. Look for one step you could make smaller next time.`;

  return {
    subject: 'Your sprint has closed',
    html: layout(
      `${paragraphs(body)}
<p style="margin:24px 0 0;"><a href="${args.webUrl}" style="${BUTTON_STYLE}">See what you did</a></p>`,
      `<a href="${env.appUrl}/notifications">Manage reminders</a>`,
    ),
    text: `${body}\n\n${args.webUrl}`,
  };
}

/** Finished. No exclamation marks, per PART 2. */
export function sprintCompletedEmail(args: {
  commitment: string;
  completed: number;
  total: number;
  skipped: number;
  webUrl: string;
  userId: string;
}): EmailContent {
  const shape =
    args.skipped > 0
      ? `${args.completed} of ${args.total} days done, ${args.skipped} skipped.`
      : `All ${args.total} days done.`;

  const body = `You finished. ${shape}

This is what you committed to on day one:

${args.commitment}

Open your summary to review your proof and decide what to try next.`;

  return {
    subject: 'You finished your sprint',
    html: layout(
      `${paragraphs(body)}
<p style="margin:24px 0 0;"><a href="${args.webUrl}" style="${BUTTON_STYLE}">Open my summary</a></p>`,
      `<a href="${env.appUrl}/notifications">Manage reminders</a>`,
    ),
    text: `${body}\n\n${args.webUrl}`,
  };
}

export function coachReplyEmail(args: {
  dayNumber: number;
  totalDays: number;
  coachResponse: string;
  webUrl: string;
  userId: string;
}): EmailContent {
  return {
    subject: `Re: Day ${args.dayNumber} of ${args.totalDays}`,
    html: layout(
      `${paragraphs(args.coachResponse)}
<p style="${MUTED}margin:24px 0 0;"><a href="${args.webUrl}">See your sprint</a></p>`,
      `<a href="${env.appUrl}/notifications">Manage reminders</a>`,
    ),
    text: `${args.coachResponse}\n\n${args.webUrl}`,
  };
}

export function summaryReadyEmail(args: { summaryUrl: string; userId: string }): EmailContent {
  return {
    subject: 'Your sprint summary',
    html: layout(
      `<p style="margin:0 0 16px;">Your sprint is complete. The summary has your check-in history, what you wrote, and a report you can download.</p>
<p style="margin:0;"><a href="${args.summaryUrl}" style="${BUTTON_STYLE}">View summary</a></p>`,
      `<a href="${env.appUrl}/notifications">Manage reminders</a>`,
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
      'Automated alert from Off Paper.',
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

/**
 * The Accountable-mode invite.
 *
 * Says exactly what they will and will not see, before they click. Somebody
 * asked to hold a friend accountable needs to know they are not being handed
 * a diary - and the sprinter needs to be able to promise that truthfully.
 */
export function partnerInviteEmail(args: {
  sprinterName: string;
  totalDays: number;
  viewUrl: string;
}): EmailContent {
  const lead = `${args.sprinterName} invited you to follow their ${args.totalDays}-day sprint.`;
  const note =
    'This private link shows progress counts and sprint status. Keep it to yourself. You can decline from the page.';
  return {
    subject: 'A sprint invitation from ' + args.sprinterName,
    html: layout(
      `<p>${escapeHtml(lead)}</p><p>${note}</p><p><a href="${args.viewUrl}" style="${BUTTON_STYLE}">View invitation</a></p>`,
      'You do not need an account.',
    ),
    text: lead + '\n\n' + note + '\n\n' + args.viewUrl,
  };
}

/**
 * Somebody on the wall offered to help.
 *
 * The sender's address is deliberately absent, and there is no reply route
 * through us. If the offer is worth taking up, the message itself has to carry
 * enough for the reader to find them - which is a much better filter on the
 * quality of an offer than any form we could put in front of it.
 */
export function wallOfferEmail(args: { idea: string; message: string }): EmailContent {
  const lead = `Someone read your entry about "${args.idea}" and offered to help.`;

  return {
    subject: 'Someone offered to help',
    html: layout(
      `<p style="margin:0 0 16px;">${escapeHtml(lead)}</p>
<p style="margin:0 0 16px;padding:14px 16px;background:#f5f2ec;border-radius:8px;">${escapeHtml(
        args.message,
      ).replace(/\n/g, '<br>')}</p>
<p style="${MUTED}margin:0;">We do not know who they are and they do not know who you are. There is nothing to reply to here, if it is worth following up, follow it up in the message.</p>`,
      'You asked to hear from people when you stopped this sprint. Nothing else is sent, and nobody was given your address.',
    ),
    text: `${lead}\n\n${args.message}\n\nWe do not know who they are and they do not know who you are. There is nothing to reply to here.`,
  };
}
