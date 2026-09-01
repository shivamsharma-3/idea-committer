import Link from 'next/link';
import { ArrowRight, Ban, Eye, Layers, ShieldCheck, Sparkles, Timer } from 'lucide-react';
import { loadStats } from '@/lib/stats';
import { prisma } from '@/lib/prisma';
import { HeroField } from '@/components/hero-field';
import { LiveCount } from '@/components/marketing/live-count';
import { PhaseCurve } from '@/components/marketing/phase-curve';
import { SampleTask } from '@/components/marketing/sample-task';
import { FlowDiagram } from '@/components/marketing/flow-diagram';
import { Section } from '@/components/marketing/section';

export const dynamic = 'force-dynamic';

/**
 * The landing page.
 *
 * Written short on purpose. A visitor should understand what this is inside
 * about fifteen seconds, so every section states its point once and shows it
 * rather than explaining it twice. The diagrams carry the detail the prose
 * used to.
 *
 * Every section uses the same <Section> shell, so the vertical rhythm and the
 * eyebrow/heading/body structure are identical the whole way down.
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
    body: 'A task closes when the evidence matches the deliverable. "I did it" is not evidence.',
  },
  {
    icon: Sparkles,
    tone: 'text-primary bg-primary/10',
    label: 'Written for you',
    body: 'Not a template. Generated from your idea, your skills, your budget and your hours.',
  },
  {
    icon: Layers,
    tone: 'text-ochre bg-ochre/12',
    label: 'It escalates',
    body: 'Four phases. Day two is gentle because you have earned nothing yet. Day thirty is not.',
  },
  {
    icon: Timer,
    tone: 'text-moss bg-moss/12',
    label: 'Three real skips',
    body: 'Illness and emergencies are approved instantly, no questions. "Not feeling it" gets a thirty-minute task.',
  },
  {
    icon: Ban,
    tone: 'text-clay bg-clay/12',
    label: 'Building stops early',
    body: 'The last quarter is acquisition only. Shipping without users is not finishing.',
  },
  {
    icon: Eye,
    tone: 'text-primary bg-primary/10',
    label: 'Private by default',
    body: 'You choose who sees it before you start, and it cannot change after.',
  },
] as const;

const NOT_ON_OFFER = [
  'Streaks you can protect by doing nothing.',
  'Leaderboards or comparison to anyone else.',
  'Credit for a task you did not do.',
  'Any way to hide a quit you published.',
];

export default async function LandingPage() {
  const [stats, ideaCount] = await Promise.all([loadStats(), loadIdeaCount()]);

  return (
    <div>
      {/* ================= HERO ================= */}
      <section className="relative overflow-hidden">
        <div className="mesh pointer-events-none absolute inset-0" />

        <div className="relative mx-auto w-full max-w-measure px-6 pb-20 pt-20 sm:pb-28 sm:pt-28">
          <p className="eyebrow enter">A commitment device, not a to-do list</p>

          <h1
            className="display enter mt-6 max-w-[14ch] text-balance text-[clamp(2.75rem,7.5vw,5.25rem)] leading-[1.03]"
            style={{ '--reveal-delay': '60ms' } as React.CSSProperties}
          >
            Finish what you <span className="text-rich">keep starting</span>
          </h1>

          <div
            className="enter mt-12 grid gap-10 md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] md:items-center"
            style={{ '--reveal-delay': '140ms' } as React.CSSProperties}
          >
            <p className="max-w-[42ch] text-[1.0625rem] leading-relaxed text-muted-foreground">
              A day-by-day plan with one deliverable on every day. Prove each one before the next
              unlocks.
            </p>

            {/*
              The lattice is contained inside the CTA panel rather than bleeding
              off the page edge. It sits behind the button, clipped to the
              panel, so it reads as depth belonging to the action instead of a
              decoration escaping the frame.
            */}
            <div className="relative isolate flex min-h-[15rem] flex-col justify-end overflow-hidden rounded-2xl border border-border/70 bg-card/30 p-6 backdrop-blur-[2px]">
              {/* The lattice lives inside the panel, clipped by it, so it
                  reads as depth belonging to the action rather than as
                  decoration escaping off the page edge. */}
              <div className="pointer-events-none absolute inset-0 -z-10 scale-[1.45] opacity-90 dark:opacity-70">
                <HeroField intensity={2.6} />
              </div>
              <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_50%_38%,transparent_58%,hsl(var(--card)/0.55)_100%)]" />

              <Link href="/ideas" className="cta block-ink flex items-center justify-between px-6 py-4">
                <span className="font-mono text-[0.8125rem] uppercase tracking-[0.13em]">
                  Start with an idea
                </span>
                <ArrowRight className="size-4" data-arrow />
              </Link>

              <p className="mt-3 text-center font-mono text-[0.6875rem] uppercase tracking-[0.12em] text-muted-foreground">
                Free · No account needed
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ================= LIVE NUMBERS ================= */}
      <section className="border-y border-border/60 bg-muted/25">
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

      {/* ================= 01 — THE PROBLEM ================= */}
      <Section
        eyebrow="01 — The problem"
        heading={
          <>
            Abandoning something is a <span className="text-clay">design failure</span>, not a
            discipline failure.
          </>
        }
        lede="A to-do list closes when you tick it. A goal tracker believes whatever you type. Neither notices the week you stopped opening the file."
      >
        <p className="max-w-[46ch] rounded-xl border-l-2 border-primary bg-primary/[0.05] p-5 text-[1rem] leading-relaxed">
          This one notices on the first day, and does not move on until the work exists.
        </p>
      </Section>

      {/* ================= 02 — HOW IT WORKS ================= */}
      <Section eyebrow="02 — How it works" heading="Five steps" wide>
        <FlowDiagram />
      </Section>

      {/* ================= 03 — A REAL TASK ================= */}
      <Section
        eyebrow="03 — What a day looks like"
        heading="One task. One checkable outcome."
        lede="A real task from a generated plan, unedited. The deliverable is written so a reviewer can hold it against a screenshot and say yes or no."
        aside={<SampleTask />}
      />

      {/* ================= 04 — THE PHASES ================= */}
      <Section
        eyebrow="04 — It escalates"
        heading={
          <>
            Gentle at the start. <span className="text-ochre">Blunt at the end.</span>
          </>
        }
        lede="Pressure on day two is noise. Pressure on day thirty is information. Tone, proof strictness and the cost of a missed day all scale."
        aside={<PhaseCurve />}
      >
        <p className="rounded-xl border border-primary/25 bg-primary/[0.05] p-4 text-[0.875rem] leading-relaxed">
          One exception overrides all of it. If you write something that suggests you are
          struggling, this stops, the sprint pauses, and a person is alerted.
        </p>
      </Section>

      {/* ================= 05 — DIFFERENCES ================= */}
      <Section eyebrow="05 — Why this is different" heading="Six things it does differently" wide>
        <div className="grid gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-2 lg:grid-cols-3">
          {DIFFERENCES.map((item) => (
            <div key={item.label} className="bg-card p-6">
              <span className={`grid size-9 place-items-center rounded-full ${item.tone}`}>
                <item.icon className="size-[1.0625rem]" />
              </span>
              <h3 className="display-lower mt-4 text-[1.0625rem]">{item.label}</h3>
              <p className="mt-2 text-[0.875rem] leading-relaxed text-muted-foreground">
                {item.body}
              </p>
            </div>
          ))}
        </div>
      </Section>

      {/* ================= 06 — WHAT IT COSTS ================= */}
      <Section
        eyebrow="06 — What it costs you"
        heading="Nothing, in money."
        lede="No card, ever. What it costs is the right to change your mind quietly: your commitment and privacy level are fixed once you start."
        aside={
          <div className="surface p-6 sm:p-8">
            <p className="eyebrow-muted">Not on offer</p>
            <ul className="mt-5 space-y-3.5">
              {NOT_ON_OFFER.map((line) => (
                <li key={line} className="flex gap-3 text-[0.875rem] leading-relaxed">
                  <span className="mt-[0.45rem] size-1.5 shrink-0 rounded-full bg-clay" />
                  <span className="text-muted-foreground">{line}</span>
                </li>
              ))}
            </ul>
          </div>
        }
      >
        <p className="rounded-xl border-l-2 border-clay bg-clay/[0.06] p-5 text-[0.9375rem] leading-relaxed">
          Walk away from a public sprint and it goes on the record, in your own words, with a
          ninety-day cooldown. That is the mechanism, disclosed before you launch.
        </p>
      </Section>

      {/* ================= CTA ================= */}
      <section className="relative overflow-hidden border-t border-border/60">
        <div className="mesh pointer-events-none absolute inset-0" />
        <div className="relative mx-auto w-full max-w-measure px-6 py-24 sm:py-32">
          <h2 className="display max-w-[12ch] text-[clamp(2.25rem,6vw,4.25rem)] leading-[1.03]">
            Pick one thing. <span className="text-rich">Finish it.</span>
          </h2>

          <div className="mt-10 flex flex-col gap-3 sm:flex-row">
            <Link
              href="/ideas"
              className="cta block-ink inline-flex items-center justify-between gap-10 px-7 py-5"
            >
              <span className="font-mono text-[0.8125rem] uppercase tracking-[0.13em]">
                Browse {ideaCount > 0 ? `${ideaCount} ideas` : 'the library'}
              </span>
              <ArrowRight className="size-4" data-arrow />
            </Link>

            <Link
              href="/wall"
              className="cta cta-quiet inline-flex items-center justify-center gap-3 border border-border px-7 py-5 font-mono text-[0.8125rem] uppercase tracking-[0.13em] hover:border-foreground/25"
            >
              See who did not
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
