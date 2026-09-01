'use client';

import * as React from 'react';

/**
 * A wireframe solid that travels the length of the page as you scroll, shedding
 * sparks as it goes.
 *
 * One fixed canvas behind the whole document. Scroll progress - 0 at the top,
 * 1 at the bottom - drives everything: where the object sits in the viewport,
 * how far it has tumbled, and how big it is. Scrolling does not slide it past
 * you like a parallax layer; it flies it along a route, weaving across the
 * measure and back.
 *
 * It does not simply appear somewhere. For the first stretch of the page it is
 * pinned to the centre of the hero's lattice and barely there, then peels off
 * and grows into the route - so it reads as something that came out of the
 * object in the hero rather than as a second, unrelated decoration.
 *
 * Behind it, two things. A line tracing the route it came in on, and a long
 * tail of particles shed from its own vertices - each drifting, twinkling and
 * dying. The line alone was a tidy diagram of where the object had been; the
 * particles alone had nothing tying them to a path. Together the line reads as
 * the trajectory and the sparks as what is coming off it.
 *
 * Both follow the direction of travel: scroll up and the line lays itself back
 * out the way it came rather than continuing to point down the page.
 *
 * The particles are the one stateful part. Everything else is a pure function
 * of scroll progress, so scrubbing backwards works and nothing needs resetting
 * on resize; the particle pool is fixed-size and recycled, so it cannot grow
 * without bound however long the page is scrubbed.
 *
 * Entirely decorative: behind everything, `pointer-events: none`, and skipped
 * outright under reduced motion. If none of it runs, the page is the page.
 */

const NODES = 30;
const LINK_DISTANCE = 0.78;
const FOCAL = 3;

/**
 * Progress over which the object separates from the hero lattice. About 8% of
 * a page this length is a third of a screen of scrolling - long enough to read
 * as detaching, short enough to be done by the time the hero has gone.
 */
const EMERGE_UNTIL = 0.08;

/**
 * Trail geometry. The product of these two is how much of the page's progress
 * the line spans - 0.22 here, so roughly a fifth of the route trails behind.
 * Much past that and the route's own weave doubles back on itself and the line
 * stops reading as a trajectory and starts reading as a scribble.
 */
const TRAIL_POINTS = 44;
const TRAIL_STEP = 0.005;

/**
 * Recycled pool, fixed so the cost per frame has a ceiling. Long lives need a
 * big pool: at speed the spawn rate would ask for ~560 at once, and the cap is
 * what bounds the tail rather than the lifetime.
 */
const MAX_PARTICLES = 240;
const PARTICLE_TTL = [1700, 3900] as const;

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
 * path never quite repeats over a page and the object does not look like it is
 * orbiting one spot.
 *
 * The bands are derived from the object's own extent rather than eyeballed. At
 * its nearest the solid projects to about a 135px half-extent, so a vertical
 * band of 0.25-0.75 keeps its top edge at y=90 on a 900px viewport, clear of
 * the 57px sticky header. Horizontally 0.17-0.83 leaves it 109px inside a
 * 1440px viewport.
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

