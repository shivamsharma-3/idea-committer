'use client';

import * as React from 'react';

/**
 * A wireframe solid that travels the length of the page as you scroll.
 *
 * One fixed canvas behind the whole document. Scroll progress - 0 at the top,
 * 1 at the bottom - drives everything: where the object sits in the viewport,
 * how far it has tumbled, and how big it is. Scrolling does not move it past
 * you like a parallax layer; it flies it along a route, weaving across the
 * measure and back, trailing the path it came in on.
 *
 * The route is a pure function of progress, which is what makes the trail
 * cheap: rather than recording where the object has been, the trail is just
 * the same function sampled at a few points behind the current one. Nothing to
 * accumulate, nothing to reset on resize, and scrubbing backwards works for
 * free.
 *
 * Entirely decorative. It is drawn well under half opacity behind everything
 * else, sits under `pointer-events: none`, and is skipped outright for anyone
 * who asked for reduced motion. If none of it runs, the page is exactly the
 * page.
 */

const NODES = 30;
const LINK_DISTANCE = 0.78;
const FOCAL = 3;

/** Trail samples behind the object, and how far back in progress each step is. */
const TRAIL_POINTS = 30;
const TRAIL_STEP = 0.0055;

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildSolid() {
  const random = mulberry32(4711);
  const points: Array<{ x: number; y: number; z: number }> = [];

  for (let i = 0; i < NODES; i += 1) {
    const t = (i + 0.5) / NODES;
    const phi = Math.acos(1 - 2 * t);
    const theta = Math.PI * (1 + Math.sqrt(5)) * i;
    const radius = 0.7 + random() * 0.3;
    points.push({
      x: Math.sin(phi) * Math.cos(theta) * radius,
      y: Math.sin(phi) * Math.sin(theta) * radius,
      z: Math.cos(phi) * radius,
    });
  }

  const links: Array<[number, number]> = [];
  for (let i = 0; i < points.length; i += 1) {
    for (let j = i + 1; j < points.length; j += 1) {
      const dx = points[i]!.x - points[j]!.x;
      const dy = points[i]!.y - points[j]!.y;
      const dz = points[i]!.z - points[j]!.z;
      if (dx * dx + dy * dy + dz * dz < LINK_DISTANCE * LINK_DISTANCE) {
        links.push([i, j]);
      }
    }
  }

  return { points, links };
}

/**
 * The route, in viewport fractions. Two sine terms at different rates, so the
 * path never quite repeats over a page and the object does not appear to be
 * orbiting one spot.
 *
 * The bands are chosen against the object's own extent, not by eye. At its
 * nearest the solid projects to about a 135px half-extent, so a vertical band
 * of 0.25-0.75 keeps its top edge at y=90 on a 900px viewport - clear of the
 * 57px sticky header, which an earlier 0.48+/-0.27 band clipped into by 3px.
 * Horizontally 0.17-0.83 leaves it 109px inside a 1440px viewport.
 */
function routeAt(progress: number) {
  const tau = Math.PI * 2;
  return {
    x: 0.5 + 0.33 * Math.sin(progress * tau * 1.65 + 0.7),
    y: 0.5 + 0.25 * Math.sin(progress * tau * 2.4 + 1.9),
    /** Depth, which reads as scale - it swims toward you and away again. */
    depth: 0.82 + 0.36 * Math.sin(progress * tau * 1.15),
  };
}

