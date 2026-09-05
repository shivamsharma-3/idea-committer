import Link from 'next/link';
import { ArrowRight, Ban, Eye, Layers, ShieldCheck, Sparkles, Timer } from 'lucide-react';
import { loadStats } from '@/lib/stats';
import { BAN_DAYS } from '@/lib/phases';
import { prisma } from '@/lib/prisma';
import { HeroField } from '@/components/hero-field';
import { ScrollObject } from '@/components/scroll-object';
import { LiveCount } from '@/components/marketing/live-count';
import { PhaseLadder } from '@/components/marketing/phase-ladder';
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
    label: 'Checked by a program',
    body: 'A script confirms the page is live or the repo has commits. Not an opinion you can argue with.',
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
    body: 'Four phases. The first days are gentle. The last quarter is not.',
  },
  {
    icon: Timer,
    tone: 'text-moss bg-moss/12',
    label: 'Three real skips',
    body: 'Illness and emergencies are approved instantly. "Not feeling it" gets a thirty-minute task.',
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
    body: 'Nobody sees it unless you name someone. Chosen before you start, and fixed after.',
  },
] as const;

const TASK_ANATOMY = [
  {
    label: 'Deliverable',
    body: 'Something that exists afterwards, not an amount of time spent.',
  },
  {
    label: 'Proof',
    body: 'A repo, a live page, a video or a document, and the checks that run against it.',
  },
  {
    label: 'Tool',
    body: 'Named, and free wherever a free option genuinely does the job.',
  },
  {
    label: 'Why',
    body: 'What this day needs, what needs it, and what breaks if you skip it.',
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
    <div className="relative">
      {/*
        Travels the length of the page on scroll, behind everything. First in
        the document so that every section paints over it - the sections are
        positioned but carry no z-index of their own, so paint order here is
        document order.
      */}
      <ScrollObject />

      {/* ================= HERO ================= */}
      <section className="relative overflow-hidden">
        <div className="mesh pointer-events-none absolute inset-0" />

        <div className="relative mx-auto w-full max-w-measure px-6 pb-16 pt-14 sm:pb-28 sm:pt-24">
          {/*
            ---- The object ----

            An absolute layer rather than a grid cell, because the button has
            to sit ON it. In the column version the object could only ever push
            the button below itself; here the two overlap, which is what gives
            the right-hand side a single mass instead of two stacked ones.

            At lg it runs from above the copy's first line down past the button
            and bleeds a little past the measure on the right. The radial mask
            keeps that bleed from reading as a crop - the wireframe is already
            transparent by the time it reaches the edge.

            From md it is smaller and centred on the hero instead. Tablets used
            to get nothing here at all, which left the right half of a 768px
            hero completely empty - the same dead column the sections were
            rebuilt to avoid. Below md the copy runs full width and there is no
            gap to fill, so it stays hidden.
          */}
          <div
            className="pointer-events-none absolute right-[-4%] top-1/2 hidden h-[20rem] w-[46%] -translate-y-1/2 md:block lg:right-[-7%] lg:top-[-1rem] lg:h-[36rem] lg:w-[62%] lg:translate-y-0"
            aria-hidden
            /* The travelling object launches from this box's centre. Marked
               rather than hard-coded, so the two cannot drift apart if the
               hero is ever laid out differently. */
            data-hero-object
          >
            <div className="absolute inset-0 [-webkit-mask-image:radial-gradient(circle_at_center,black_56%,transparent_93%)] [mask-image:radial-gradient(circle_at_center,black_56%,transparent_93%)]">
              <HeroField />
            </div>
          </div>

          <div className="relative grid gap-x-12 gap-y-12 lg:grid-cols-12 lg:items-start">
            {/* ---- The argument ---- */}
            <div className="lg:col-span-6">
              <p className="eyebrow enter">The execution layer for ideas you already have</p>

              <h1
                className="display enter mt-6 max-w-[13ch] text-balance text-[clamp(2.75rem,7vw,5rem)] leading-[1.03]"
                style={{ '--reveal-delay': '60ms' } as React.CSSProperties}
              >
                Finish what you <span className="text-rich">keep starting</span>
              </h1>

              <p
                className="enter mt-8 max-w-[40ch] text-[1.0625rem] leading-relaxed text-muted-foreground"
                style={{ '--reveal-delay': '140ms' } as React.CSSProperties}
              >
                Tell it what you have been meaning to build. It writes a day-by-day plan with
                one deliverable on every day, and checks each one before the next unlocks.
              </p>
            </div>

            {/*
              ---- The action ----

              Pushed down the column so it lands over the lower half of the
              object rather than beside its centre. The padding is what places
              it; there is nothing above it in this cell to do the job.
            */}
            <div
              className="enter lg:col-span-5 lg:col-start-8 lg:flex lg:flex-col lg:items-center lg:pt-[21rem]"
              style={{ '--reveal-delay': '200ms' } as React.CSSProperties}
            >
              <Link
                href="/begin"
                className="cta block-ink inline-flex items-center gap-6 border border-transparent px-6 py-3.5"
              >
                <span className="cta-fill" aria-hidden />
                <span
                  className="font-mono text-[0.78125rem] uppercase tracking-[0.13em]"
                  data-label
                >
                  Answer four questions
                </span>
                <ArrowRight className="size-4" data-arrow />
              </Link>
              <p className="mt-4 font-mono text-[0.6875rem] uppercase tracking-[0.12em] text-muted-foreground lg:text-center">
                Free · No account needed
              </p>
              <Link
                href="/ideas"
                className="mt-3 text-[0.875rem] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline lg:text-center"
              >
                Or browse ideas people have researched
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ================= LIVE NUMBERS ================= */}
      <section className="seam-top seam-bottom bg-muted/25">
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

      {/* ================= 01  THE PROBLEM ================= */}
      <Section
        eyebrow="01 · The problem"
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

        {/*
          The second half of the argument, and the one that is easy to leave
          out. A device that only notices is a device that only punishes, and
          somebody reading this page is deciding whether to hand it that power.
        */}
        <p className="rise rise-4 mt-6 max-w-[54ch] text-[1rem] leading-relaxed text-muted-foreground">
          And when you stop, it asks what happened and rebuilds the remaining days around the
          answer. Usually it is the plan that failed, not you.
        </p>
      </Section>

      {/* ================= 02  HOW IT WORKS ================= */}
      <Section
        eyebrow="02 · How it works"
        heading="Four questions, then a plan"
        lede="What you have been meaning to build, how serious you are, how much time you actually have, and when it should be done. That is enough."
        wide
      >
        <FlowDiagram />
      </Section>

      {/* ================= 03  A REAL TASK ================= */}
      <Section
        eyebrow="03 · What a day looks like"
        heading="One task. One checkable outcome."
        lede="A real task from a generated plan, unedited."
        aside={<SampleTask />}
      >
        <div className="space-y-7">
          <p className="text-[1rem] leading-relaxed text-muted-foreground">
            A task you can argue your way out of is a task you will argue your way out of.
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

      {/* ================= 04  THE PHASES ================= */}
      {/*
        Full width rather than a five-column aside. The phases are a sequence
        of four, and a sequence of four wants the measure - squeezed into half
        of it the chart ran twice as tall as the copy beside it, which is what
        made this section read as unstructured.
      */}
      <Section
        eyebrow="04 · It escalates"
        heading={
          <>
            Gentle at the start. <span className="text-ochre">Blunt at the end.</span>
          </>
        }
        lede="Tone, proof strictness and the cost of a missed day all scale with how far in you are."
        wide
      >
        <PhaseLadder />

        <p className="mt-10 border-l-2 border-primary bg-primary/[0.05] px-6 py-5 text-[0.9375rem] leading-relaxed">
          <span className="font-medium">One exception overrides every row above.</span> If you
          write something that suggests you are struggling, this stops, the sprint pauses, and a
          person is alerted.
        </p>
      </Section>

      {/* ================= 05  THE OTHER HALF ================= */}
      {/*
        A band rather than another numbered <Section>, because it is a second
        product and not a fifth argument for the first one. Sitting directly
        under the phases is deliberate: that section ends by saying the last
        quarter is acquisition only, which is exactly the moment somebody
        realises they do not know how to do that part.
      */}
      <section className="seam-top seam-bottom bg-muted/25">
        <div className="mx-auto w-full max-w-measure px-6 py-16 sm:py-20">
          <div className="grid gap-x-12 gap-y-8 lg:grid-cols-12 lg:items-end">
            <div className="lg:col-span-7">
              <p className="eyebrow">05 · The other half</p>
              <h2 className="display mt-5 max-w-[18ch] text-balance text-[clamp(1.75rem,4.5vw,2.75rem)] leading-[1.06]">
                Built it, and nobody came?
              </h2>
              <p className="mt-5 max-w-[46ch] text-[1rem] leading-relaxed text-muted-foreground">
                Get Users is the same machine pointed at distribution. Seven questions, then the
                one thing actually stopping you, two channels worth your week, and a day-by-day
                plan that leaves evidence.
              </p>
              <p className="mt-3 max-w-[46ch] text-[0.9375rem] leading-relaxed text-muted-foreground">
                It will tell you to stop marketing if people try it and never come back.
              </p>
            </div>

            <div className="lg:col-span-4 lg:col-start-9">
              <Link
                href="/get-users"
                className="cta block-ink inline-flex items-center gap-5 border border-transparent px-5 py-3"
              >
                <span className="cta-fill" aria-hidden />
                <span className="font-mono text-[0.75rem] uppercase tracking-[0.13em]" data-label>
                  Get users
                </span>
                <ArrowRight className="size-3.5" data-arrow />
              </Link>
              <p className="mt-3 font-mono text-[0.6875rem] uppercase tracking-[0.12em] text-muted-foreground">
                Works on its own · No sprint needed
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ================= 06  DIFFERENCES ================= */}
      <Section
        eyebrow="06 · Why this is different"
        heading="Six things it does differently"
        lede="Things a habit app could ship tomorrow and never does, because each one makes the product harder to enjoy."
        wide
      >
        <div className="grid gap-px overflow-hidden border border-border bg-border sm:grid-cols-2 lg:grid-cols-3">
          {DIFFERENCES.map((item) => (
            <div
              key={item.label}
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

      {/* ================= 07  WHAT IT COSTS ================= */}
      <Section
        eyebrow="07 · What it costs you"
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
            Your commitment and privacy levels are fixed the moment you start. Neither can be
            lowered afterwards, which is the only reason either means anything.
          </p>

          <p className="border-l-2 border-clay bg-clay/[0.06] px-5 py-4 text-[0.9375rem] leading-relaxed">
            Walk away from a public sprint and it goes on the record, in your own words, with a{' '}
            {BAN_DAYS}-day cooldown before you can start another. That is the mechanism,
            disclosed before you launch.
          </p>
        </div>
      </Section>

      {/* ================= CTA ================= */}
      {/*
        Tighter than it was. This ran at py-32 with the footer adding another
        6rem of margin above itself, so the page appeared to end twice with a
        blank band in between.
      */}
      <section className="seam-top relative overflow-hidden">
        <div className="mesh pointer-events-none absolute inset-0" />
        <div className="relative mx-auto w-full max-w-measure px-6 pb-14 pt-20 sm:pb-16 sm:pt-24">
          <div className="grid items-end gap-x-12 gap-y-10 lg:grid-cols-12">
            <h2 className="display text-[clamp(2.25rem,5.5vw,4rem)] leading-[1.03] lg:col-span-6">
              Pick one thing. <span className="text-rich">Finish it.</span>
            </h2>

            {/*
              Two buttons, one row, and a link.

              There were three buttons here of near-equal weight, and the third
              wrapped to its own line - so the page's last impression was a
              ragged L of controls that out-weighed the headline meant to carry
              the section. Only one of the three is the action. The library is
              the alternative route for somebody without an idea, and the wall
              is a curiosity: it should read like something you might glance
              at, not a third thing to decide between.
            */}
            <div className="lg:col-span-5 lg:col-start-8">
              <div className="flex flex-wrap items-center gap-3">
                {/* The transparent border keeps this the same height as the
                    outline button beside it, which carries a real one. */}
                <Link
                  href="/begin"
                  className="cta block-ink inline-flex items-center gap-5 border border-transparent px-5 py-3"
                >
                  <span className="cta-fill" aria-hidden />
                  <span
                    className="font-mono text-[0.75rem] uppercase tracking-[0.13em]"
                    data-label
                  >
                    Start something
                  </span>
                  <ArrowRight className="size-3.5" data-arrow />
                </Link>

                <Link
                  href="/ideas"
                  className="cta cta-quiet inline-flex items-center justify-center border border-border px-5 py-3 font-mono text-[0.75rem] uppercase tracking-[0.13em]"
                >
                  <span className="cta-fill" aria-hidden />
                  <span data-label>
                    {ideaCount > 0 ? `${ideaCount} ideas` : 'The library'}
                  </span>
                </Link>
              </div>

              <Link
                href="/wall"
                className="mt-4 inline-block text-[0.875rem] text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
              >
                Or see who did not
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
