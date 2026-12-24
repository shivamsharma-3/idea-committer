'use client';

import { memo, useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { ArrowLeft, ArrowRight, Clock3, Paperclip } from 'lucide-react';
import { TrailScene } from './trail-scene';
import styles from './sample-sprint.module.css';

const days = [
  [
    'Pick three local trails',
    'Find three beginner-friendly hikes within an hour of town. Note the distance and best viewpoint for each.',
    'Three trail links with notes.',
  ],
  [
    'Write a trail guide',
    'Choose one hike. Write a short guide with directions, a packing tip and a reason to go this weekend.',
    'A link to the draft guide.',
  ],
  [
    'Create a signup page',
    'Tell readers what they’ll get every Friday. Add an email signup form and publish the page.',
    'Your live signup page.',
  ],
  [
    'Design the first issue',
    'Put the guide into an email. Add a subject line, a map link and a way for readers to reply.',
    'A preview link to issue one.',
  ],
  [
    'Test the signup',
    'Subscribe on your phone, open the welcome email and check that the map takes you to the trailhead.',
    'A recording of the signup and email.',
  ],
  [
    'Invite five readers',
    'Share the signup page with five local walkers. Ask which trail they’d like to see next.',
    'An anonymized invitation log.',
  ],
  [
    'Post a local trail tip',
    'Post a short route tip in a local group that allows it. Invite walkers to subscribe for the full guide.',
    'A link to your published post.',
  ],
];

const dayAfter = (day: number, delta: number) => (day + delta + days.length) % days.length;

type Drag = {
  id: number;
  x: number;
  y: number;
  width: number;
  horizontal: boolean;
  lastX: number;
  lastTime: number;
  velocity: number;
};

// Keep the illustrations and text out of pointer-move renders.
const CardFace = memo(function CardFace({ index }: { index: number }) {
  const [task, description, proof] = days[index]!;
  return (
    <>
      <header className={styles.cover}>
        <TrailScene day={index} />
        <div className="relative">
          <p className="eyebrow !text-[10px]">Sample sprint</p>
          <h2 className="mt-1.5 text-[1.0625rem] font-semibold leading-tight tracking-tight sm:text-lg">
            Weekend hikes newsletter
          </h2>
        </div>
      </header>
      <div className={styles.body}>
        <div className="flex items-center justify-between">
          <p className="eyebrow font-medium">
            Day {index + 1} of {days.length}
          </p>
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Clock3 aria-hidden className="size-3.5" />
            45 min
          </span>
        </div>
        <h3 className="display mt-3 text-[1.65rem] leading-tight text-card-foreground sm:text-[1.875rem]">
          {task}
        </h3>
        <p className="mt-1 mb-4 text-pretty text-[.9375rem] leading-normal text-muted-foreground">
          {description}
        </p>
        <p className={styles.proof}>
          <Paperclip aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>
            <strong className="mr-1 font-semibold">Proof</strong> {proof}
          </span>
        </p>
      </div>
    </>
  );
});

export function SampleSprint() {
  const [{ day, previous, direction, release }, setPosition] = useState({
    day: 0,
    previous: -1,
    direction: 1,
    release: 0,
  });
  const drag = useRef<Drag | null>(null);
  const [pull, setPull] = useState(0);

  function move(delta: number, distance = 0) {
    drag.current = null;
    setPull(0);
    setPosition((current) => {
      const next = dayAfter(current.day, delta);
      return next === current.day
        ? current
        : {
            day: next,
            previous: current.day,
            direction: Math.sign(delta),
            release: distance,
          };
    });
  }

  function cancelDrag() {
    drag.current = null;
    setPull(0);
  }

  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary) {
      cancelDrag();
      return;
    }
    if (event.pointerType === 'mouse' || event.button !== 0) return;
    drag.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      width: event.currentTarget.clientWidth,
      horizontal: false,
      lastX: event.clientX,
      lastTime: event.timeStamp,
      velocity: 0,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function updateDrag(event: PointerEvent<HTMLDivElement>) {
    const gesture = drag.current;
    if (!gesture || gesture.id !== event.pointerId) return;
    const dx = event.clientX - gesture.x;
    const dy = event.clientY - gesture.y;
    if (!gesture.horizontal) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
      if (Math.abs(dx) < Math.abs(dy) * 1.2) return cancelDrag();
      gesture.horizontal = true;
      // Interrupt the slide when the user takes direct control.
      setPosition((current) => ({ ...current, previous: -1, release: 0 }));
    }
    const elapsed = event.timeStamp - gesture.lastTime;
    if (elapsed > 0) {
      gesture.velocity = (event.clientX - gesture.lastX) / elapsed;
      gesture.lastTime = event.timeStamp;
      gesture.lastX = event.clientX;
    }
    setPull(Math.max(-1, Math.min(1, dx / gesture.width)));
  }

  function endDrag(event: PointerEvent<HTMLDivElement>) {
    const gesture = drag.current;
    if (!gesture || gesture.id !== event.pointerId) return;
    const dx = event.clientX - gesture.x;
    const flick =
      event.timeStamp - gesture.lastTime < 85 &&
      Math.abs(dx) > 24 &&
      gesture.velocity * Math.sign(dx) > 0.5;
    if (gesture.horizontal && (Math.abs(dx) > gesture.width * 0.19 || flick)) {
      move(-Math.sign(dx), Math.abs(pull));
    } else cancelDrag();
  }

  const sign = pull ? -Math.sign(pull) : direction;
  const preview = pull ? dayAfter(day, sign) : -1;
  function cardState(index: number) {
    if (index === day) return pull ? 'drag' : previous === -1 ? 'rest' : 'enter';
    if (index === preview) return 'preview';
    return index === previous ? 'leave' : 'hidden';
  }

  return (
    <section
      id="sample-sprint"
      aria-label="Sample sprint"
      aria-roledescription="carousel"
      className={styles.sprint}
      data-day={day}
      data-direction={sign}
    >
      <div
        className={styles.deck}
        aria-live="polite"
        aria-atomic="true"
        style={{ '--pull': Math.abs(pull) || release } as CSSProperties}
        onPointerDown={startDrag}
        onPointerMove={updateDrag}
        onPointerUp={endDrag}
        onPointerCancel={cancelDrag}
        onLostPointerCapture={cancelDrag}
      >
        {days.map(([task], index) => (
          <article
            key={task}
            aria-hidden={index !== day}
            data-day={index}
            data-state={cardState(index)}
            className={styles.card}
          >
            <CardFace index={index} />
          </article>
        ))}
      </div>
      <div className={styles.controls}>
        <button type="button" aria-label="Previous sample day" onClick={() => move(-1)}>
          <ArrowLeft aria-hidden className="size-[18px]" />
        </button>
        <div
          className="flex flex-1 justify-between max-w-60"
          role="group"
          aria-label="Choose a sample day"
        >
          {days.map(([label], index) => (
            <button
              type="button"
              key={label}
              aria-label={`Day ${index + 1}`}
              aria-pressed={index === day}
              onClick={() => move(index - day)}
              className="grid h-11 min-w-6 flex-1 place-items-center"
            >
              <span>{index + 1}</span>
            </button>
          ))}
        </div>
        <button type="button" aria-label="Next sample day" onClick={() => move(1)}>
          <ArrowRight aria-hidden className="size-[18px]" />
        </button>
      </div>
    </section>
  );
}