/** Ease-out cubic. Fast off the mark, settling into the route. */
function easeOut(t: number) {
  return 1 - Math.pow(1 - t, 3);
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
  /**
   * Which way this spark curls. A tail where every spark flies straight reads
   * as a spray of debris; a little rotation in the drift makes it read as
   * something moving through air.
   */
  curl: number;
  /**
   * A rare few sparks are flares: larger, longer-lived, and drawn with a
   * four-point glint. Without them the tail is uniform, and uniform is what a
   * particle system looks like rather than what sparks look like.
   */
  flare: boolean;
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

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      if (!width || !height) return;
      compact = width < 768;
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

    // Looked up lazily and retried while missing, because this component and
    // the hero's canvas mount in the same commit and the order is not ours to
    // depend on. Null below `lg`, where the hero object is not rendered.
    let originEl: Element | null = null;

    function originPoint(): { x: number; y: number } | null {
      if (!originEl) originEl = document.querySelector('[data-hero-object]');
      if (!originEl) return null;
      const rect = originEl.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    }

    /** Where the object is at a given progress, with the launch blended in. */
    function pointAt(progress: number, origin: { x: number; y: number } | null) {
      const route = routeAt(progress);
      const x = route.x * width;
      const y = route.y * height;
      if (!origin) return { x, y };
      const t = easeOut(Math.min(1, progress / EMERGE_UNTIL));
      return { x: origin.x + (x - origin.x) * t, y: origin.y + (y - origin.y) * t };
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
        curl: (random() - 0.5) * 0.055,
        flare: random() > 0.93,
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
     * Smoothed direction of travel, +1 down the page and -1 up it. The line is
     * laid out against this, so scrolling up walks it back the way it came
     * instead of leaving it pointing the wrong way. Smoothed rather than a raw
     * sign so the flip is a sweep, not a snap, and held through a pause so the
     * line does not collapse when you stop.
     */
    let heading = 1;

    function draw(now: number) {
      frame = requestAnimationFrame(draw);

      const delta = Math.min(now - last, 48);
      last = now;

      if (document.hidden || !width || !height) return;

      const travel = target - eased;
      if (Math.abs(travel) > 0.0002) {
        heading += (Math.sign(travel) - heading) * 0.08;
      }

      // Chases the real scroll position rather than snapping to it, so a flick
      // of the wheel arcs the object along the route instead of teleporting it.
      eased += travel * 0.07;
      spin += delta * 0.00012;

      const origin = originPoint();

      // How far the object has separated. 0 = still inside the lattice.
      const emerged = origin ? easeOut(Math.min(1, eased / EMERGE_UNTIL)) : 1;

      const here = routeAt(eased);
      const { x: cx, y: cy } = pointAt(eased, origin);

      // It grows out of the lattice rather than arriving at full size, and
      // starts faint - though not from nothing. A speck sitting inside the
      // wireframe is what makes it read as having come from there.
      const spread = Math.min(width, height) * (compact ? 0.115 : 0.085);
      const size = spread * here.depth * (0.16 + 0.84 * emerged);
      const presence = 0.22 + 0.78 * emerged;

      // Per-frame travel, used both to aim the spray and to decide how much of
      // it there is.
      const driftX = previous ? cx - previous.x : 0;
      const driftY = previous ? cy - previous.y : 0;
      const speed = Math.hypot(driftX, driftY);
      previous = { x: cx, y: cy };

      const ink = readVar('--foreground', '30 8% 12%');
      const sage = readVar('--primary', '166 24% 30%');

      // Dark mode needs materially more alpha for the same apparent weight:
      // light ink on a near-black ground reads far fainter than dark ink on
      // cream at the same value, and the canvas itself is held at a lower
      // opacity there to keep it off the text.
      const dark = document.documentElement.classList.contains('dark');
      const lift = dark ? 1.75 : 1;

      context!.clearRect(0, 0, width, height);
      context!.lineCap = 'round';
      context!.lineJoin = 'round';

      // ---- The line -------------------------------------------------------
      // The route sampled behind the current position. Pure function of
      // progress, so there is nothing to accumulate and scrubbing backwards
      // works; it runs through pointAt so it launches from the lattice with
      // everything else.
      const tail = pointAt(Math.max(0, eased - heading * TRAIL_POINTS * TRAIL_STEP), origin);

      context!.beginPath();
      for (let i = TRAIL_POINTS; i >= 0; i -= 1) {
        const past = pointAt(Math.max(0, eased - heading * i * TRAIL_STEP), origin);
        if (i === TRAIL_POINTS) context!.moveTo(past.x, past.y);
        else context!.lineTo(past.x, past.y);
      }

      // Anchored to the trail's real endpoints. A gradient assuming the tail
      // sits to the left inverts every time the route weaves back the other
      // way, which is twice a page - and now also whenever the heading flips.
      const glow = context!.createLinearGradient(tail.x, tail.y, cx, cy);
      glow.addColorStop(0, `hsl(${sage} / 0)`);
      glow.addColorStop(1, `hsl(${sage} / ${Math.min(1, 0.2 * emerged * lift).toFixed(3)})`);

      const stroke = context!.createLinearGradient(tail.x, tail.y, cx, cy);
      stroke.addColorStop(0, `hsl(${ink} / 0)`);
      stroke.addColorStop(0.55, `hsl(${ink} / ${Math.min(1, 0.16 * emerged * lift).toFixed(3)})`);
      stroke.addColorStop(1, `hsl(${sage} / ${Math.min(1, 0.62 * emerged * lift).toFixed(3)})`);

      // Two passes over the same path: a wide soft one under a crisp one. A
      // single hairline is thin enough to alias into nothing against a dark
      // ground; the underlay is what gives it presence without thickening it.
      context!.strokeStyle = glow;
      context!.lineWidth = compact ? 5 : 8;
      context!.stroke();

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

        // Curl the velocity a little each frame, so the tail drifts and folds
        // instead of every spark flying off on its own straight line.
        const turn = particle.curl * delta * 0.06;
        const cosT = Math.cos(turn);
        const sinT = Math.sin(turn);
        const vx = particle.vx * cosT - particle.vy * sinT;
        particle.vy = particle.vx * sinT + particle.vy * cosT;
        particle.vx = vx;

        particle.x += particle.vx * delta * 0.06;
        particle.y += particle.vy * delta * 0.06;
        // A touch of drag, so they slow into stillness instead of sailing off.
        particle.vx *= 0.997;
        particle.vy *= 0.997;

        const life = 1 - particle.age / particle.ttl;
        // The twinkle. Two thirds steady, one third pulsing, so they glitter
        // without strobing.
        const twinkle = 0.66 + 0.34 * Math.sin(particle.phase + now * 0.009);
        // life-squared rather than linear, so a spark holds its weight for
        // most of its life and then goes quickly - a linear fade over this
        // long a lifetime leaves the whole tail sitting at half strength.
        const alpha = life * life * twinkle * presence * lift * 1.15;
        if (alpha < 0.012) continue;

        const hue = particle.warm > 0.62 ? sage : ink;
        const radius = particle.size * (0.45 + life * 0.55) * (particle.flare ? 1.7 : 1);

        // Brighter sparks get a halo, which is what separates a sparkle from
        // a dot. Only the top third, to keep the fill count down.
        if (particle.warm > 0.7 || particle.flare) {
          context!.fillStyle = `hsl(${hue} / ${(alpha * 0.28).toFixed(3)})`;
          context!.beginPath();
          context!.arc(particle.x, particle.y, radius * 3.4, 0, Math.PI * 2);
          context!.fill();
        }

        context!.fillStyle = `hsl(${hue} / ${Math.min(1, alpha).toFixed(3)})`;
        context!.beginPath();
        context!.arc(particle.x, particle.y, radius, 0, Math.PI * 2);
        context!.fill();

        // Flares get a four-point glint - two strokes, no gradient. It is the
        // cheapest thing that reads as light rather than as a bigger dot, and
        // at roughly one spark in fourteen it stays an accent.
        if (particle.flare) {
          const arm = radius * (2.6 + twinkle * 1.4);
          context!.strokeStyle = `hsl(${hue} / ${Math.min(1, alpha * 0.75).toFixed(3)})`;
          context!.lineWidth = Math.max(0.5, radius * 0.3);
          context!.beginPath();
          context!.moveTo(particle.x - arm, particle.y);
          context!.lineTo(particle.x + arm, particle.y);
          context!.moveTo(particle.x, particle.y - arm);
          context!.lineTo(particle.x, particle.y + arm);
          context!.stroke();
        }
      }

      // ---- The solid ------------------------------------------------------
      // Yaw runs off scroll, so the tumble is something the reader drives; the
      // constant spin only keeps it from looking frozen while idle.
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
