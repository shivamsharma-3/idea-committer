'use client';

import * as React from 'react';

/**
 * The library's 3D object: a ring of cards turning in space, with one of them
 * picked out.
 *
 * Deliberately nothing like the landing page's. That one is a lattice of
 * points held together by proximity lines, and a wireframe solid that flies
 * the length of the page as you scroll - both arguments about structure and
 * momentum. This page makes a different argument. It is a shelf of things you
 * could commit to, and the only instruction on it is "pick one thing", so the
 * object is a carousel of solid cards where exactly one is lit at a time and
 * the selection moves on.
 *
 * So: filled quads rather than points and lines, a steady orbit rather than
 * scroll-driven flight, and a subject - choosing - rather than a texture.
 *
 * Canvas 2D with the projection written out by hand, same as the hero lattice.
 * This is a few dozen quads; a WebGL runtime would be the largest thing the
 * page ships for an effect that never leaves the header.
 *
 * Entirely decorative. `pointer-events: none`, skipped under reduced motion,
 * and idle whenever the tab is hidden or the canvas is scrolled out of view.
 * If none of it runs, the page is exactly the page.
 */

type Vec3 = { x: number; y: number; z: number };

/** Cards on the ring. Enough to read as a library, few enough to stay legible. */
const CARDS = 14;
const RADIUS = 1.5;
const FOCAL = 3.4;
const CARD_W = 0.52;
const CARD_H = 0.72;

/** Seconds each card holds the selection before it moves on. */
const DWELL = 2.4;

function project(p: Vec3, cx: number, cy: number, scale: number) {
  const perspective = FOCAL / (FOCAL + p.z);
  return {
    x: cx + p.x * perspective * scale,
    y: cy + p.y * perspective * scale,
    depth: p.z,
    perspective,
  };
}

