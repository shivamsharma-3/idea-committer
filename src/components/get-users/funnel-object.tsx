'use client';

import * as React from 'react';

/**
 * The hero object for Get Users: a funnel, with people falling out of it.
 *
 * The subject of this page is the funnel, so the object is the funnel rather
 * than an abstract shape that could sit on any page. Points enter at the wide
 * top, travel down through five stage rings, and at each ring most of them are
 * culled - they turn clay, drift outward and fade. The few that reach the
 * bottom pulse in the primary colour and are recycled to the top.
 *
 * The survival rates are the real ones from `lib/acquire/funnel.ts`'s own
 * worked example, so the shape a visitor watches is the shape the tool will
 * later draw for them: a lot in, very few out, and the loss visible at every
 * step rather than only in the total.
 *
 * Canvas 2D with a hand-rolled perspective divide, matching `hero-field.tsx`
 * rather than pulling in a WebGL runtime for one scene. Inert under reduced
 * motion, off screen, or in a hidden tab.
 */

const PARTICLES = 110;
const RINGS = 5;
const FOCAL = 2.6;
const TOP_RADIUS = 1.0;
const BOTTOM_RADIUS = 0.2;

/** Fraction surviving each of the four segments between the five rings. */
const SURVIVAL = [0.62, 0.5, 0.45, 0.4];

type Particle = {
  /** Angle around the funnel axis. */
  theta: number;
  /** -1 at the mouth, +1 at the spout. */
  y: number;
  /** How far out from the axis, as a fraction of the radius at this height. */
  inset: number;
  speed: number;
  /** Which segment boundaries this one has already been judged at. */
  stage: number;
  /** 0 = travelling, 1 = fully faded after being culled. */
  dying: number;
  /** Outward drift once culled. */
  drift: number;
  /** Counts up after reaching the spout, for the arrival pulse. */
  arrived: number;
};

/** Deterministic PRNG, so the scene is identical between renders. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The funnel's radius at a given height. */
function radiusAt(y: number): number {
  const t = (y + 1) / 2;
  // Eased rather than linear, so it reads as a funnel and not as a cone.
  return TOP_RADIUS + (BOTTOM_RADIUS - TOP_RADIUS) * (t * t * (3 - 2 * t));
}

