import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { loadStats } from '@/lib/stats';
import { prisma } from '@/lib/prisma';
import { Reveal } from '@/components/ui/reveal';
import { LiveCount } from '@/components/marketing/live-count';
import { PhaseCurve } from '@/components/marketing/phase-curve';
import { SampleTask } from '@/components/marketing/sample-task';

export const dynamic = 'force-dynamic';

/**
 * The landing page.
 *
 * Its job is to answer, in order: what is this, why would I need it, what
 * exactly happens if I sign up, and what does it cost me. Browsing lives at
 * /ideas now - a visitor who arrives cold should not land in a filter bar.
 *
 * The argument is made with the product's own numbers wherever they exist,
 * and with nothing at all where they do not. There are no invented
 * testimonials and no rounded-up statistics on this page.
 */

async function loadIdeaCount() {
  try {
    return await prisma.ideaLibrary.count({ where: { isActive: true } });
  } catch {
    return 0;
  }
}

const STEPS = [
  {
    n: '01',
    title: 'Pick something real',
    body: 'Choose from a researched library, let the AI build one around your skills and hours, or bring your own. Every library idea shows how many people tried it and how many quit before you commit.',
  },
  {
    n: '02',
    title: 'Get scored honestly',
    body: 'Five dimensions, out of 50. Clarity, fit to you, market evidence, speed to revenue, and the odds you finish. If the number says pick something else, it says so.',
  },
  {
    n: '03',
    title: 'Receive a real plan',
    body: 'Between 25 and 50 tasks across 14 to 45 days, sized to the hours you actually have. Every day names a tool, links the documentation, and defines what done looks like.',
  },
  {
    n: '04',
    title: 'Prove every single day',
    body: 'A screenshot, a live URL, or a recording. Reviewed against that day’s deliverable. The next task does not unlock until the current one is verified.',
  },
  {
    n: '05',
    title: 'Finish, or be on the record',
    body: 'Complete it and you have a shipped thing plus a report. Walk away from a public sprint and you go on the wall, in your own words, with a 90-day cooldown.',
  },
];

const DIFFERENCES = [
  {
    label: 'Proof, not self-report',
    body: 'Most habit tools take your word for it. Here a task closes when the evidence matches the deliverable, and "I did it" is not evidence.',
  },
  {
    label: 'The plan is written for you',
    body: 'Not a template. The tasks, the tools and the resources are generated from your idea, your skills, your budget and your hours.',
  },
  {
    label: 'It gets harder on purpose',
    body: 'Tone and strictness escalate across four phases. Day two is gentle because you have earned nothing yet. Day thirty is not.',
  },
  {
    label: 'Three skips, and they are real',
    body: 'Illness, family emergency and mental health are approved instantly, without questions or evidence. "Not feeling it" gets you a thirty-minute version of the task instead.',
  },
  {
    label: 'Building stops before the end',
    body: 'The last quarter of every sprint is acquisition only. No more features. Named communities, exact post titles, real outreach. Shipping without users is not finishing.',
  },
  {
    label: 'Private unless you choose otherwise',
    body: 'Private is the default. Cohort shows nine other people your status. Public puts it on the internet. You choose before you start and it cannot change after.',
  },
];

