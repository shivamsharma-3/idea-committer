import { marketingMeta } from '@/lib/marketing-meta';
import Link from 'next/link';
import { LegalPage, Section } from '@/components/legal-page';
import { Measurement } from '@/components/measurement';

export const metadata = marketingMeta(
  '/privacy',
  'Privacy',
  'How we use your data and how to manage it.',
);

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy" updated="19 December 2026">
      <Section title="Your ideas and work">
        <p>
          You can score an idea without an account. We store the idea, answers and results with a
          browser session identifier. Generating ideas also saves the preferences you enter and
          suggested ideas. When you sign in through a link for a specific score, we connect that
          score to your account. Scoring while signed in saves the score to your account.
        </p>
        <p>
          For sprints we store your email, settings, plan, task progress, proof and feedback. Get
          Users can store product details, outreach drafts, prospect contacts and experiments. Only
          add information you have permission to share. Avoid passwords, sensitive documents and
          private credentials in proof links.
        </p>
      </Section>
      <Section title="Who can see your work">
        <p>
          Sprint writing and proof are private by default. An accountability partner can see
          progress after accepting an invitation. Anyone with the invitation link can use it. Revoke
          the link in My accountability if you no longer want to share.
        </p>
        <p>
          If you choose Public and end a sprint early, your display name, idea, progress and reason
          for stopping may appear on the Wall after moderation. Visitors can read and copy public
          information. You can hide the entry and manage offers from My accountability.
        </p>
        <p>
          Service administrators can manage accounts and review reported content, flagged excerpts
          and safety incidents. We record product events such as sprint launches, task completion
          and moderation decisions.
        </p>
      </Section>
      <Section title="Service providers">
        <p>
          Hosting and database providers process app requests and records. Email providers receive
          message content and delivery addresses. AI and moderation providers may process relevant
          ideas, goals, answers, proof and campaign information to generate suggestions or review
          submissions. Link checks can request the URL you submit. Error reporting, if configured,
          receives limited diagnostic information.
        </p>
        <p>
          Choose task and recovery reminders in{' '}
          <Link className="link" href="/notifications">
            Notifications
          </Link>
          . Sign-in messages and important sprint confirmations are separate.
        </p>
      </Section>
      <div id="measurement">
        <Section title="Browser storage and measurement">
          <p>
            Cookies keep you signed in and help link a new score to your account. Your browser
            stores your theme and measurement choice, and keeps a scoring ID for this tab. The site
            processes network addresses for requests and rate limits. We store a hashed identifier
            for those limits.
          </p>
          <p>
            We count views of selected pages by hour, page category and referring site. We exclude
            admin, partner and email action pages. Optional visitor details use a random tab
            identifier, country when available, device type, browser and operating system. Switching
            this off stops future detailed views. Earlier records remain.
          </p>
          <Measurement />
        </Section>
      </div>
      <Section title="Access, deletion and retention">
        <p>
          In{' '}
          <Link className="link" href="/account">
            Account and privacy
          </Link>{' '}
          you can download your account data, sign out everywhere or request permanent removal.
          Export files can contain personal information. Keep your copy private.
        </p>
        <p>
          Deletion removes your login, saved scores, profile, campaign records and private sprint
          content. Public entries are hidden. The service retains records such as sprint outcomes,
          restrictions, and safety or abuse reports. Separate anonymous submissions, previously sent
          emails, provider logs and backups may remain. We haven’t set a single retention period for
          all records.
        </p>
        <p>
          Sign-in links expire after one hour and can be used once. On a shared device sign out and
          close the browser when you finish. For questions or help with data requests, email{' '}
          <a className="link" href="mailto:ideacommitter@gmail.com">
            ideacommitter@gmail.com
          </a>
          .
        </p>
      </Section>
    </LegalPage>
  );
}
