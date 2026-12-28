import { marketingMeta } from '@/lib/marketing-meta';
import Link from 'next/link';
import { LegalPage, List, Section } from '@/components/legal-page';

export const metadata = marketingMeta(
  '/terms',
  'Terms',
  'The terms you agree to by using Off Paper.',
);

export default function TermsPage() {
  return (
    <LegalPage title="Terms of Service" updated="31 August 2026">
      <Section title="What this service is">
        <p>
          Off Paper scores an idea, then runs a 30-day sprint where we email you one question a day
          and an AI coach replies to what you write. It is a structure for finishing things. It is
          not therapy, not medical or mental-health care, not legal advice, and not financial
          advice.
        </p>
        <p>You must be at least 16 to use it. One account per person.</p>
      </Section>

      <Section title="Your account">
        <p>
          A sprint needs only an email address. There is no password: you sign in through a link we
          email you, which expires an hour after it is sent and works once. Anyone with access to
          your inbox can therefore reach your account, so keep your inbox secure. Tell us if you
          think someone else has.
        </p>
      </Section>

      <Section title="What you commit to, and what we do about it">
        <p>
          Your commitment is yours. We do not verify it at this tier, we take your word for it at
          the last day, and nothing here is enforceable against you. You can quit any sprint at any
          time from your dashboard, instantly, with no penalty and no attempt to talk you out of it.
        </p>
        <p>
          Two things are fixed once a sprint starts: the commitment text and the privacy level. That
          is the mechanism working as designed, not a limitation we intend to remove.
        </p>
      </Section>

      <Section title="What you write">
        <p>
          You keep ownership of everything you write. You give us permission to store it, to send
          the relevant parts to our AI provider to generate coach replies and summaries, and to
          display it at the privacy level you chose. If you chose Public, you are choosing to
          publish it.
        </p>
        <p>Do not post content that is:</p>
        <List
          items={[
            'illegal, or that encourages someone else to break the law',
            'harassing, hateful, or targeted at a private individual',
            'sexual content, spam, or advertising',
            'someone else’s personal information',
          ]}
        />
        <p>
          Automated moderation runs over everything before it appears anywhere, and flagged content
          is held for a person to review within 24 hours. Public posts can be reported by anyone,
          and a reported post comes down within seven days if we have not reviewed it sooner. We can
          remove content or close an account for breaking these rules, and we will tell you what
          happened and why.
        </p>
      </Section>

      <Section title="Brutal Mode and money">
        <p>
          Brutal Mode is not available. When it launches it will work as a commitment contract: your
          own deposit, held in escrow, returned to you if a human witness verifies you finished, or
          donated to a charity you chose in advance if they do not. There is no pool, no prize, and
          no one wins your money. We do not take a cut of deposits.
        </p>
        <p>
          Nothing on the site charges you anything today. Choosing an anti-charity during setup
          stores a preference and moves no money. Specific deposit, refund and donation terms will
          be published, and separately agreed to, before that tier opens.
        </p>
      </Section>

      <Section title="Availability">
        <p>
          We run this as reliably as we can and make no promise of uninterrupted service. If we are
          down at the end of your sprint, we extend your deadline by the length of the outage. If
          our AI provider is down, you get a written-by-us reply and the sprint keeps running.
        </p>
      </Section>

      <Section title="If something goes wrong">
        <p>
          The service is provided as-is, without warranties. To the extent the law allows, we are
          not liable for indirect or consequential loss, and our total liability to you is limited
          to what you have paid us, which today is nothing.
        </p>
        <p>
          Nothing here limits liability we are not permitted to limit, and if you are a consumer,
          your statutory rights are unaffected.
        </p>
      </Section>

      <Section title="A note on crisis">
        <p>
          If you write something that suggests you may be at risk of harming yourself, we will
          replace the coach reply with crisis resources, pause your sprint, and alert a person on
          our team. We are not an emergency service. If you are in immediate danger, contact your
          local emergency number.
        </p>
      </Section>

      <Section title="Ending things">
        <p>
          Delete your account whenever you like, from your dashboard. We may close an account that
          breaks these terms. If we change these terms materially we will email anyone with an
          active sprint before the change takes effect.
        </p>
        <p>
          Questions go to{' '}
          <a className="underline underline-offset-4" href="mailto:ideacommitter@gmail.com">
            ideacommitter@gmail.com
          </a>
          . What we do with your data is set out in the{' '}
          <Link className="underline underline-offset-4" href="/privacy">
            Privacy Policy
          </Link>
          .
        </p>
      </Section>
    </LegalPage>
  );
}