export function IdeaCarousel({ className }: { className?: string }) {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const context = canvas.getContext('2d');
    if (!context) return;

    let width = 0;
    let height = 0;
    let frame = 0;
    let visible = true;
    let running = false;
    let start = performance.now();

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width;
      height = rect.height;
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    /**
     * Read the theme's own colours rather than hardcoding two palettes. The
     * page is themeable and the canvas has to follow it without a second
     * source of truth.
     */
    const palette = () => {
      const styles = getComputedStyle(canvas);
      return {
        ink: styles.getPropertyValue('--foreground').trim(),
        accent: styles.getPropertyValue('--primary').trim(),
      };
    };

    const draw = (now: number) => {
      if (width === 0 || height === 0) return;

      const t = (now - start) / 1000;
      const { ink, accent } = palette();

      context.clearRect(0, 0, width, height);

      const cx = width / 2;
      const cy = height / 2;
      /*
       * Sized so the whole ring fits, cards included. The extent is roughly
       * (RADIUS + half a card) x perspective x scale, and at 0.42 that came to
       * more than the canvas: the ring overflowed and the near cards were
       * sliced off by the section's overflow-hidden.
       */
      const scale = Math.min(width, height) * 0.27;

      // Which card is currently chosen, and how far through its turn.
      const step = t / DWELL;
      const chosen = Math.floor(step) % CARDS;
      const settle = Math.min(1, (step % 1) * 3);

      const spin = t * 0.18;
      // Deep enough to see the ring as a ring, shallow enough that the far
      // cards do not stack into a solid band.
      const tilt = 0.52 + Math.sin(t * 0.21) * 0.06;

      type Card = {
        index: number;
        centre: Vec3;
        corners: Array<{ x: number; y: number }>;
        depth: number;
        facing: number;
      };

      const cards: Card[] = [];

      for (let i = 0; i < CARDS; i += 1) {
        const angle = (i / CARDS) * Math.PI * 2 + spin;
        const isChosen = i === chosen;

        // The chosen card lifts out of the ring and grows.
        const lift = isChosen ? 0.22 * settle : 0;
        const grow = 1 + (isChosen ? 0.34 * settle : 0);
        const r = RADIUS + lift;

        /*
         * The ring lies flat and is then tipped towards the viewer, so we look
         * down onto it. Without this rotation every card sat at the same
         * height and the whole thing read as a row of panes rather than a ring
         * with a near and a far side.
         */
        const flat = { x: Math.cos(angle) * r, y: -lift, z: Math.sin(angle) * r };
        const cosT = Math.cos(tilt);
        const sinT = Math.sin(tilt);
        const centre: Vec3 = {
          x: flat.x,
          y: flat.y * cosT - flat.z * sinT + Math.sin(t * 0.5 + i) * 0.04,
          z: flat.y * sinT + flat.z * cosT,
        };

        // Each card faces outward from the ring's axis, so it turns edge-on as
        // it comes round - which is what makes a flat quad read as an object
        // with a back rather than as a sticker. Its width axis is tangent to
        // the ring, carried through the same tilt.
        const tangent = { x: -Math.sin(angle), y: 0, z: Math.cos(angle) };
        const right = {
          x: tangent.x,
          y: -tangent.z * sinT,
          z: tangent.z * cosT,
        };
        // Up is the ring's own axis, tipped with it, so cards stand on the ring
        // rather than staying bolted to the screen.
        const up = { x: 0, y: cosT, z: sinT };

        const halfW = (CARD_W / 2) * grow;
        const halfH = (CARD_H / 2) * grow;

        const corner = (sx: number, sy: number): Vec3 => ({
          x: centre.x + right.x * halfW * sx + up.x * halfH * sy,
          y: centre.y + right.y * halfW * sx + up.y * halfH * sy,
          z: centre.z + right.z * halfW * sx + up.z * halfH * sy,
        });

        const points = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];
        const projected = points.map((p) => project(p, cx, cy, scale));

        cards.push({
          index: i,
          centre,
          corners: projected.map((p) => ({ x: p.x, y: p.y })),
          depth: centre.z,
          // How square-on the card is. Near zero it is edge-on and nearly
          // invisible, which is exactly right.
          facing: Math.abs(Math.cos(angle)),
        });
      }

      // Painter's algorithm: furthest first.
      cards.sort((a, b) => b.depth - a.depth);

      for (const card of cards) {
        const isChosen = card.index === chosen;

        // Depth fade. Cards at the back of the ring recede into the page.
        const near = 1 - (card.depth + RADIUS) / (RADIUS * 2);
        const presence = 0.35 + near * 0.65;
        // Edge-on cards thin out but never vanish, or the ring develops two
        // holes where the sides pass through the viewing plane.
        const edge = 0.34 + card.facing * 0.66;

        context.beginPath();
        context.moveTo(card.corners[0]!.x, card.corners[0]!.y);
        for (const point of card.corners.slice(1)) context.lineTo(point.x, point.y);
        context.closePath();

        if (isChosen) {
          context.save();
          context.shadowColor = `hsl(${accent} / 0.5)`;
          context.shadowBlur = 26;
          context.fillStyle = `hsl(${accent} / ${0.26 * presence * edge})`;
          context.fill();
          context.restore();
          context.strokeStyle = `hsl(${accent} / ${(0.55 + presence * 0.45) * edge})`;
          context.lineWidth = 1.6;
        } else {
          context.fillStyle = `hsl(${ink} / ${0.05 * presence * edge})`;
          context.fill();
          context.strokeStyle = `hsl(${ink} / ${0.34 * presence * edge})`;
          context.lineWidth = 1;
        }
        context.stroke();

        // Two rules on each card, so it reads as a card rather than a pane of
        // glass. They ride the same perspective as the quad.
        const [tl, tr, br, bl] = card.corners as [
          { x: number; y: number },
          { x: number; y: number },
          { x: number; y: number },
          { x: number; y: number },
        ];
        context.strokeStyle = isChosen
          ? `hsl(${accent} / ${0.42 * edge})`
          : `hsl(${ink} / ${0.16 * presence * edge})`;
        context.lineWidth = 1;
        for (const at of [0.34, 0.52]) {
          context.beginPath();
          context.moveTo(tl.x + (bl.x - tl.x) * at, tl.y + (bl.y - tl.y) * at);
          context.lineTo(tr.x + (br.x - tr.x) * at, tr.y + (br.y - tr.y) * at);
          context.stroke();
        }
      }

      frame = requestAnimationFrame(draw);
    };

    const stop = () => {
      if (!running) return;
      running = false;
      cancelAnimationFrame(frame);
    };

    const play = () => {
      if (running || reduced.matches || !visible || document.hidden) return;
      running = true;
      start = performance.now() - 1000;
      frame = requestAnimationFrame(draw);
    };

    /**
     * One frame, drawn now.
     *
     * Called on mount whatever else is true, because an object that only
     * exists once the tab is focused is an empty column until then - and a
     * page opened in a background tab, printed, or captured is a page with a
     * hole in it. Motion is the conditional part; being there is not.
     */
    const still = () => {
      resize();
      if (width === 0 || height === 0) return false;
      start = performance.now() - 1000;
      draw(performance.now());
      cancelAnimationFrame(frame);
      return true;
    };

    const onVisibility = () => (document.hidden ? stop() : play());

    // Repaint the still frame on every resize, not only under reduced motion.
    // rAF does not run at all in a hidden tab, so an animated canvas that has
    // never been visible has nothing on it - and a resize is the one moment we
    // know the geometry changed and can cheaply put it right.
    const onResize = () => {
      still();
      play();
    };
    const onMotionChange = () => (reduced.matches ? (stop(), still()) : play());

    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry?.isIntersecting ?? false;
        if (!visible) {
          stop();
          return;
        }
        // The observer's first callback is the earliest point at which layout
        // is certainly settled, so it is also the reliable place to guarantee
        // one painted frame. The synchronous paint on mount can land before
        // the canvas has been sized.
        if (!running) still();
        play();
      },
      { threshold: 0 },
    );

    resize();
    observer.observe(canvas);
    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', onVisibility);
    reduced.addEventListener('change', onMotionChange);

    still();
    play();

    return () => {
      stop();
      observer.disconnect();
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
      reduced.removeEventListener('change', onMotionChange);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      className={className}
      style={{ pointerEvents: 'none' }}
    />
  );
}
