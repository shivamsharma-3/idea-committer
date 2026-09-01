'use client';

import * as React from 'react';

/**
 * The hero's 3D object: a wireframe icosahedron, turning slowly.
 *
 * Deliberately the plainest solid that still reads as three-dimensional —
 * twelve vertices, thirty edges, no fill, no glow, no colour. An earlier pass
 * used a hundred-node point cloud and it read as noise; the form has to be
 * recognisable at a glance and then get out of the headline's way.
 *
 * Hand-projected with a real perspective divide and depth-sorted, so near
 * edges genuinely thicken and far ones recede. Canvas 2D rather than a WebGL
 * runtime: this is thirty line segments, and Three.js would be the single
 * largest thing the site ships.
 *
 * Inert under reduced motion, off-screen, or in a hidden tab.
 */

type Vec3 = { x: number; y: number; z: number };

const FOCAL = 3.2;

/** Golden-ratio construction of a regular icosahedron. */
function icosahedron(): { vertices: Vec3[]; edges: Array<[number, number]> } {
  const t = (1 + Math.sqrt(5)) / 2;

  const raw: Array<[number, number, number]> = [
    [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
    [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
    [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
  ];

  const length = Math.hypot(1, t);
  const vertices = raw.map(([x, y, z]) => ({ x: x / length, y: y / length, z: z / length }));

  // Every pair at the icosahedron's edge length — 30 of them. Derived rather
  // than hard-coded so the construction stays self-checking.
  const target = 2 / length;
  const edges: Array<[number, number]> = [];
  for (let i = 0; i < vertices.length; i += 1) {
    for (let j = i + 1; j < vertices.length; j += 1) {
      const a = vertices[i]!;
      const b = vertices[j]!;
      const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
      if (Math.abs(d - target) < 1e-6) edges.push([i, j]);
    }
  }

  return { vertices, edges };
}

export function HeroField({
  className,
  /** Multiplies edge and vertex alpha. */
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

    const { vertices, edges } = icosahedron();

    let width = 0;
    let height = 0;

    function resize() {
      const rect = canvas!.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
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
    let scroll = 0;
    let easedScroll = 0;

    function onPointerMove(event: PointerEvent) {
      pointer.x = (event.clientX / window.innerWidth - 0.5) * 2;
      pointer.y = (event.clientY / window.innerHeight - 0.5) * 2;
    }
    function onScroll() {
      scroll = window.scrollY;
    }
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    let onScreen = true;
    const visibility = new IntersectionObserver(
      ([entry]) => {
        onScreen = entry?.isIntersecting ?? true;
      },
      { threshold: 0 },
    );
    visibility.observe(canvas);

    const readVar = (name: string, fallback: string) =>
      getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

    let frame = 0;
    let angle = 0;
    let last = performance.now();

    const projected = vertices.map(() => ({ x: 0, y: 0, scale: 0, depth: 0 }));

    function draw(now: number) {
      frame = requestAnimationFrame(draw);

      const delta = Math.min(now - last, 48);
      last = now;

      if (!onScreen || document.hidden || !width || !height) return;

      if (!reduced.matches) angle += delta * 0.00009;

      eased.x += (pointer.x - eased.x) * 0.05;
      eased.y += (pointer.y - eased.y) * 0.05;
      easedScroll += (scroll - easedScroll) * 0.08;

      // Scrolling turns the solid on its vertical axis. Small coefficient:
      // enough that the object feels attached to the page, not enough to spin.
      const yaw = angle + eased.x * 0.28 + easedScroll * 0.0011;
      const pitch = -0.16 + eased.y * 0.18;

      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const cosX = Math.cos(pitch);
      const sinX = Math.sin(pitch);

      const cx = width * 0.5;
      const cy = height * 0.5;
      const scale = Math.min(width, height) * 0.38;

      for (let i = 0; i < vertices.length; i += 1) {
        const v = vertices[i]!;
        const x1 = v.x * cosY - v.z * sinY;
        const z1 = v.x * sinY + v.z * cosY;
        const y2 = v.y * cosX - z1 * sinX;
        const z2 = v.y * sinX + z1 * cosX;

        const perspective = FOCAL / (FOCAL + z2);
        const target = projected[i]!;
        target.x = cx + x1 * perspective * scale;
        target.y = cy + y2 * perspective * scale;
        target.scale = perspective;
        target.depth = z2;
      }

      context!.clearRect(0, 0, width, height);

      const ink = readVar('--foreground', '30 8% 12%');

      // ---- Edges, far to near ------------------------------------------
      const order = edges
        .map((edge, index) => ({
          index,
          z: (projected[edge[0]]!.depth + projected[edge[1]]!.depth) / 2,
        }))
        .sort((a, b) => b.z - a.z);

      context!.lineCap = 'round';
      context!.lineJoin = 'round';

      for (const { index } of order) {
        const [a, b] = edges[index]!;
        const pa = projected[a]!;
        const pb = projected[b]!;

        // `scale` runs roughly 0.76 (far) to 1.45 (near) at this focal length.
        // Remap that to alpha so the far half of the cage stays a ghost and
        // the near half is a firm drawn line.
        const nearness = (pa.scale + pb.scale) / 2;
        const t = Math.min(1, Math.max(0, (nearness - 0.76) / 0.62));
        const alpha = (0.14 + t * 0.62) * intensity;

        context!.strokeStyle = `hsl(${ink} / ${alpha.toFixed(3)})`;
        context!.lineWidth = 0.75 + t * 0.85;
        context!.beginPath();
        context!.moveTo(pa.x, pa.y);
        context!.lineTo(pb.x, pb.y);
        context!.stroke();
      }

      // ---- Vertices ------------------------------------------------------
      for (const p of projected) {
        const t = Math.min(1, Math.max(0, (p.scale - 0.76) / 0.62));
        context!.fillStyle = `hsl(${ink} / ${((0.2 + t * 0.6) * intensity).toFixed(3)})`;
        context!.beginPath();
        context!.arc(p.x, p.y, 1.1 + t * 1.5, 0, Math.PI * 2);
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