export default async function LandingPage() {
  const [stats, ideaCount] = await Promise.all([loadStats(), loadIdeaCount()]);

  return (
    <div className="mx-auto w-full max-w-measure border-x">
      {/* ================= HERO ================= */}
      <section className="relative px-4 pb-14 pt-16 sm:px-6 sm:pb-20 sm:pt-24">
        <p className="eyebrow wipe-in">A commitment device, not a to-do list</p>

        <h1 className="display mt-6 text-[clamp(2.75rem,10vw,7rem)]">
          <span className="block wipe-in" style={{ animationDelay: '60ms' }}>
            Finish
          </span>
          <span className="block wipe-in" style={{ animationDelay: '140ms' }}>
            what you
          </span>
          <span
            className="block wipe-in text-primary"
            style={{ animationDelay: '220ms' }}
          >
            keep starting
          </span>
        </h1>

        <div className="mt-10 grid gap-8 border-t pt-8 md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
          <p
            className="max-w-[46ch] text-[1.0625rem] leading-relaxed rise-in"
            style={{ animationDelay: '300ms' }}
          >
            You do not need more motivation. You need a structure that makes quitting harder than
            continuing. Pick something real to build, get a day-by-day plan with a deliverable on
            every day, and prove each one before the next unlocks.
          </p>

          <div className="rise-in" style={{ animationDelay: '380ms' }}>
            <Link
              href="/ideas"
              className="block-ink group flex w-full items-center justify-between px-5 py-4 transition-opacity hover:opacity-90"
            >
              <span className="font-mono text-[0.8125rem] uppercase tracking-[0.14em]">
                Start with an idea
              </span>
              <ArrowRight className="size-4 transition-transform duration-200 group-hover:translate-x-1" />
            </Link>
            <p className="mt-3 font-mono text-[0.6875rem] uppercase tracking-[0.12em] text-muted-foreground">
              Free · No account to browse or score
            </p>
          </div>
        </div>
      </section>

      {/* ================= LIVE NUMBERS ================= */}
      <section className="grid grid-cols-2 border-t sm:grid-cols-4">
        <LiveCount label="Ideas researched" value={ideaCount} />
        <LiveCount label="Sprints started" value={stats.started} />
        <LiveCount label="Completed" value={stats.completed} />
        <LiveCount
          label="Quit or failed"
          value={stats.quit}
          note={stats.meaningful ? undefined : 'Too few to rate'}
        />
      </section>

      {/* ================= THE PROBLEM ================= */}
      <Reveal as="section" className="border-t px-4 py-16 sm:px-6 sm:py-24">
        <p className="eyebrow">01 — The problem</p>
        <div className="mt-8 grid gap-10 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <h2 className="display-lower text-[clamp(1.75rem,4.5vw,3rem)]">
            Abandoning something is not a discipline failure. It is a design failure.
          </h2>
          <div className="space-y-5 text-[0.9375rem] leading-relaxed text-muted-foreground">
            <p>
              Projects do not die because people stop caring. They die in the gap between
              intention and the next concrete action, and that gap widens every day nobody checks.
            </p>
            <p>
              A to-do list closes when you tick it. A course finishes whether or not you built
              anything. A goal tracker believes whatever you type into it. None of them notice the
              week you quietly stopped opening the file.
            </p>
            <p className="text-foreground">
              This one notices on the first day, tells you what it costs, and does not move on
              until the work exists.
            </p>
          </div>
        </div>
      </Reveal>

      {/* ================= HOW IT WORKS ================= */}
      <Reveal as="section" className="border-t px-4 py-16 sm:px-6 sm:py-24">
        <p className="eyebrow">02 — How it works</p>
        <h2 className="display mt-6 text-[clamp(2rem,6vw,4rem)]">Five steps</h2>

        <ol className="mt-12 border-t">
          {STEPS.map((step) => (
            <li
              key={step.n}
              className="group grid gap-3 border-b py-7 md:grid-cols-[5rem_minmax(0,18rem)_minmax(0,1fr)] md:gap-8"
            >
              <span className="stat text-[1.5rem] text-muted-foreground transition-colors group-hover:text-primary">
                {step.n}
              </span>
              <h3 className="display-lower text-[1.375rem]">{step.title}</h3>
              <p className="max-w-[62ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
                {step.body}
              </p>
            </li>
          ))}
        </ol>
      </Reveal>

      {/* ================= A REAL TASK ================= */}
      <Reveal as="section" className="border-t px-4 py-16 sm:px-6 sm:py-24">
        <p className="eyebrow">03 — What a day looks like</p>
        <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
          <div>
            <h2 className="display-lower text-[clamp(1.75rem,4vw,2.5rem)]">
              Every day is one task with one checkable outcome.
            </h2>
            <p className="mt-5 text-[0.9375rem] leading-relaxed text-muted-foreground">
              This is a real task from a generated plan, unedited. Note the deliverable: it is
              written so a reviewer can hold it against a screenshot and say yes or no. &ldquo;Landing
              page looks good&rdquo; would fail that test. This does not.
            </p>
          </div>
          <SampleTask />
        </div>
      </Reveal>

      {/* ================= THE PHASES ================= */}
      <Reveal as="section" className="border-t px-4 py-16 sm:px-6 sm:py-24">
        <p className="eyebrow">04 — It escalates</p>
        <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
          <div>
            <h2 className="display-lower text-[clamp(1.75rem,4vw,2.5rem)]">
              Gentle at the start. Blunt at the end.
            </h2>
            <p className="mt-5 text-[0.9375rem] leading-relaxed text-muted-foreground">
              Pressure on day two is noise; you have not built anything to lose yet. Pressure on
              day thirty is information. Tone, proof strictness and the cost of a missed day all
              scale across four phases.
            </p>
            <p className="mt-4 text-[0.9375rem] leading-relaxed text-muted-foreground">
              One exception overrides all of it: if you write something that suggests you are
              struggling, every bit of this stops, the sprint pauses, and you get a person.
            </p>
          </div>
          <PhaseCurve />
        </div>
      </Reveal>

      {/* ================= DIFFERENCES ================= */}
      <Reveal as="section" className="border-t px-4 py-16 sm:px-6 sm:py-24">
        <p className="eyebrow">05 — Why this is different</p>
        <div className="mt-10 grid border-l border-t sm:grid-cols-2 lg:grid-cols-3">
          {DIFFERENCES.map((item) => (
            <div key={item.label} className="border-b border-r p-6">
              <h3 className="font-mono text-[0.75rem] uppercase tracking-[0.12em]">
                {item.label}
              </h3>
              <p className="mt-3 text-[0.875rem] leading-relaxed text-muted-foreground">
                {item.body}
              </p>
            </div>
          ))}
        </div>
      </Reveal>

      {/* ================= HONEST ================= */}
      <Reveal as="section" className="border-t px-4 py-16 sm:px-6 sm:py-24">
        <p className="eyebrow">06 — What it costs you</p>
        <div className="mt-8 grid gap-10 md:grid-cols-2">
          <div className="space-y-5 text-[0.9375rem] leading-relaxed">
            <p className="display-lower text-[1.5rem]">Nothing, in money.</p>
            <p className="text-muted-foreground">
              Scoring an idea needs no account. Running a sprint needs an email address and no
              password. There is no card at any point, no advertising, and nothing is sold on.
            </p>
            <p className="text-muted-foreground">
              What it does cost is the right to change your mind quietly. Your commitment and your
              privacy level are fixed once the sprint starts. If you chose Cohort or Public and
              you walk away, that is on the record, in your own words, and you cannot start again
              for ninety days.
            </p>
            <p>That is the mechanism. It is disclosed in writing before you launch.</p>
          </div>

          <div className="cell p-6">
            <p className="eyebrow">Not on offer</p>
            <ul className="mt-5 space-y-3 text-[0.875rem] leading-relaxed text-muted-foreground">
              {[
                'Streak badges you can protect by doing nothing.',
                'A leaderboard, a rank, or any comparison to another person.',
                'Congratulating you for a task you did not do.',
                'Sharing anything you wrote unless you chose Public before starting.',
                'Any way to hide a quit you already published.',
              ].map((line) => (
                <li key={line} className="flex gap-3">
                  <span className="stat select-none text-muted-foreground/60">—</span>
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Reveal>

      {/* ================= CTA ================= */}
      <section className="border-t px-4 py-20 sm:px-6 sm:py-28">
        <h2 className="display text-[clamp(2.25rem,8vw,5.5rem)]">
          Pick one thing.
          <br />
          <span className="text-primary">Finish it.</span>
        </h2>

        <div className="mt-10 flex flex-col gap-4 sm:flex-row sm:items-center">
          <Link
            href="/ideas"
            className="block-ink group inline-flex items-center justify-between gap-8 px-6 py-4 transition-opacity hover:opacity-90"
          >
            <span className="font-mono text-[0.8125rem] uppercase tracking-[0.14em]">
              Browse {ideaCount > 0 ? `${ideaCount} researched ideas` : 'the idea library'}
            </span>
            <ArrowRight className="size-4 transition-transform duration-200 group-hover:translate-x-1" />
          </Link>

          <Link
            href="/wall"
            className="inline-flex items-center gap-3 border px-6 py-4 font-mono text-[0.8125rem] uppercase tracking-[0.14em] transition-colors hover:bg-muted"
          >
            See who did not
          </Link>
        </div>

        <p className="mt-8 max-w-[52ch] text-[0.875rem] leading-relaxed text-muted-foreground">
          The wall is not a threat. It is the honest denominator behind the completion rate at the
          top of this page, and it is the reason that number means anything.
        </p>
      </section>
    </div>
  );
}
