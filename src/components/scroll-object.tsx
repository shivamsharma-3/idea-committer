'use client';

import * as React from 'react';

/**
 * A wireframe solid that travels the page as you scroll, shedding sparks.
 *
 * One fixed canvas behind the whole document. The object's route is built from
 * the page's own sections rather than from a free-running curve: each section
 * gets a waypoint, alternating sides, and the object settles on the waypoint
 * of whichever section you are reading and glides to the next as you cross
 * into it. The first version wove on a pair of sines with no relationship to
 * the page at all, which is exactly why it read as a separate thing playing
 * over the top of the site instead of part of it.
 *
 * It does not simply appear somewhere. Through the hero it is pinned to the
 * centre of the hero's lattice and barely there, then peels off and grows into
 * the route - so it reads as something that came out of the object in the hero.
 *
 * Behind it, two things. A line tracing the route, and a long tail of
 * particles shed from its own vertices, each drifting, twinkling and dying.
 * The line reads as the trajectory, the sparks as what is coming off it. Both
 * follow the direction of travel: scroll up and the line lays itself back out
 * the way it came rather than continuing to point down the page.
 *
 * The particles are the one stateful part. Position is a pure function of
 * scroll, so scrubbing works and nothing needs resetting on resize; the
 * particle pool is fixed-size and recycled, so it cannot grow without bound.
 *
 * Entirely decorative: behind everything, `pointer-events: none`, and skipped
 * outright under reduced motion. If none of it runs, the page is the page.
 */

const NODES = 30;
const LINK_DISTANCE = 0.78;
const FOCAL = 3;

/**
 * How far you have to scroll before the object has fully left the hero
 * lattice, as a fraction of the viewport height.
 *
 * Deliberately keyed to raw scroll rather than to waypoint position. The
 * waypoint parameter is already 0.2 at the top of the page - the viewport
 * centre sits below the hero section's centre before you have scrolled at all
 * - so keying emergence to it started the object 59% detached and the launch
 * never read.
 */
const EMERGE_VIEWPORTS = 0.55;

/**
 * Trail geometry, in waypoint units. 44 x 0.022 spans just under one section,
 * so the line reaches back to roughly where it was a section ago - long enough
 * to read as a path between two places on the page, short enough not to
 * double back over itself.
 */
const TRAIL_POINTS = 44;
const TRAIL_STEP = 0.022;

/**
 * Recycled pool, fixed so the cost per frame has a ceiling. Long lives need a
 * big pool: at speed the spawn rate would ask for around 560 at once, and the
 * cap is what bounds the tail rather than the lifetime.
 */
const MAX_PARTICLES = 240;
const PARTICLE_TTL = [1700, 3900] as const;

/**
 * Which side of the measure each successive section's waypoint sits on. The
 * object crosses the page once per section, which is what makes the movement
 * legible as "it has moved on with me".
 *
 * Pushed out toward the margins rather than centred in each half: parked
 * beside a section for its whole length is far more present than sweeping
 * past was, so it wants to sit as close to the gutter as its own extent
 * allows.
 */
const SIDES = [0.78, 0.2] as const;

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
 * A section's waypoint, in viewport fractions.
 *
 * The bands are derived from the object's own extent, not eyeballed. At its
 * nearest the solid projects to about a 131px half-extent, so x of 0.20-0.78
 * keeps it inside 157-1254 on a 1440px viewport, and y of 0.30-0.60 puts its
 * top edge at 137px on a 900px one - clear of the 57px sticky header.
 */
function waypoint(index: number) {
  return {
    x: SIDES[index % SIDES.length]!,
    y: 0.44 + 0.16 * Math.sin(index * 1.3),
    /** Depth, which reads as scale: it swims toward you and away again. */
    depth: 0.85 + 0.3 * Math.sin(index * 0.7),
  };
}

/** Ease-out cubic. Fast off the mark, settling into the route. */
function easeOut(t: number) {
  return 1 - Math.pow(1 - t, 3);
}

/** Smoothstep. Makes the object dwell on a waypoint and cross briskly. */
function smoothstep(t: number) {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
}

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  ttl: number;
  size: number;
  /** Twinkle offset, so they do not all pulse in unison. */
  phase: number;
  /** 0 = ink, 1 = accent. */
  warm: number;
};

