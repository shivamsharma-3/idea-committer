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

const TASK_ANATOMY = [
  {
    label: 'Deliverable',
    body: 'Something that exists afterwards, not an amount of time spent.',
  },
  {
    label: 'Proof',
    body: 'Which formats close it: a screenshot, a live URL, a recording.',
  },
  {
    label: 'Tool',
    body: 'Named, and free wherever a free option genuinely does the job.',
  },
  {
    label: 'Lock',
    body: 'Tomorrow does not open until today has been verified.',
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

        <div className="relative mx-auto w-full max-w-measure px-6 pb-24 pt-20 sm:pb-28 sm:pt-24">
          {/*
            Top-aligned, not centred. The object's column is around 520px tall
            and the copy's is around 300, so centring pushed the eyebrow ~110px
            down the page and opened a dead band under the header.
          */}
          <div className="grid gap-x-12 gap-y-14 lg:grid-cols-12 lg:items-start">
            {/* ---- The argument ---- */}
            <div className="lg:col-span-7">
              <p className="eyebrow enter">A commitment device, not a to-do list</p>

              <h1
                className="display enter mt-6 max-w-[13ch] text-balance text-[clamp(2.75rem,7vw,5rem)] leading-[1.03]"
                style={{ '--reveal-delay': '60ms' } as React.CSSProperties}
              >
                Finish what you <span className="text-rich">keep starting</span>
              </h1>

              <p
                className="enter mt-8 max-w-[42ch] text-[1.0625rem] leading-relaxed text-muted-foreground"
                style={{ '--reveal-delay': '140ms' } as React.CSSProperties}
              >
                A day-by-day plan with one deliverable on every day. Prove each one before the
                next unlocks.
              </p>
            </div>

            {/*
              ---- The object, and the action beneath it ----

              The icosahedron has a column of its own rather than floating over
              the page as an absolute layer, which is what kept putting it half
              out of frame or on top of the button. It owns the right five
              columns; the call to action sits directly under it, at the right
              edge of the measure.
            */}
            <div
              className="enter lg:col-span-5"
              style={{ '--reveal-delay': '200ms' } as React.CSSProperties}
            >
              {/*
                Two boxes on purpose. The outer one is what the grid sees -
                26rem, fixed - and the inner canvas is deliberately larger than
                it and overflows in every direction. The projection scales off
                min(width, height), so this is the only way to grow the model
                without the button under it moving or the hero getting taller.
                Measured scale goes 202 -> 242 while the layout box shrinks.

                Horizontal overflow is held to 2rem a side: the canvas has to
                stay inside the viewport at the widest breakpoint, and the copy
                on the left has to stay clear of it.
              */}
              <div
                className="pointer-events-none relative -mx-16 hidden h-[26rem] lg:-mt-10 lg:block"
                aria-hidden
              >
                {/*
                  A radial mask on the canvas, not a background-coloured scrim
                  over it. The scrim only worked against a flat ground - here
                  there is a mesh gradient behind it, and in dark mode it
                  painted a visible disc. Masking fades the wireframe into
                  whatever is actually back there. Held wide and soft so it
                  feathers the outer nodes without clipping the structure, and
                  it is also what makes the vertical overflow invisible where
                  it passes behind the header.
                */}
                <div className="absolute -inset-y-20 -inset-x-8 [-webkit-mask-image:radial-gradient(circle_at_center,black_62%,transparent_97%)] [mask-image:radial-gradient(circle_at_center,black_62%,transparent_97%)]">
                  <HeroField />
                </div>
              </div>

              {/*
                Sized to its label rather than stretched across the column, and
                centred under the object rather than pinned to the column's
                left edge. The object's box carries a symmetric negative inline
                margin, so the column's centre line is also the object's - the
                button and the note below it sit on that axis.
              */}
              <div className="lg:-mt-4 lg:flex lg:flex-col lg:items-center">
                <Link
                  href="/ideas"
                  className="cta block-ink inline-flex items-center gap-6 border border-transparent px-6 py-3.5"
                >
                  <span className="cta-fill" aria-hidden />
                  <span
                    className="font-mono text-[0.78125rem] uppercase tracking-[0.13em]"
                    data-label
                  >
                    Start with an idea
                  </span>
                  <ArrowRight className="size-4" data-arrow />
                </Link>
                <p className="mt-4 font-mono text-[0.6875rem] uppercase tracking-[0.12em] text-muted-foreground lg:text-center">
                  Free · No account needed
                </p>
              </div>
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
        <p className="rise rise-3 border-l-2 border-primary bg-primary/[0.05] px-6 py-5 text-[1.0625rem] leading-relaxed sm:px-8 sm:py-6">
          This one notices on the first day, and does not move on until the work exists.
        </p>
      </Section>

      {/* ================= 02 — HOW IT WORKS ================= */}
      <Section
        eyebrow="02 — How it works"
        heading="Five steps"
        lede="From an idea you have actually scored to a plan you cannot quietly walk away from."
        wide
      >
        <FlowDiagram />
      </Section>

      {/* ================= 03 — A REAL TASK ================= */}
      <Section
        eyebrow="03 — What a day looks like"
        heading="One task. One checkable outcome."
        lede="A real task from a generated plan, unedited. Nothing on this card was written for this page."
        aside={<SampleTask />}
      >
        <div className="space-y-7">
          <p className="text-[1rem] leading-relaxed text-muted-foreground">
            Every day carries a deliverable written so a reviewer can hold it against a
            screenshot and answer yes or no. That is the whole trick: a task you can argue your
            way out of is a task you will argue your way out of.
          </p>

          <ul>
            {TASK_ANATOMY.map((item) => (
              <li
                key={item.label}
                className="grid grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)] items-baseline gap-4 border-b border-border/60 py-3.5 last:border-b-0"
              >
                <span className="font-mono text-[0.6875rem] uppercase tracking-[0.12em] text-muted-foreground">
                  {item.label}
                </span>
                <span className="text-[0.875rem] leading-relaxed">{item.body}</span>
              </li>
            ))}
          </ul>
        </div>
      </Section>

      {/* ================= 04 — THE PHASES ================= */}
      <Section
        eyebrow="04 — It escalates"
        heading={
          <>
            Gentle at the start. <span className="text-ochre">Blunt at the end.</span>
          </>
        }
        lede="Pressure on day two is noise. Pressure on day thirty is information."
        aside={<PhaseCurve />}
      >
        <div className="space-y-7">
          <p className="text-[1rem] leading-relaxed text-muted-foreground">
            Tone, proof strictness and the cost of a missed day all scale with how far in you
            are. Day two is gentle because you have earned nothing yet. Day thirty is not,
            because by then you have.
          </p>

          <p className="border border-primary/25 bg-primary/[0.05] px-5 py-4 text-[0.875rem] leading-relaxed">
            One exception overrides all of it. If you write something that suggests you are
            struggling, this stops, the sprint pauses, and a person is alerted.
          </p>
        </div>
      </Section>

      {/* ================= 05 — DIFFERENCES ================= */}
      <Section
        eyebrow="05 — Why this is different"
        heading="Six things it does differently"
        lede="Most of these are things a habit app could ship tomorrow and never does, because every one of them makes the product harder to enjoy."
        wide
      >
        <div className="stagger grid gap-px overflow-hidden border border-border bg-border sm:grid-cols-2 lg:grid-cols-3">
          {DIFFERENCES.map((item, index) => (
            <div
              key={item.label}
              style={{ '--i': index } as React.CSSProperties}
              className="bg-card p-6 transition-colors duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] hover:bg-muted/50"
            >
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
        lede="No card, ever. What it costs is the right to change your mind quietly."
        aside={
          <div className="surface p-6">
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
        <div className="space-y-7">
          <p className="text-[1rem] leading-relaxed text-muted-foreground">
            Your commitment level and your privacy level are both fixed the moment you start.
            Neither can be lowered afterwards, which is the only reason either one means
            anything.
          </p>

          <p className="border-l-2 border-clay bg-clay/[0.06] px-5 py-4 text-[0.9375rem] leading-relaxed">
            Walk away from a public sprint and it goes on the record, in your own words, with a
            ninety-day cooldown. That is the mechanism, disclosed before you launch.
          </p>
        </div>
      </Section>

      {/* ================= CTA ================= */}
      {/*
        Tighter than it was. This ran at py-32 with the footer adding another
        6rem of margin above itself, so the page appeared to end twice with a
        blank band in between.
      */}
      <section className="relative overflow-hidden border-t border-border/60">
        <div className="mesh pointer-events-none absolute inset-0" />
        <div className="relative mx-auto w-full max-w-measure px-6 py-20 sm:py-24">
          <div className="grid items-end gap-x-12 gap-y-10 lg:grid-cols-12">
            <h2 className="display text-[clamp(2.25rem,5.5vw,4rem)] leading-[1.03] lg:col-span-6">
              Pick one thing. <span className="text-rich">Finish it.</span>
            </h2>

            {/*
              Sized to their labels rather than stretched across the column.
              At full width these were the two largest objects on the page and
              read as a toolbar; the headline is meant to carry this section.
            */}
            <div className="flex flex-wrap items-center gap-3 lg:col-span-5 lg:col-start-8">
              {/* The transparent border keeps this the same height as the
                  outline button beside it, which carries a real one. */}
              <Link
                href="/ideas"
                className="cta block-ink inline-flex items-center gap-5 border border-transparent px-5 py-3"
              >
                <span className="cta-fill" aria-hidden />
                <span
                  className="font-mono text-[0.75rem] uppercase tracking-[0.13em]"
                  data-label
                >
                  Browse {ideaCount > 0 ? `${ideaCount} ideas` : 'the library'}
                </span>
                <ArrowRight className="size-3.5" data-arrow />
              </Link>

              <Link
                href="/wall"
                className="cta cta-quiet inline-flex items-center justify-center border border-border px-5 py-3 font-mono text-[0.75rem] uppercase tracking-[0.13em]"
              >
                <span className="cta-fill" aria-hidden />
                <span data-label>See who did not</span>
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