export function ScrollObject() {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const context = canvas.getContext('2d', { alpha: true });
    if (!context) return;

    const { points, links } = buildSolid();

    let width = 0;
    let height = 0;

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      if (!width || !height) return;
      canvas!.width = Math.floor(width * dpr);
      canvas!.height = Math.floor(height * dpr);
      context!.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    resize();
    window.addEventListener('resize', resize, { passive: true });

    let target = 0;
    let eased = 0;

    function readProgress() {
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      target = scrollable > 0 ? Math.min(1, Math.max(0, window.scrollY / scrollable)) : 0;
    }

    readProgress();
    eased = target;
    window.addEventListener('scroll', readProgress, { passive: true });

    const readVar = (name: string, fallback: string) =>
      getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

    const projected = points.map(() => ({ x: 0, y: 0, scale: 0, depth: 0 }));

    let frame = 0;
    let spin = 0;
    let last = performance.now();

    function draw(now: number) {
      frame = requestAnimationFrame(draw);

      const delta = Math.min(now - last, 48);
      last = now;

      if (document.hidden || !width || !height) return;

      // Chases the real scroll position rather than snapping to it, so a
      // flick of the wheel arcs the object along the route instead of
      // teleporting it.
      eased += (target - eased) * 0.07;
      spin += delta * 0.00012;

      const here = routeAt(eased);
      const cx = here.x * width;
      const cy = here.y * height;
      const size = Math.min(width, height) * 0.085 * here.depth;

      const ink = readVar('--foreground', '30 8% 12%');
      const sage = readVar('--primary', '166 24% 30%');

      context!.clearRect(0, 0, width, height);
      context!.lineCap = 'round';
      context!.lineJoin = 'round';

      // ---- The trail: the route sampled behind the current position ------
      const tailAt = routeAt(Math.max(0, eased - TRAIL_POINTS * TRAIL_STEP));
      const tailX = tailAt.x * width;
      const tailY = tailAt.y * height;

      context!.beginPath();
      for (let i = TRAIL_POINTS; i >= 0; i -= 1) {
        const past = routeAt(Math.max(0, eased - i * TRAIL_STEP));
        const px = past.x * width;
        const py = past.y * height;
        if (i === TRAIL_POINTS) context!.moveTo(px, py);
        else context!.lineTo(px, py);
      }

      // Anchored to the trail's actual endpoints. A gradient assuming the tail
      // sits to the left inverts every time the route weaves back the other
      // way, which is twice a page.
      const trail = context!.createLinearGradient(tailX, tailY, cx, cy);
      trail.addColorStop(0, `hsl(${sage} / 0)`);
      trail.addColorStop(1, `hsl(${sage} / 0.5)`);
      context!.strokeStyle = trail;
      context!.lineWidth = 1.4;
      context!.stroke();

      // ---- The solid ------------------------------------------------------
      // Yaw runs off scroll, so the tumble is something the reader drives;
      // the constant spin only keeps it from looking frozen while idle.
      const yaw = eased * 16 + spin;
      const pitch = Math.sin(eased * Math.PI * 2 * 1.3) * 0.55;

      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const cosX = Math.cos(pitch);
      const sinX = Math.sin(pitch);

      for (let i = 0; i < points.length; i += 1) {
        const node = points[i]!;
        const x1 = node.x * cosY - node.z * sinY;
        const z1 = node.x * sinY + node.z * cosY;
        const y2 = node.y * cosX - z1 * sinX;
        const z2 = node.y * sinX + z1 * cosX;

        const perspective = FOCAL / (FOCAL + z2);
        const slot = projected[i]!;
        slot.x = cx + x1 * perspective * size;
        slot.y = cy + y2 * perspective * size;
        slot.scale = perspective;
        slot.depth = z2;
      }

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
        const t = Math.min(1, Math.max(0, (nearness - 0.75) / 0.6));

        context!.strokeStyle = `hsl(${ink} / ${(0.12 + t * 0.42).toFixed(3)})`;
        context!.lineWidth = 0.6 + t * 0.7;
        context!.beginPath();
        context!.moveTo(pa.x, pa.y);
        context!.lineTo(pb.x, pb.y);
        context!.stroke();
      }

      for (const slot of projected) {
        const t = Math.min(1, Math.max(0, (slot.scale - 0.75) / 0.6));
        context!.fillStyle = `hsl(${ink} / ${(0.18 + t * 0.45).toFixed(3)})`;
        context!.beginPath();
        context!.arc(slot.x, slot.y, 0.9 + t * 1.3, 0, Math.PI * 2);
        context!.fill();
      }

      // A single lit vertex, so the tumble has something to read against.
      const lead = projected.reduce((best, slot) => (slot.depth < best.depth ? slot : best));
      context!.fillStyle = `hsl(${sage} / 0.85)`;
      context!.beginPath();
      context!.arc(lead.x, lead.y, 2.6, 0, Math.PI * 2);
      context!.fill();
    }

    // Painted once synchronously rather than waiting on the first animation
    // frame, so the object is on screen at first paint. draw() schedules the
    // next frame itself, so this also starts the loop.
    draw(performance.now());

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      window.removeEventListener('scroll', readProgress);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      className="pointer-events-none fixed inset-0 h-full w-full opacity-[0.55] dark:opacity-40"
      // First in the document and at z-index 0, so every section after it
      // paints on top. Text must never have to compete with this.
      style={{ zIndex: 0 }}
    />
  );
}