export function FunnelObject({ className }: { className?: string }) {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext('2d', { alpha: true });
    if (!context) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const random = mulberry32(20260905);

    const particles: Particle[] = Array.from({ length: PARTICLES }, () => ({
      theta: random() * Math.PI * 2,
      y: -1 + random() * 2,
      inset: 0.72 + random() * 0.28,
      speed: 0.09 + random() * 0.07,
      stage: 0,
      dying: 0,
      drift: 0,
      arrived: 0,
    }));

    /** Sends one back to the mouth of the funnel. */
    function respawn(p: Particle) {
      p.theta = random() * Math.PI * 2;
      p.y = -1;
      p.inset = 0.72 + random() * 0.28;
      p.speed = 0.09 + random() * 0.07;
      p.stage = 0;
      p.dying = 0;
      p.drift = 0;
      p.arrived = 0;
    }

    let width = 0;
    let height = 0;
    let dpr = 1;

    function resize() {
      const rect = canvas!.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width || canvas!.clientWidth;
      height = rect.height || canvas!.clientHeight;
      if (!width || !height) return;
      canvas!.width = Math.floor(width * dpr);
      canvas!.height = Math.floor(height * dpr);
      context!.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    const pointer = { x: 0, y: 0 };
    const eased = { x: 0, y: 0 };
    function onPointerMove(event: PointerEvent) {
      pointer.x = (event.clientX / window.innerWidth - 0.5) * 2;
      pointer.y = (event.clientY / window.innerHeight - 0.5) * 2;
    }
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    let onScreen = true;
    const visibility = new IntersectionObserver(
      ([entry]) => {
        onScreen = entry?.isIntersecting ?? true;
      },
      { threshold: 0 },
    );
    visibility.observe(canvas);

    const token = (name: string, fallback: string) =>
      getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

    let frame = 0;
    let angle = 0;
    let last = performance.now();

    function draw(now: number) {
      frame = requestAnimationFrame(draw);

      const delta = Math.min(now - last, 48) / 1000;
      last = now;

      if (!onScreen || document.hidden || !width || !height) return;

      if (!reduced.matches) angle += delta * 0.16;

      eased.x += (pointer.x - eased.x) * 0.045;
      eased.y += (pointer.y - eased.y) * 0.045;

      const yaw = angle + eased.x * 0.4;
      const pitch = 0.42 + eased.y * 0.16;
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const cosX = Math.cos(pitch);
      const sinX = Math.sin(pitch);

      const cx = width * 0.5;
      const cy = height * 0.5;
      const scale = Math.min(width, height) * 0.46;

      const ink = token('--foreground', '30 8% 12%');
      const sage = token('--primary', '166 24% 30%');
      const clay = token('--clay', '12 54% 48%');

      context!.clearRect(0, 0, width, height);

      /** World point to screen, with a real perspective divide. */
      function project(x: number, y: number, z: number) {
        const rx = x * cosY - z * sinY;
        const rz = x * sinY + z * cosY;
        const ry = y * cosX - rz * sinX;
        const rzz = y * sinX + rz * cosX;
        const depth = FOCAL / (FOCAL + rzz);
        return { x: cx + rx * scale * depth, y: cy + ry * scale * depth, depth };
      }

      // ---- The stage rings ------------------------------------------------
      // Drawn first, behind the points, as the structure the points fall
      // through. Each is one funnel stage.
      for (let r = 0; r < RINGS; r += 1) {
        const y = -1 + (2 * r) / (RINGS - 1);
        const radius = radiusAt(y);
        const steps = 60;

        context!.beginPath();
        for (let i = 0; i <= steps; i += 1) {
          const t = (i / steps) * Math.PI * 2;
          const p = project(Math.cos(t) * radius, y, Math.sin(t) * radius);
          if (i === 0) context!.moveTo(p.x, p.y);
          else context!.lineTo(p.x, p.y);
        }
        // Later rings are fainter: fewer people are still there to see them.
        context!.strokeStyle = `hsl(${ink} / ${0.16 - r * 0.02})`;
        context!.lineWidth = 1;
        context!.stroke();
      }

      // ---- The people -----------------------------------------------------
      const drawable: Array<{ x: number; y: number; depth: number; fill: string; size: number }> =
        [];

      for (const p of particles) {
        if (!reduced.matches) {
          if (p.arrived > 0) {
            p.arrived += delta;
            if (p.arrived > 1.1) respawn(p);
          } else if (p.dying > 0) {
            p.dying += delta * 1.6;
            p.drift += delta * 0.55;
            p.y += p.speed * delta * 0.35;
            if (p.dying >= 1) respawn(p);
          } else {
            p.y += p.speed * delta;

            // Judged once at each boundary it crosses.
            const boundary = -1 + (2 * (p.stage + 1)) / RINGS;
            if (p.y >= boundary) {
              const survives = random() < (SURVIVAL[p.stage] ?? 0.4);
              p.stage += 1;
              if (!survives) p.dying = 0.001;
            }

            if (p.y >= 1) {
              p.y = 1;
              p.arrived = 0.001;
            }
          }
        }

        const radius = radiusAt(Math.min(p.y, 1)) * p.inset + p.drift;
        const point = project(
          Math.cos(p.theta) * radius,
          Math.min(p.y, 1),
          Math.sin(p.theta) * radius,
        );

        let fill: string;
        let size: number;

        if (p.arrived > 0) {
          // The pulse on arrival. This is the one event worth looking at.
          const pulse = Math.sin(Math.min(p.arrived, 1) * Math.PI);
          fill = `hsl(${sage} / ${0.55 + pulse * 0.45})`;
          size = 2 + pulse * 2.6;
        } else if (p.dying > 0) {
          fill = `hsl(${clay} / ${Math.max(0, 0.5 * (1 - p.dying))})`;
          size = 1.8;
        } else {
          // Fading in with depth, so the far wall of the funnel recedes.
          fill = `hsl(${ink} / ${0.12 + point.depth * 0.3})`;
          size = 1.5 + point.depth * 0.9;
        }

        drawable.push({ x: point.x, y: point.y, depth: point.depth, fill, size });
      }

      // Painter's algorithm, so near points sit over far ones.
      drawable.sort((a, b) => a.depth - b.depth);
      for (const d of drawable) {
        context!.beginPath();
        context!.arc(d.x, d.y, d.size, 0, Math.PI * 2);
        context!.fillStyle = d.fill;
        context!.fill();
      }
    }

    frame = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      visibility.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
    };
  }, []);

  return <canvas ref={canvasRef} className={className} aria-hidden />;
}
