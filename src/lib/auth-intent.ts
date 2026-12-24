/**
 * What somebody was trying to do when they asked for a sign-in link.
 *
 * The magic link used to hardcode `/setup` as its destination, so anybody who
 * arrived from Get Users was emailed "Start my sprint" and dropped on a page
 * asking what they would have built by the end. Two different products, one
 * front door, and the door only knew about one of them.
 *
 * This is an enum rather than a `next=` path on purpose. A sign-in route that
 * redirects to an arbitrary caller-supplied URL is an open redirect, and an
 * open redirect on the one link that authenticates you is the exact shape a
 * phishing page wants. A closed set of destinations cannot be pointed anywhere
 * we did not write down here.
 */

export const AUTH_INTENTS = ['sprint', 'get_users', 'returning'] as const;

export type AuthIntent = (typeof AUTH_INTENTS)[number];

type IntentConfig = {
  /** Where the verified link lands. Always a literal path in this file. */
  destination: string;
  /** Page heading on /register. */
  title: string;
  /** One line under the heading. */
  blurb: string;
  /** Label above the email field. */
  fieldLabel: string;
  /** Subject line of the link email, for somebody who has no account yet. */
  newSubject: string;
  /** The button in that email. */
  newCta: string;
  /** The sentence above it. */
  newLead: string;
};

export const AUTH_INTENT: Record<AuthIntent, IntentConfig> = {
  sprint: {
    destination: '/setup',
    title: 'Start your sprint',
    blurb: 'One deliverable a day, proof required, a fixed end date. No card, ever.',
    fieldLabel: 'Enter your email to start your sprint',
    newSubject: 'Your sprint link',
    newCta: 'Start my sprint',
    newLead: 'Here is the link that starts your sprint. It works once and expires in an hour.',
  },
  returning: {
    destination: '/notifications',
    title: 'Welcome back',
    blurb:
      'Use your account email to continue where you left off. Your reminder settings will stay the same.',
    fieldLabel: 'Your account email',
    newSubject: 'Your sign-in link',
    newCta: 'Continue',
    newLead: 'Use this link to sign in. It works once and expires in an hour.',
  },
  get_users: {
    destination: '/get-users?start=1',
    title: 'Find your first users',
    blurb: 'Seven questions, then where you are stuck and what to do about it. No card, ever.',
    fieldLabel: 'Enter your email to get started',
    newSubject: 'Your Get Users link',
    newCta: 'Start finding users',
    newLead:
      'Here is the link that opens your plan for getting users. It works once and expires in an hour.',
  },
};

// Only application destinations used by reminders can survive sign-in.
export function reminderDestination(value: unknown) {
  return typeof value === 'string' &&
    /^\/(?:dashboard(?:#review)?|account|notifications|sprint\/day\/[1-9]\d{0,2}|sprint\/summary\/[0-9a-f-]{36})$/.test(
      value,
    )
    ? value
    : '/notifications';
}

/** Narrows an untrusted query string to a known intent. Defaults to sprint. */
export function parseIntent(value: string | null | undefined): AuthIntent {
  // Accepts the hyphenated form the URL uses as well as the enum spelling.
  const normalised = value?.trim().replace(/-/g, '_');
  return AUTH_INTENTS.includes(normalised as AuthIntent) ? (normalised as AuthIntent) : 'sprint';
}

/** The query string that carries an intent to /register. */
export function registerHref(intent: AuthIntent): string {
  return intent === 'sprint' ? '/register' : `/register?intent=${intent.replace(/_/g, '-')}`;
}
