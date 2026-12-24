import Link from 'next/link';
import {
  ArrowUpRight,
  ChartNoAxesColumn,
  Clock3,
  Compass,
  LockKeyhole,
  Paperclip,
  CalendarClock,
  Signpost,
} from 'lucide-react';
import {
  BAN_DAYS,
  MAX_PAUSE_DAYS,
  MAX_SPRINT_DAYS,
  MIN_SPRINT_DAYS,
  REVIEW_WINDOW_HOURS,
  SERIOUSNESS,
  rulesFor,
} from '@/lib/phases';
import type { LiveStats } from '@/lib/stats';
import { SprintRoute } from './sprint-route';
import styles from './commitment-guide.module.css';

export function CommitmentGuide({ stats }: { stats: LiveStats }) {
  const later = rulesFor('GRIND');
  const questions = [
    {
      icon: Compass,
      title: 'Can I try it without signing up?',
      answer: (
        <>
          Yes. Answer four questions to preview your first task for free and see when you’ll start
          reaching out to potential users.
          <Link href="/begin" className={styles.preview}>
            Preview day one <ArrowUpRight aria-hidden size={16} />
          </Link>
        </>
      ),
    },
    {
      icon: Clock3,
      title: 'How much time do I need?',
      answer: (
        <>
          Start with 15–30 minutes a day or set aside two hours or more. Choose {MIN_SPRINT_DAYS} to{' '}
          {MAX_SPRINT_DAYS} days in setup. The plan starts small, moves into building and testing,
          then ends with outreach.
        </>
      ),
    },
    {
      icon: Paperclip,
      title: 'What counts as proof?',
      answer: (
        <>
          <p>
            Each task asks for a specific result, such as a link, a note or a short recording. If
            you need to try again, the check tells you what to fix.
          </p>
          <div className={styles.example}>
            <strong>Weekend hikes newsletter · Day 3</strong>
            Share the live signup page so someone can enter their email and subscribe.
          </div>
        </>
      ),
    },
    {
      icon: CalendarClock,
      title: 'What if I miss a day?',
      answer: (
        <>
          <p>
            A missed day stays on your record. In the first two stages,{' '}
            {rulesFor('BUILDING').missesBeforeReview} misses in a row trigger a review. In the last
            two, {later.missesBeforeReview} trigger a review and {later.missesBeforeFailure} end the
            sprint.
          </p>
          <p>You have {REVIEW_WINDOW_HOURS} hours to respond to a review.</p>
          <p>
            Need a break? You can pause once for up to {MAX_PAUSE_DAYS} days from your dashboard.
          </p>
        </>
      ),
    },
    {
      icon: LockKeyhole,
      title: 'Who can see my progress?',
      answer: (
        <>
          <p>Your proof stays private. Choose one setting for the whole sprint.</p>
          <ul className={styles.options}>
            <li>
              <strong>Private</strong> Only you see your progress.
            </li>
            <li>
              <strong>Accountable</strong> One partner can see your day, progress and missed days.
            </li>
            <li>
              <strong>Public</strong> If you quit, your display name, idea, stopping day and reason
              may appear on the{' '}
              <Link className="link" href="/wall">
                Wall of Quitters
              </Link>
              .
            </li>
          </ul>
        </>
      ),
    },
    {
      icon: Signpost,
      title: 'Can I stop and start again?',
      answer: (
        <>
          Choose “{SERIOUSNESS.EXPLORING.label}” to quit without a waiting period. With “
          {SERIOUSNESS.WANT_IT.label}” or “{SERIOUSNESS.COMMITTED.label}”, quitting means waiting{' '}
          {BAN_DAYS} days to start another sprint, even in private.
        </>
      ),
    },
    {
      icon: ChartNoAxesColumn,
      title: 'How many sprints have people finished?',
      answer: stats.started ? (
        <>
          <dl className={styles.stats}>
            {(
              [
                ['Started', stats.started],
                ['Completed', stats.completed],
                ['Quit or failed', stats.quit],
              ] as const
            ).map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd className="display">{value.toLocaleString('en-US')}</dd>
              </div>
            ))}
          </dl>
          The total includes sprints still in progress.
        </>
      ) : (
        'There are no sprint results to show yet.'
      ),
    },
  ];
  return (
    <section id="before-you-commit" aria-labelledby="commitment-title" className={styles.guide}>
      <div className={styles.intro}>
        <p className="eyebrow">Sprint guide</p>
        <h2 id="commitment-title" className="display">
          Before you <em>commit.</em>
        </h2>
        <SprintRoute />
      </div>
      <div className={styles.questions}>
        {questions.map(({ icon: Icon, title, answer }, index) => (
          <details key={title} name="commitment-guide" open={index === 0}>
            <summary>
              <Icon aria-hidden size={19} strokeWidth={1.65} />
              {title}
              <span aria-hidden className={styles.toggle} />
            </summary>
            <div className={styles.answer}>{answer}</div>
          </details>
        ))}
      </div>
    </section>
  );
}