export function ScrollObject() {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const context = canvas.getContext('2d', { alpha: true });
    if (!context) return;

    const { points, links } = buildSolid();
    const random = mulberry32(90210);

    let width = 0;
    let height = 0;
    /** Under this, the object and its spark count are scaled down for phones. */
    let compact = false;

    // ---- The page's own sections, in document space ----------------------
    // Only their centres are needed: they decide *when* the object moves on,
    // while the waypoints decide where it goes.
    //
    // Declared ahead of resize(), which calls measureSections(): `let` does not
    // hoist, so the setup call has to come after these.
    let centres: number[] = [];
    let measuredHeight = 0;

    function measureSections() {
      const sections = [...document.querySelectorAll('main section')];
      centres = sections
        .map((el) => {
          const rect = el.getBoundingClientRect();
          return rect.top + window.scrollY + rect.height / 2;
        })
        .filter((value) => Number.isFinite(value));
      measuredHeight = document.documentElement.scrollHeight;
    }

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      if (!width || !height) return;
      compact = width < 768;
      canvas!.width = Math.floor(width * dpr);
      canvas!.height = Math.floor(height * dpr);
      context!.setTransform(dpr, 0, 0, dpr, 0, 0);
      measureSections();
    }

    // This call is load-bearing. Without it `width` and `height` stay 0 until a
    // window resize event happens to fire, and draw() bails on `!width` every
    // frame - a correctly mounted, correctly sized canvas that never draws
    // anything. That is exactly how the object vanished when this component was
    // rewritten around the section waypoints and the call was dropped.
    resize();
    window.addEventListener('resize', resize, { passive: true });

    /**
     * Continuous position along the waypoint list. A section's centre maps to
     * a whole number; between two centres it interpolates. So the object is
     * parked on a waypoint while a section is centred in the viewport and in
     * transit while a boundary is.
     */
    function waypointAt(focus: number) {
      if (centres.length === 0) return 0;
      if (centres.length === 1 || focus <= centres[0]!) return 0;
      const last = centres.length - 1;
      if (focus >= centres[last]!) return last;

      for (let i = 0; i < last; i += 1) {
        const a = centres[i]!;
        const b = centres[i + 1]!;
        if (focus <= b) {
          const span = b - a;
          return span > 0 ? i + (focus - a) / span : i;
        }
      }
      return last;
    }

    let targetU = 0;
    let easedU = 0;

    function readProgress() {
      // Re-measure if the document has grown or shrunk under us - images
      // loading, fonts settling, a section expanding.
      if (Math.abs(document.documentElement.scrollHeight - measuredHeight) > 4) {
        measureSections();
      }
      targetU = waypointAt(window.scrollY + window.innerHeight / 2);
    }

    readProgress();
    easedU = targetU;
    window.addEventListener('scroll', readProgress, { passive: true });

    const readVar = (name: string, fallback: string) =>
      getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

    // Looked up lazily and retried while missing, because this component and
    // the hero's canvas mount in the same commit and the order is not ours to
    // depend on. Null below `md`, where the hero object is not rendered.
    let originEl: Element | null = null;

    function originPoint(): { x: number; y: number } | null {
      if (!originEl) originEl = document.querySelector('[data-hero-object]');
      if (!originEl) return null;
      const rect = originEl.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    }

    /**
     * Where the object is at a point along the waypoint list, in viewport
     * pixels, with the launch from the hero blended in.
     */
    function pointAt(
      u: number,
      origin: { x: number; y: number } | null,
      emerged: number,
    ) {
      const clamped = Math.max(0, u);
      const index = Math.floor(clamped);
      const from = waypoint(index);
      const to = waypoint(index + 1);
      const blend = smoothstep(clamped - index);

      const x = (from.x + (to.x - from.x) * blend) * width;
      const y = (from.y + (to.y - from.y) * blend) * height;
      const depth = from.depth + (to.depth - from.depth) * blend;

      if (!origin || emerged >= 1) return { x, y, depth };

      return {
        x: origin.x + (x - origin.x) * emerged,
        y: origin.y + (y - origin.y) * emerged,
        depth,
      };
    }

    const projected = points.map(() => ({ x: 0, y: 0, scale: 0, depth: 0 }));

    const particles: Particle[] = [];
    let nextParticle = 0;

    function shed(x: number, y: number, driftX: number, driftY: number) {
      const particle: Particle = {
        x,
        y,
        // Cast off roughly opposite the object's travel, with enough jitter
        // that the spray does not read as a straight ribbon.
        vx: -driftX * 0.26 + (random() - 0.5) * 0.4,
        vy: -driftY * 0.26 + (random() - 0.5) * 0.4,
        age: 0,
        ttl: PARTICLE_TTL[0] + random() * (PARTICLE_TTL[1] - PARTICLE_TTL[0]),
        size: 0.8 + random() * 2,
        phase: random() * Math.PI * 2,
        // Weighted toward ink rather than the accent, which is what makes the
        // tail read as dark specks catching the light instead of a green haze.
        warm: random(),
      };

      if (particles.length < MAX_PARTICLES) {
        particles.push(particle);
      } else {
        // Overwrite the oldest slot rather than shifting the array.
        particles[nextParticle % MAX_PARTICLES] = particle;
        nextParticle += 1;
      }
    }

    let frame = 0;
    let spin = 0;
    let last = performance.now();
    let previous: { x: number; y: number } | null = null;
    /** Carries the fractional part of the spawn count between frames. */
    let spawnDebt = 0;
    /**
     * Smoothed direction of travel, +1 down the page and -1 up it. The trail
     * is laid out against this, so scrolling up walks the line back the way it
     * came instead of leaving it pointing the wrong way. Smoothed rather than
     * a raw sign so the flip is a sweep, not a snap; held through a pause so
     * the line does not collapse when you stop.
     */
    let heading = 1;

    function draw(now: number) {
      frame = requestAnimationFrame(draw);

      const delta = Math.min(now - last, 48);
      last = now;

      if (document.hidden || !width || !height) return;

      const travel = targetU - easedU;
      if (Math.abs(travel) > 0.0015) {
        heading += (Math.sign(travel) - heading) * 0.08;
      }

      // Chases the real scroll position rather than snapping to it, so a flick
      // of the wheel arcs the object between waypoints instead of teleporting.
      easedU += travel * 0.07;
      spin += delta * 0.00012;

      const origin = originPoint();

      // How far the object has separated. 0 = still inside the lattice.
      const emerged = origin
        ? easeOut(Math.min(1, window.scrollY / (height * EMERGE_VIEWPORTS)))
        : 1;

      const here = pointAt(easedU, origin, emerged);
      const cx = here.x;
      const cy = here.y;

      // It grows out of the lattice rather than arriving at full size, and
      // starts faint - though not from nothing. A speck sitting inside the
      // wireframe is what makes it read as having come from there.
      const spread = Math.min(width, height) * (compact ? 0.115 : 0.085);
      const size = spread * here.depth * (0.16 + 0.84 * emerged);
      const presence = 0.22 + 0.78 * emerged;

      // Per-frame travel, used to aim the spray and to decide how much there is.
      const driftX = previous ? cx - previous.x : 0;
      const driftY = previous ? cy - previous.y : 0;
      const speed = Math.hypot(driftX, driftY);
      previous = { x: cx, y: cy };

      const ink = readVar('--foreground', '30 8% 12%');
      const sage = readVar('--primary', '166 24% 30%');

      // Dark mode needs materially more alpha for the same apparent weight:
      // light ink on a near-black ground reads far fainter than dark ink on
      // cream at the same value.
      const dark = document.documentElement.classList.contains('dark');
      const lift = dark ? 1.75 : 1;

      context!.clearRect(0, 0, width, height);
      context!.lineCap = 'round';
      context!.lineJoin = 'round';

      // ---- The line -------------------------------------------------------
      // Sampled against `heading`, so it trails behind the direction of
      // travel in both directions. A pure function of position, so there is
      // nothing to accumulate and scrubbing works; it runs through pointAt, so
      // it launches from the lattice with everything else.
      const tail = pointAt(easedU - heading * TRAIL_POINTS * TRAIL_STEP, origin, emerged);

      context!.beginPath();
      for (let i = TRAIL_POINTS; i >= 0; i -= 1) {
        const past = pointAt(easedU - heading * i * TRAIL_STEP, origin, emerged);
        if (i === TRAIL_POINTS) context!.moveTo(past.x, past.y);
        else context!.lineTo(past.x, past.y);
      }

      // Anchored to the trail's real endpoints, so the fade follows it around
      // when the route doubles back or the direction flips.
      const stroke = context!.createLinearGradient(tail.x, tail.y, cx, cy);
      stroke.addColorStop(0, `hsl(${ink} / 0)`);
      stroke.addColorStop(0.55, `hsl(${ink} / ${Math.min(1, 0.16 * emerged * lift).toFixed(3)})`);
      stroke.addColorStop(1, `hsl(${sage} / ${Math.min(1, 0.62 * emerged * lift).toFixed(3)})`);
      context!.strokeStyle = stroke;
      context!.lineWidth = compact ? 1.2 : 1.8;
      context!.stroke();

      // ---- Sparks ---------------------------------------------------------
      // Rate follows speed, so a fast scroll throws a wide spray and an idle
      // page still gives off the occasional ember.
      const rate = (compact ? 0.5 : 1) * (0.35 + Math.min(3.2, speed * 0.075)) * emerged;
      spawnDebt += rate;
      while (spawnDebt >= 1) {
        spawnDebt -= 1;
        // Shed from a real vertex rather than the centre, so the spray starts
        // at the object's surface and inherits its silhouette.
        const from = projected[Math.floor(random() * projected.length)]!;
        shed(from.x || cx, from.y || cy, driftX, driftY);
      }

      for (const particle of particles) {
        particle.age += delta;
        if (particle.age >= particle.ttl) continue;

        particle.x += particle.vx * delta * 0.06;
        particle.y += particle.vy * delta * 0.06;
        // A touch of drag, so they slow into stillness instead of sailing off.
        particle.vx *= 0.997;
        particle.vy *= 0.997;

        const life = 1 - particle.age / particle.ttl;
        // Two thirds steady, one third pulsing, so they glitter without
        // strobing.
        const twinkle = 0.66 + 0.34 * Math.sin(particle.phase + now * 0.009);
        // life-squared rather than linear: a spark holds its weight for most
        // of its life then goes quickly. Linear over a lifetime this long
        // leaves the whole tail sitting at half strength.
        const alpha = life * life * twinkle * presence * lift * 1.15;
        if (alpha < 0.012) continue;

        const hue = particle.warm > 0.62 ? sage : ink;
        const radius = particle.size * (0.45 + life * 0.55);

        // Brighter sparks get a halo, which is what separates a sparkle from a
        // dot. Only the top third, to keep the fill count down.
        if (particle.warm > 0.7) {
          context!.fillStyle = `hsl(${hue} / ${(alpha * 0.28).toFixed(3)})`;
          context!.beginPath();
          context!.arc(particle.x, particle.y, radius * 3.4, 0, Math.PI * 2);
          context!.fill();
        }

        context!.fillStyle = `hsl(${hue} / ${Math.min(1, alpha).toFixed(3)})`;
        context!.beginPath();
        context!.arc(particle.x, particle.y, radius, 0, Math.PI * 2);
        context!.fill();
      }

      // ---- The solid ------------------------------------------------------
      // Yaw runs off position, so the tumble is something the reader drives -
      // and it unwinds when they scroll back up. The constant spin only keeps
      // it from looking frozen while idle.
      const yaw = easedU * 1.9 + spin;
      const pitch = Math.sin(easedU * 0.9) * 0.55;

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

        context!.strokeStyle = `hsl(${ink} / ${Math.min(1, (0.12 + t * 0.42) * presence * lift).toFixed(3)})`;
        context!.lineWidth = 0.6 + t * 0.7;
        context!.beginPath();
        context!.moveTo(pa.x, pa.y);
        context!.lineTo(pb.x, pb.y);
        context!.stroke();
      }

      for (const slot of projected) {
        const t = Math.min(1, Math.max(0, (slot.scale - 0.75) / 0.6));
        context!.fillStyle = `hsl(${ink} / ${Math.min(1, (0.18 + t * 0.45) * presence * lift).toFixed(3)})`;
        context!.beginPath();
        context!.arc(slot.x, slot.y, 0.9 + t * 1.3, 0, Math.PI * 2);
        context!.fill();
      }

      // A single lit vertex, so the tumble has something to read against.
      const lead = projected.reduce((best, slot) => (slot.depth < best.depth ? slot : best));
      context!.fillStyle = `hsl(${sage} / ${Math.min(1, 0.85 * presence * lift).toFixed(3)})`;
      context!.beginPath();
      context!.arc(lead.x, lead.y, compact ? 2 : 2.6, 0, Math.PI * 2);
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
      className="pointer-events-none fixed inset-0 h-full w-full opacity-[0.55] dark:opacity-[0.75]"
      // First in the document and at z-index 0, so every section after it
      // paints on top. Text must never have to compete with this.
      style={{ zIndex: 0 }}
    />
  );
}
