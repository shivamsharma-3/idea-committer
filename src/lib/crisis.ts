/**
 * Crisis resources for the self-harm protocol (PART 8).
 *
 * Deliberately a static table rather than a lookup service: this has to work
 * when every third party we depend on is down. The fallback is a directory
 * that covers the countries not listed here.
 */

export type CrisisResource = {
  country: string;
  lines: Array<{ name: string; contact: string; note?: string }>;
};

const FALLBACK: CrisisResource = {
  country: 'International',
  lines: [
    {
      name: 'Find a Helpline',
      contact: 'findahelpline.com',
      note: 'Free, confidential helplines in over 130 countries.',
    },
  ],
};

const RESOURCES: Record<string, CrisisResource> = {
  US: {
    country: 'United States',
    lines: [
      { name: '988 Suicide & Crisis Lifeline', contact: 'Call or text 988' },
      { name: 'Crisis Text Line', contact: 'Text HOME to 741741' },
    ],
  },
  CA: {
    country: 'Canada',
    lines: [
      { name: '9-8-8 Suicide Crisis Helpline', contact: 'Call or text 988' },
    ],
  },
  GB: {
    country: 'United Kingdom',
    lines: [
      { name: 'Samaritans', contact: 'Call 116 123', note: 'Free, 24 hours' },
      { name: 'Shout', contact: 'Text SHOUT to 85258' },
    ],
  },
  IE: {
    country: 'Ireland',
    lines: [
      { name: 'Samaritans', contact: 'Call 116 123' },
      { name: 'Text About It', contact: 'Text HELLO to 50808' },
    ],
  },
  IN: {
    country: 'India',
    lines: [
      { name: 'Tele-MANAS', contact: 'Call 14416', note: 'Government mental health helpline' },
      { name: 'AASRA', contact: 'Call +91 98204 66726' },
    ],
  },
  AU: {
    country: 'Australia',
    lines: [
      { name: 'Lifeline', contact: 'Call 13 11 14' },
      { name: 'Beyond Blue', contact: 'Call 1300 22 4636' },
    ],
  },
  NZ: {
    country: 'New Zealand',
    lines: [{ name: '1737 Need to Talk', contact: 'Call or text 1737' }],
  },
  DE: {
    country: 'Germany',
    lines: [{ name: 'Telefonseelsorge', contact: 'Call 0800 111 0 111' }],
  },
  FR: {
    country: 'France',
    lines: [{ name: '3114', contact: 'Call 3114', note: 'National suicide prevention line' }],
  },
  ES: {
    country: 'Spain',
    lines: [{ name: 'Linea 024', contact: 'Call 024' }],
  },
  IT: {
    country: 'Italy',
    lines: [{ name: 'Telefono Amico', contact: 'Call 02 2327 2327' }],
  },
  NL: {
    country: 'Netherlands',
    lines: [{ name: '113 Zelfmoordpreventie', contact: 'Call 113 or 0800 0113' }],
  },
  BR: {
    country: 'Brazil',
    lines: [{ name: 'CVV', contact: 'Call 188' }],
  },
  MX: {
    country: 'Mexico',
    lines: [{ name: 'Linea de la Vida', contact: 'Call 800 911 2000' }],
  },
  ZA: {
    country: 'South Africa',
    lines: [{ name: 'SADAG', contact: 'Call 0800 567 567' }],
  },
  SG: {
    country: 'Singapore',
    lines: [{ name: 'Samaritans of Singapore', contact: 'Call 1767' }],
  },
  JP: {
    country: 'Japan',
    lines: [{ name: 'TELL Lifeline', contact: 'Call 03-5774-0992' }],
  },
};

export function crisisResourcesFor(countryCode?: string | null): CrisisResource {
  if (!countryCode) return FALLBACK;
  return RESOURCES[countryCode.toUpperCase()] ?? FALLBACK;
}

/**
 * The crisis message itself. Human-written, never generated - the AI coach
 * response is overridden entirely when this path fires.
 */
export function crisisMessage(countryCode?: string | null): string {
  const resource = crisisResourcesFor(countryCode);
  const lines = resource.lines
    .map((line) => `  ${line.name}: ${line.contact}${line.note ? ` (${line.note})` : ''}`)
    .join('\n');

  return [
    'It sounds like you are going through something really tough. You do not have to handle this alone.',
    '',
    'If you are thinking about harming yourself, please reach out to someone who can help right now:',
    '',
    lines,
    '',
    'If you are in immediate danger, please contact your local emergency services.',
    '',
    'Your sprint is paused. It will be here whenever you want to come back to it, and there is no clock running on that.',
  ].join('\n');
}

/** Geolocation from the CDN edge. Vercel supplies this header. */
export function countryFromRequest(req: Request): string | null {
  return (
    req.headers.get('x-vercel-ip-country') ||
    req.headers.get('cf-ipcountry') ||
    req.headers.get('x-country-code') ||
    null
  );
}
