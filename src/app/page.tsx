import Link from 'next/link';
import { ArrowRight, Ban, Eye, Layers, ShieldCheck, Sparkles, Timer } from 'lucide-react';
import { loadStats } from '@/lib/stats';
import { prisma } from '@/lib/prisma';
import { HeroField } from '@/components/hero-field';
import { LiveCount } from '@/components/marketing/live-count';
import { PhaseCurve } from '@/components/marketing/phase-curve';
import { SampleTask } from '@/components/marketing/sample-task';
import { FlowDiagram } from '@/components/marketing/flow-diagram';

export const dynamic = 'force-dynamic';

/**
 * The landing page.
 *
 * Answers, in order: what is this, why would I need it, what exactly happens
 * if I sign up, and what does it cost me. Browsing lives at /ideas — a cold
 * visitor should not land in a filter bar.
 *
 * The editorial ground from the original design, with the empty areas filled:
 * a live 3D lattice behind the hero, drawn diagrams instead of bullet lists,
 * and a real generated task shown in device chrome.
 */

async function loadIdeaCount() {
  try {
    return await prisma.ideaLibrary.count({ where: { isActive: true } });
  } catch {
    return 0;
  }
}

const DIFFERENCES = [
  {
    icon: ShieldCheck,
    tone: 'text-primary bg-primary/10',
    label: 'Proof, not self-report',
    body: 'Most tools take your word for it. Here a task closes when the evidence matches the deliverable, and "I did it" is not evidence.',
  },
  {
    icon: Sparkles,
    tone: 'text-primary bg-primary/10',
    label: 'The plan is written for you',
    body: 'Not a template. The tasks, tools and resources are generated from your idea, your skills, your budget and your hours.',
  },
  {
    icon: Layers,
    tone: 'text-ochre bg-ochre/12',
    label: 'It gets harder on purpose',
    body: 'Tone and strictness escalate across four phases. Day two is gentle because you have earned nothing yet. Day thirty is not.',
  },
  {
    icon: Timer,
    tone: 'text-moss bg-moss/12',
    label: 'Three skips, and they are real',
    body: 'Illness, family emergency and mental health are approved instantly, without questions. "Not feeling it" gets a thirty-minute version of the task instead.',
  },
  {
    icon: Ban,
    tone: 'text-clay bg-clay/12',
    label: 'Building stops before the end',
    body: 'The last quarter is acquisition only. No more features. Named communities, exact post titles, real outreach. Shipping without users is not finishing.',
  },
  {
    icon: Eye,
    tone: 'text-primary bg-primary/10',
    label: 'Private unless you choose otherwise',
    body: 'Private is the default. Cohort shows nine other people your status. Public puts it on the internet. You choose before you start, and it cannot change after.',
  },
] as const;

