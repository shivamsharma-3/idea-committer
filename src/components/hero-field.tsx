'use client';

import * as React from 'react';

/**
 * The hero's 3D layer.
 *
 * A rotating lattice of points connected by proximity, projected by hand with
 * a real perspective divide, depth-sorted, and depth-faded into the page
 * background. It reads as a structure being held together - which is the
 * product's whole argument - rather than as decoration.
 *
 * Written directly against canvas 2D instead of pulling in Three.js: this is
 * one scene of a few hundred vertices, and a WebGL runtime would be the single
 * largest thing the site ships for an effect that never leaves the hero.
 *
 * It is also entirely inert when the visitor asked for reduced motion, when
 * the tab is hidden, or when the element is scrolled out of view.
 */

type Vec3 = { x: number; y: number; z: number };

const NODES = 68;
const LINK_DISTANCE = 0.46;
const FOCAL = 2.2;
const SPREAD = 1.35;

/** Deterministic PRNG so the lattice is identical between renders. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildLattice(): Vec3[] {
  const random = mulberry32(20260831);
  const points: Vec3[] = [];

  for (let i = 0; i < NODES; i += 1) {
    // Fibonacci sphere, then pushed off-shell so it reads as volume rather
    // than as a hollow ball.
    const t = (i + 0.5) / NODES;
    const phi = Math.acos(1 - 2 * t);
    const theta = Math.PI * (1 + Math.sqrt(5)) * i;
    const radius = SPREAD * (0.55 + random() * 0.45);

    points.push({
      x: Math.sin(phi) * Math.cos(theta) * radius,
      y: Math.sin(phi) * Math.sin(theta) * radius * 0.72,
      z: Math.cos(phi) * radius,
    });
  }

  return points;
}

export function HeroField({
  className,
  /**
   * Multiplies the line and node alpha. The lattice was originally drawn to
   * sit far behind a full-width hero; inside the smaller CTA panel it needs
   * more weight to read at all.
   */
  intensity = 1,
}: {
  className?: string;
  intensity?: number;
}) {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const context = canvas.getContext('2d', { alpha: true });
    if (!context) return;

    const nodes = buildLattice();

    // Precompute the link list once. Which pairs are close enough never
    // changes; only where they land on screen does.
    const links: Array<[number, number]> = [];
    for (let i = 0; i < nodes.length; i += 1) {
      for (let j = i + 1; j < nodes.length; j += 1) {
        const dx = nodes[i]!.x - nodes[j]!.x;
        const dy = nodes[i]!.y - nodes[j]!.y;
        const dz = nodes[i]!.z - nodes[j]!.z;
        if (dx * dx + dy * dy + dz * dz < LINK_DISTANCE * LINK_DISTANCE) {
          links.push([i, j]);
        }
      }
    }

    let width = 0;
    let height = 0;
    let dpr = 1;

    function resize() {
      const rect = canvas!.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width || canvas!.clientWidth;
      height = rect.height || canvas!.clientHeight;
      // A zero-size mount would set the backing store to 0 and never recover,
      // since ResizeObserver has nothing left to report a change against.
      if (!width || !height) return;
      canvas!.width = Math.floor(width * dpr);
      canvas!.height = Math.floor(height * dpr);
      context!.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    // Pointer parallax, smoothed. Raw pointer values make the scene twitch.
    const pointer = { x: 0, y: 0 };
    const eased = { x: 0, y: 0 };

    function onPointerMove(event: PointerEvent) {
      pointer.x = (event.clientX / window.innerWidth - 0.5) * 2;
      pointer.y = (event.clientY / window.innerHeight - 0.5) * 2;
    }
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    // Scroll position, smoothed the same way. This turns the lattice on its
    // vertical axis as the page moves, so it reads as attached to the document
    // rather than as a loop playing on top of it. Small coefficient - it is a
    // turn, not a spin.
    let scroll = 0;
    let easedScroll = 0;

    function onScroll() {
      scroll = window.scrollY;
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    easedScroll = scroll;

    // Only paint while actually on screen and in a visible tab.
    let onScreen = true;
    const visibility = new IntersectionObserver(
      ([entry]) => {
        onScreen = entry?.isIntersecting ?? true;
      },
      { threshold: 0 },
    );
    visibility.observe(canvas);

    const ink = () =>
      getComputedStyle(document.documentElement)
        .getPropertyValue('--foreground')
        .trim() || '30 8% 12%';
    const sage = () =>
      getComputedStyle(document.documentElement)
        .getPropertyValue('--primary')
        .trim() || '166 24% 30%';

    let frame = 0;
    let angle = 0;
    let last = performance.now();

    const projected = nodes.map(() => ({ x: 0, y: 0, scale: 0, depth: 0 }));

    function draw(now: number) {
      frame = requestAnimationFrame(draw);

      const delta = Math.min(now - last, 48);
      last = now;

      if (!onScreen || document.hidden || !width || !height) return;

      // A very slow yaw. Fast enough to notice on a second look, slow enough
      // that it never competes with the headline next to it.
      if (!reduced.matches) angle += delta * 0.000062;

      eased.x += (pointer.x - eased.x) * 0.045;
      eased.y += (pointer.y - eased.y) * 0.045;
      easedScroll += (scroll - easedScroll) * 0.08;

      const yaw = angle + eased.x * 0.32 + easedScroll * 0.0014;
      const pitch = -0.18 + eased.y * 0.2 + easedScroll * 0.0003;

      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const cosX = Math.cos(pitch);
      const sinX = Math.sin(pitch);

      const cx = width * 0.5;
      const cy = height * 0.5;
      const scale = Math.min(width, height) * 0.42;

      for (let i = 0; i < nodes.length; i += 1) {
        const node = nodes[i]!;

        // Yaw about Y, then pitch about X.
        const x1 = node.x * cosY - node.z * sinY;
        const z1 = node.x * sinY + node.z * cosY;
        const y2 = node.y * cosX - z1 * sinX;
        const z2 = node.y * sinX + z1 * cosX;

        // Real perspective divide. This is what makes near links thicken and
        // far ones thin, which is the entire depth cue.
        const perspective = FOCAL / (FOCAL + z2);

        const target = projected[i]!;
        target.x = cx + x1 * perspective * scale;
        target.y = cy + y2 * perspective * scale;
        target.scale = perspective;
        target.depth = z2;
      }

      context!.clearRect(0, 0, width, height);

      const inkColor = ink();
      const sageColor = sage();

      // Links first, far to near.
      const order = links
        .map((link, index) => ({
          index,
          z: (projected[link[0]]!.depth + projected[link[1]]!.depth) / 2,
        }))
        .sort((a, b) => b.z - a.z);

      for (const { index } of order) {
        const [a, b] = links[index]!;
        const pa = projected[a]!;
        const pb = projected[b]!;
        const nearness = (pa.scale + pb.scale) / 2;

        // Depth fade. Anything behind the origin is barely there.
        const alpha = Math.max(0, (nearness - 0.62) * 0.5) * intensity;
        if (alpha < 0.004) continue;

        context!.strokeStyle = `hsl(${inkColor} / ${alpha.toFixed(3)})`;
        context!.lineWidth = Math.max(0.4, nearness * 0.9);
        context!.beginPath();
        context!.moveTo(pa.x, pa.y);
        context!.lineTo(pb.x, pb.y);
        context!.stroke();
      }

      // Then the nodes, so they sit on top of their own links.
      const nodeOrder = projected
        .map((p, index) => ({ index, z: p.depth }))
        .sort((a, b) => b.z - a.z);

      for (const { index } of nodeOrder) {
        const p = projected[index]!;
        const alpha = Math.max(0, (p.scale - 0.6) * 0.85) * intensity;
        if (alpha < 0.01) continue;

        // A few nodes carry the accent colour, so the scene is not monochrome
        // but is also not a rainbow.
        const accent = index % 9 === 0;
        context!.fillStyle = accent
          ? `hsl(${sageColor} / ${Math.min(1, alpha * 1.5).toFixed(3)})`
          : `hsl(${inkColor} / ${alpha.toFixed(3)})`;

        context!.beginPath();
        context!.arc(p.x, p.y, Math.max(0.6, p.scale * (accent ? 2.4 : 1.5)), 0, Math.PI * 2);
        context!.fill();
      }
    }

    frame = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      visibility.disconnect();
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('scroll', onScroll);
    };
  }, [intensity]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      className={className}
      style={{ display: 'block', width: '100%', height: '100%' }}
    />
  );
}
