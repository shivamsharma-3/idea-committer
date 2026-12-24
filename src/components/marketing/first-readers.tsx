'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ArrowUpRight, Mail, Reply } from 'lucide-react';
import styles from './landing.module.css';

const messages = [
  {
    label: 'Invitation',
    Icon: Mail,
    subject: 'A short hike for Saturday',
    copy: 'Hi Sam, you asked about easy hikes near town. I’m putting together a Friday email with one local trail, a map and a packing tip. Want to see the first one?',
  },
  {
    label: 'Follow-up',
    Icon: Reply,
    subject: 'How was the trail?',
    copy: 'Hi Sam, did you get out to Pine Ridge this weekend? I’m picking the next walk. Would you prefer a shorter route or one with a better view?',
  },
];

export function FirstReaders() {
  const [selected, setSelected] = useState(0);
  return (
    <section aria-labelledby="outreach-title" className={styles.outreach}>
      <div>
        <p className="eyebrow">First users</p>
        <h2 id="outreach-title" className={styles.heading}>
          Start with <em>one person.</em>
        </h2>
        <p className={styles.description}>
          Already built something? Get a seven-day plan to find potential users, write personal
          invitations and track replies. You send each message yourself.
        </p>
        <Link href="/get-users" className={styles.inlineLink}>
          Get users <ArrowUpRight aria-hidden size={17} />
        </Link>
      </div>
      <div className={styles.letter}>
        <div role="group" aria-label="Sample outreach" className={styles.switcher}>
          {messages.map(({ label, Icon }, i) => (
            <button
              key={label}
              type="button"
              aria-pressed={selected === i}
              onClick={() => setSelected(i)}
            >
              <Icon aria-hidden size={16} />
              {label}
            </button>
          ))}
        </div>
        <div className={styles.notes} aria-atomic="true" aria-live="polite">
          {messages.map(({ subject, copy }, i) => (
            <div key={subject} aria-hidden={i !== selected}>
              <p className={styles.subject}>{subject}</p>
              <p>{copy}</p>
            </div>
          ))}
        </div>
        <p className={styles.signature}>
          Weekend hikes newsletter <span>Example</span>
        </p>
      </div>
    </section>
  );
}