export default async function LandingPage() {
  const [stats, ideaCount] = await Promise.all([loadStats(), loadIdeaCount()]);

  return (
    <div>
      {/* ================= HERO ================= */}
      <section className="relative overflow-hidden">
        <div className="mesh pointer-events-none absolute inset-0" />

        {/* The lattice from the original design, bled off the right edge. */}
        <div
          className="pointer-events-none absolute -right-[14%] -top-[8%] hidden h-[40rem] w-[40rem] opacity-[0.62] lg:block dark:opacity-45"
          aria-hidden
        >
          <HeroField />
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_32%,hsl(var(--background))_74%)]" />
        </div>

        <div className="relative mx-auto w-full max-w-measure px-6 pb-16 pt-20 sm:pb-24 sm:pt-28">
          <p className="eyebrow enter">A commitment device, not a to-do list</p>

          <h1
            className="display enter mt-6 max-w-[15ch] text-balance text-[clamp(2.75rem,8vw,5.5rem)] leading-[1.02]"
            style={{ '--reveal-delay': '60ms' } as React.CSSProperties}
          >
            Finish what you <span className="text-rich">keep starting</span>
          </h1>

          <div
            className="enter mt-10 grid max-w-[58rem] gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,19rem)] md:items-end"
            style={{ '--reveal-delay': '140ms' } as React.CSSProperties}
          >
            <p className="max-w-[46ch] text-[1.0625rem] leading-relaxed text-muted-foreground">
              You do not need more motivation. You need a structure that makes quitting harder
              than continuing. Pick something real to build, get a day-by-day plan with a
              deliverable on every day, and prove each one before the next unlocks.
            </p>

            <div>
              <Link
                href="/ideas"
                className="block-ink group flex w-full items-center justify-between rounded-xl px-6 py-4 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-float"
              >
                <span className="font-mono text-[0.8125rem] uppercase tracking-[0.13em]">
                  Start with an idea
                </span>
                <ArrowRight className="size-4 transition-transform duration-300 group-hover:translate-x-1" />
              </Link>
              <p className="mt-3 text-center font-mono text-[0.6875rem] uppercase tracking-[0.12em] text-muted-foreground">
                Free · No account to browse or score
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ================= LIVE NUMBERS ================= */}
      <section className="border-y border-border/60 bg-muted/30">
        <div className="mx-auto grid w-full max-w-measure grid-cols-2 divide-x divide-border/60 sm:grid-cols-4">
          <LiveCount label="Ideas researched" value={ideaCount} accent="primary" />
          <LiveCount label="Sprints started" value={stats.started} />
          <LiveCount label="Completed" value={stats.completed} accent="moss" />
          <LiveCount
            label="Quit or failed"
            value={stats.quit}
            accent="clay"
            note={stats.meaningful ? undefined : 'Too few to rate'}
          />
        </div>
      </section>

      {/* ================= THE PROBLEM ================= */}
      <section className="reveal mx-auto w-full max-w-measure px-6 py-20 sm:py-28">
        <p className="eyebrow">01 — The problem</p>
        <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-16">
          <h2 className="display-lower text-balance text-[clamp(1.875rem,4.2vw,3rem)]">
            Abandoning something is not a discipline failure. It is a{' '}
            <span className="text-clay">design failure</span>.
          </h2>
          <div className="space-y-5 text-[1rem] leading-relaxed text-muted-foreground">
            <p>
              Projects do not die because people stop caring. They die in the gap between
              intention and the next concrete action, and that gap widens every day nobody
              checks.
            </p>
            <p>
              A to-do list closes when you tick it. A course finishes whether or not you built
              anything. A goal tracker believes whatever you type into it. None of them notice
              the week you quietly stopped opening the file.
            </p>
            <p className="rounded-xl border-l-2 border-primary bg-primary/[0.05] p-4 text-foreground">
              This one notices on the first day, tells you what it costs, and does not move on
              until the work exists.
            </p>
          </div>
        </div>
      </section>

      {/* ================= HOW IT WORKS ================= */}
      <section className="reveal mx-auto w-full max-w-measure px-6 pb-20 sm:pb-28">
        <p className="eyebrow">02 — How it works</p>
        <h2 className="display mt-5 text-[clamp(2rem,5vw,3.25rem)]">Five steps</h2>
        <div className="mt-10">
          <FlowDiagram />
        </div>
      </section>

      {/* ================= A REAL TASK ================= */}
      <section className="relative border-y border-border/60 bg-muted/25">
        <div className="dotfield pointer-events-none absolute inset-0 opacity-50" />
        <div className="reveal relative mx-auto w-full max-w-measure px-6 py-20 sm:py-28">
          <p className="eyebrow">03 — What a day looks like</p>
          <div className="mt-8 grid gap-12 lg:grid-cols-[minmax(0,19rem)_minmax(0,1fr)]">
            <div>
              <h2 className="display-lower text-[clamp(1.75rem,3.6vw,2.375rem)]">
                Every day is one task with one checkable outcome.
              </h2>
              <p className="mt-5 text-[0.9375rem] leading-relaxed text-muted-foreground">
                This is a real task from a generated plan, unedited. Note the deliverable: it is
                written so a reviewer can hold it against a screenshot and say yes or no.
                &ldquo;Landing page looks good&rdquo; would fail that test. This does not.
              </p>
              <p className="mt-4 text-[0.9375rem] leading-relaxed text-muted-foreground">
                The strip along the top is the sprint so far — fourteen verified, one missed,
                today in amber, the rest locked.
              </p>
            </div>
            <SampleTask />
          </div>
        </div>
      </section>

      {/* ================= THE PHASES ================= */}
      <section className="reveal mx-auto w-full max-w-measure px-6 py-20 sm:py-28">
        <p className="eyebrow">04 — It escalates</p>
        <div className="mt-8 grid gap-12 lg:grid-cols-[minmax(0,21rem)_minmax(0,1fr)]">
          <div>
            <h2 className="display-lower text-[clamp(1.75rem,3.6vw,2.375rem)]">
              Gentle at the start. <span className="text-ochre">Blunt at the end.</span>
            </h2>
            <p className="mt-5 text-[0.9375rem] leading-relaxed text-muted-foreground">
              Pressure on day two is noise; you have not built anything to lose yet. Pressure on
              day thirty is information. Tone, proof strictness and the cost of a missed day all
              scale across four phases.
            </p>
            <p className="mt-5 rounded-xl border border-primary/25 bg-primary/[0.05] p-4 text-[0.875rem] leading-relaxed">
              One exception overrides all of it. If you write something that suggests you are
              struggling, every bit of this stops, the sprint pauses, and a person is alerted.
            </p>
          </div>
          <PhaseCurve />
        </div>
      </section>

      {/* ================= DIFFERENCES ================= */}
      <section className="reveal mx-auto w-full max-w-measure px-6 pb-20 sm:pb-28">
        <p className="eyebrow">05 — Why this is different</p>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {DIFFERENCES.map((item) => (
            <div key={item.label} className="card-rich p-6">
              <span className={`grid size-10 place-items-center rounded-full ${item.tone}`}>
                <item.icon className="size-[1.125rem]" />
              </span>
              <h3 className="display-lower mt-4 text-[1.125rem]">{item.label}</h3>
              <p className="mt-2.5 text-[0.875rem] leading-relaxed text-muted-foreground">
                {item.body}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* ================= HONEST ================= */}
      <section className="relative border-y border-border/60 bg-muted/25">
        <div className="reveal mx-auto w-full max-w-measure px-6 py-20 sm:py-28">
          <p className="eyebrow">06 — What it costs you</p>
          <div className="mt-8 grid gap-12 lg:grid-cols-2">
            <div className="space-y-5 text-[0.9375rem] leading-relaxed">
              <p className="display-lower text-[clamp(1.75rem,3.6vw,2.375rem)]">
                Nothing, in money.
              </p>
              <p className="text-muted-foreground">
                Scoring an idea needs no account. Running a sprint needs an email address and no
                password. There is no card at any point, no advertising, and nothing is sold on.
              </p>
              <p className="text-muted-foreground">
                What it costs is the right to change your mind quietly. Your commitment and your
                privacy level are fixed once the sprint starts. If you chose Cohort or Public and
                you walk away, that is on the record, in your own words, and you cannot start
                again for ninety days.
              </p>
              <p className="rounded-xl border-l-2 border-clay bg-clay/[0.06] p-4">
                That is the mechanism. It is disclosed in writing before you launch.
              </p>
            </div>

            <div className="card-rich p-6 sm:p-8">
              <p className="eyebrow-muted">Not on offer</p>
              <ul className="mt-5 space-y-4">
                {[
                  'Streak badges you can protect by doing nothing.',
                  'A leaderboard, a rank, or any comparison to another person.',
                  'Congratulating you for a task you did not do.',
                  'Sharing anything you wrote unless you chose Public before starting.',
                  'Any way to hide a quit you already published.',
                ].map((line) => (
                  <li key={line} className="flex gap-3 text-[0.875rem] leading-relaxed">
                    <span className="mt-[0.45rem] size-1.5 shrink-0 rounded-full bg-clay" />
                    <span className="text-muted-foreground">{line}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* ================= CTA ================= */}
      <section className="relative overflow-hidden">
        <div className="mesh pointer-events-none absolute inset-0" />
        <div className="relative mx-auto w-full max-w-measure px-6 py-24 sm:py-32">
          <h2 className="display text-[clamp(2.25rem,6.5vw,4.75rem)] leading-[1.02]">
            Pick one thing.
            <br />
            <span className="text-rich">Finish it.</span>
          </h2>

          <div className="mt-10 flex flex-col gap-4 sm:flex-row sm:items-center">
            <Link
              href="/ideas"
              className="block-ink group inline-flex items-center justify-between gap-10 rounded-xl px-7 py-5 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-float"
            >
              <span className="font-mono text-[0.8125rem] uppercase tracking-[0.13em]">
                Browse {ideaCount > 0 ? `${ideaCount} researched ideas` : 'the idea library'}
              </span>
              <ArrowRight className="size-4 transition-transform duration-300 group-hover:translate-x-1" />
            </Link>

            <Link
              href="/wall"
              className="inline-flex items-center justify-center gap-3 rounded-xl border border-border px-7 py-5 font-mono text-[0.8125rem] uppercase tracking-[0.13em] transition-all duration-300 hover:-translate-y-0.5 hover:border-foreground/25 hover:bg-muted"
            >
              See who did not
            </Link>
          </div>

          <p className="mt-8 max-w-[52ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
            The wall is not a threat. It is the honest denominator behind the completion rate at
            the top of this page, and it is the reason that number means anything.
          </p>
        </div>
      </section>
    </div>
  );
}
