'use client';

import { useState } from 'react';
import { ArrowLeft, ArrowRight, Feather } from 'lucide-react';

const steps = [
  {
    name: 'Find people',
    title: 'Find five piano teachers',
    copy: 'In a teachers’ group, save five posts asking for help choosing music.',
    byline: 'Sam · Piano teacher',
    quote: 'Any duet ideas for a beginner and a student who’s been playing for years?',
  },
  {
    name: 'Reach out',
    title: 'Ask about a lesson',
    copy: 'Mention Sam’s post and ask how they chose music last time.',
    byline: 'Your opening message',
    quote: 'Hi Sam, I saw your post about duets. How did you pick the last one?',
  },
  {
    name: 'Follow up',
    title: 'Offer a sample duet',
    copy: 'Sam spends an hour simplifying each duet. Offer to save them that time.',
    byline: 'Your follow-up',
    quote: 'I have two duets with a beginner part ready to play. Can I send you one?',
  },
] as const;

function MusicalScore() {
  return (
    <svg
      className="pointer-events-none absolute right-0 top-0 h-full w-[43%] max-w-[calc(100%-11.5rem)] text-[#edc482] [mask-image:linear-gradient(to_right,transparent,black_55%)]"
      viewBox="0 0 200 90"
      preserveAspectRatio="xMaxYMid meet"
      aria-hidden="true"
    >
      <g stroke="currentColor" strokeWidth=".8" fill="none" opacity=".5">
        {[0, 7, 14, 21, 28].map((y) => (
          <path key={y} transform={`translate(0 ${y})`} d="M-4 22C85 105 128 -8 206 13" />
        ))}
      </g>
      <g fill="currentColor">
        <ellipse cx="80" cy="61" rx="5.4" ry="3.6" transform="rotate(-25 80 61)" />
        <path d="M84 60V30L112 18V48H110.6V23L85.4 34V60Z" />
        <ellipse cx="107" cy="48" rx="5.4" ry="3.6" transform="rotate(-25 107 48)" />
        <ellipse cx="155" cy="29" rx="5.4" ry="3.6" transform="rotate(-25 155 29)" />
        <path d="M150 30V61H151.5V28Z" />
      </g>
    </svg>
  );
}

export function SamplePlan() {
  const [index, setIndex] = useState(0);

  return (
    <section
      aria-label="Sample campaign"
      className="overflow-hidden rounded-2xl border border-primary/20 bg-card shadow-soft"
    >
      <div className="relative isolate bg-gradient-to-r from-[#132827] to-[#28433e] px-5 py-5 sm:px-7 sm:py-6">
        <MusicalScore />
        <div className="relative">
          <p className="eyebrow text-[#edc482]">Sample campaign</p>
          <p className="mt-1 text-lg font-medium tracking-tight text-[#fbf6ea] sm:text-xl">
            Piano lesson library
          </p>
        </div>
      </div>

      <div className="px-4 sm:px-7">
        <div
          className="relative grid grid-cols-3 border-b"
          role="group"
          aria-label="Campaign steps"
        >
          {steps.map(({ name }, i) => (
            <button
              key={name}
              type="button"
              aria-pressed={i === index}
              onClick={() => setIndex(i)}
              className="min-h-12 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground aria-pressed:text-primary sm:min-h-14 sm:text-sm"
            >
              {name}
            </button>
          ))}
          <span
            aria-hidden="true"
            className="absolute -bottom-px h-0.5 w-1/3 bg-primary motion-safe:transition-transform motion-safe:duration-300"
            style={{ transform: `translateX(${index * 100}%)` }}
          />
        </div>

        {/* Stack the panels in one grid cell so the controls stay put as the copy changes. */}
        <div className="grid py-5 sm:py-6" aria-live="polite" aria-atomic="true">
          {steps.map(({ name, title, copy, byline, quote }, i) => (
            <div
              key={name}
              aria-hidden={i !== index}
              className={`col-start-1 row-start-1 flex flex-col transition-none ${i === index ? 'motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-safe:duration-300' : 'invisible'}`}
            >
              <h2 className="display text-2xl leading-tight sm:text-[1.8rem]">{title}</h2>
              <p className="mb-5 mt-2 text-sm leading-relaxed text-muted-foreground sm:text-[.94rem]">
                {copy}
              </p>
              <figure className="mt-auto rounded-xl bg-primary/[.075] p-4">
                <figcaption className="flex items-center gap-2 text-xs font-medium text-primary sm:text-[.8125rem]">
                  {i === 0 ? (
                    <span
                      aria-hidden="true"
                      className="grid size-6 place-items-center rounded-full bg-primary font-serif text-sm text-primary-foreground"
                    >
                      S
                    </span>
                  ) : (
                    <Feather aria-hidden="true" className="my-1 size-4" />
                  )}
                  {byline}
                </figcaption>
                <blockquote className="mt-2 text-sm leading-relaxed sm:text-[.94rem]">
                  “{quote}”
                </blockquote>
              </figure>
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between border-t py-3">
          <span className="text-sm tabular-nums text-muted-foreground">
            Step {index + 1} of {steps.length}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              aria-label="Previous example"
              className="grid size-11 place-items-center rounded-full border transition-colors hover:bg-accent"
              onClick={() => setIndex((index + steps.length - 1) % steps.length)}
            >
              <ArrowLeft size={17} />
            </button>
            <button
              type="button"
              aria-label="Next example"
              className="grid size-11 place-items-center rounded-full bg-primary text-primary-foreground transition-colors hover:bg-primary/90"
              onClick={() => setIndex((index + 1) % steps.length)}
            >
              <ArrowRight size={17} />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
