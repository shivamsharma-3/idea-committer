'use client';

import * as React from 'react';

/**
 * The library's object: a lattice made of cards.
 *
 * Two earlier attempts missed in opposite directions. A ring of cards was too
 * geometric - a carousel is a mechanism, and this page is not offering a
 * mechanism. An orrery was too diagrammatic: precise, but about orbits, which
 * has nothing to do with a shelf of things you could build.
 *
 * This one borrows the landing page's actual structure - a cloud of nodes held
 * together by proximity lines - and changes what a node is. On the landing page
 * a node is a dot, and the argument is "a structure holds together". Here every
 * node is a small card, so the same structure says something about this page
 * instead: a library is a lot of separate things that are nonetheless related,
 * and you only have to take one of them.
 *
 * So it is recognisably the same family as the hero - same hand-projected 3D,
 * same hairline weight, same sage accent, depth doing the shading - while the
 * units match the card grid immediately below it.
 *
 * Canvas 2D, projected by hand, as the hero lattice is. A few dozen quads and
 * a hundred lines do not justify shipping a WebGL runtime for something that
 * never leaves the header.
 *
 * Entirely decorative: `pointer-events: none`, still under reduced motion, and
 * idle whenever the tab is hidden or it is scrolled out of view.
 */

type Vec3 = { x: number; y: number; z: number };

const TILES = 34;
const FOCAL = 5.2;
/** How far the cloud reaches. Raised to open the gaps between cards. */
const SPREAD = 1.95;
/**
 * The cloud is wider than it is tall, so it fills a landscape box instead of
 * sitting as a circle in the middle of one with dead air either side.
 */
const STRETCH_X = 1.6;
/** Cards, so taller than wide, matching the grid below. */
const TILE_W = 0.26;
const TILE_H = 0.364;
/**
 * Distance within which two cards are drawn as related. Scaled with SPREAD:
 * left alone, a wider cloud simply loses all its links and stops reading as a
 * lattice at all.
 */
const LINK = 1.02;
/** How many tiles carry the accent at once. */
const LIT = 3;

/** Deterministic, so the lattice is identical on every render and every visit. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Tile = {
  home: Vec3;
  /** Each card sits at its own angle, so the cloud turns up edges and faces. */
  yaw: number;
  pitch: number;
  /** Phase for the idle drift, so nothing moves in lockstep. */
  drift: number;
};

function buildTiles(): Tile[] {
  const random = mulberry32(20260902);
  const tiles: Tile[] = [];

  for (let i = 0; i < TILES; i += 1) {
    // Even-ish distribution on a sphere, then pulled inwards at random so it
    // reads as a cloud with a body rather than as a shell.
    const y = 1 - (i / (TILES - 1)) * 2;
    const radius = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = i * 2.399963; // golden angle
    const pull = 0.55 + random() * 0.45;

    tiles.push({
      home: {
        x: Math.cos(theta) * radius * SPREAD * pull * STRETCH_X,
        y: y * SPREAD * pull,
        z: Math.sin(theta) * radius * SPREAD * pull,
      },
      yaw: random() * Math.PI * 2,
      pitch: (random() - 0.5) * 0.9,
      drift: random() * Math.PI * 2,
    });
  }

  return tiles;
}

/**
 * The furthest any tile actually sits from the centre.
 *
 * Measured rather than assumed. Sizing from SPREAD alone over-estimated the
 * cloud, because every tile is pulled inwards by a random factor - so the
 * object was scaled for a radius nothing reached and sat in the middle of its
 * box using less than half of it.
 */
function outerReach(tiles: Tile[]): { x: number; y: number; depth: number } {
  let x = 0;
  let y = 0;
  let depth = 0;
  for (const { home } of tiles) {
    x = Math.max(x, Math.abs(home.x));
    y = Math.max(y, Math.abs(home.y));
    depth = Math.max(depth, Math.hypot(home.x, home.y, home.z));
  }
  // Half a card in each direction, since a card's corners stick out past its
  // centre and it is the corners that hit the edge of the canvas.
  return { x: x + TILE_H / 2, y: y + TILE_H / 2, depth: depth + TILE_H / 2 };
}

export function IdeaLattice({ className }: { className?: string }) {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);

  React.useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext('2d');
    if (!context) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const tiles = buildTiles();
    const reach = outerReach(tiles);

    let width = 0;
    let height = 0;
    let frame = 0;
    let visible = false;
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

    /*
     * The theme's own colours, so light and dark need no second palette.
     *
     * Cached, and refreshed only when the theme actually changes. Reading them
     * inside the draw loop meant a getComputedStyle call - and therefore a
     * forced style recalculation - on every single frame, which is a real cost
     * paid sixty times a second for two values that change about twice a day.
     */
    let colours = { ink: '0 0% 0%', accent: '0 0% 0%' };
    const readPalette = () => {
      const styles = getComputedStyle(canvas);
      colours = {
        ink: styles.getPropertyValue('--foreground').trim(),
        accent: styles.getPropertyValue('--primary').trim(),
      };
    };

    let lastPaint = 0;
    const draw = (now: number) => {
      // This slow decorative rotation does not need a full display refresh rate.
      if (running && now - lastPaint < 32) {
        frame = requestAnimationFrame(draw);
        return;
      }
      lastPaint = now;
      if (width === 0 || height === 0) return;

      const t = (now - start) / 1000;
      const { ink, accent } = colours;

      context.clearRect(0, 0, width, height);
      context.lineCap = 'round';
      context.lineJoin = 'round';

      const cx = width / 2;
      const cy = height / 2;

      /*
       * Sized against BOTH axes, now that the cloud is wider than it is tall.
       * Using min(width, height) alone would keep it square and waste the extra
       * width the box was widened to provide.
       */
      /*
       * The perspective term is taken at roughly half the cloud's depth, not
       * at its front face.
       *
       * Sizing for the maximum magnification means sizing for a case exactly
       * one tile ever reaches, and every other tile is shrunk to pay for it -
       * the object ended up using about a third of its box. Half-depth is
       * representative, and the worst case is a card occasionally grazing the
       * edge, which on a cloud reads as depth rather than as a mistake.
       */
      const nearest = FOCAL / (FOCAL - reach.depth * 0.5);
      const scale = Math.min(
        (width * 0.5 * 0.95) / (reach.x * nearest),
        (height * 0.5 * 0.95) / (reach.y * nearest),
      );

      const spin = t * 0.085;
      const nod = Math.sin(t * 0.13) * 0.22;

      const cosS = Math.cos(spin);
      const sinS = Math.sin(spin);
      const cosN = Math.cos(nod);
      const sinN = Math.sin(nod);

      /** World position of a point, after the cloud's own rotation. */
      const world = (p: Vec3): Vec3 => {
        const x1 = p.x * cosS + p.z * sinS;
        const z1 = -p.x * sinS + p.z * cosS;
        return { x: x1, y: p.y * cosN - z1 * sinN, z: p.y * sinN + z1 * cosN };
      };

      const project = (p: Vec3) => {
        const perspective = FOCAL / (FOCAL + p.z);
        return {
          x: cx + p.x * perspective * scale,
          y: cy + p.y * perspective * scale,
          perspective,
        };
      };

      // Which tiles are lit. Moves slowly and never picks the same set twice
      // running, so the eye has somewhere to go without anything blinking.
      const litOffset = Math.floor(t / 3.1);

      const placed = tiles.map((tile, index) => {
        // A small idle drift, so the cloud breathes instead of rotating rigidly.
        const wobble = Math.sin(t * 0.5 + tile.drift) * 0.035;
        const centre = world({
          x: tile.home.x,
          y: tile.home.y + wobble,
          z: tile.home.z,
        });

        const lit = (index + litOffset * 7) % TILES < LIT;

        return { tile, index, centre, projected: project(centre), lit };
      });

      // ---- The relations, behind everything -------------------------------
      for (let a = 0; a < placed.length; a += 1) {
        for (let b = a + 1; b < placed.length; b += 1) {
          const pa = placed[a]!;
          const pb = placed[b]!;
          const dx = pa.centre.x - pb.centre.x;
          const dy = pa.centre.y - pb.centre.y;
          const dz = pa.centre.z - pb.centre.z;
          const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (distance > LINK) continue;

          // Fades out as the link stretches, and with depth, so the far side of
          // the cloud does not turn into a solid mat of lines.
          const closeness = 1 - distance / LINK;
          const depth = (pa.centre.z + pb.centre.z) / 2;
          const near = Math.max(0, Math.min(1, 1 - (depth + reach.depth) / (reach.depth * 2)));

          context.strokeStyle = `hsl(${ink} / ${0.045 + closeness * near * 0.16})`;
          context.lineWidth = 0.5 + near * 0.35;
          context.beginPath();
          context.moveTo(pa.projected.x, pa.projected.y);
          context.lineTo(pb.projected.x, pb.projected.y);
          context.stroke();
        }
      }

      // ---- The cards, furthest first --------------------------------------
      const order = [...placed].sort((p, q) => q.centre.z - p.centre.z);

      for (const item of order) {
        const { tile, centre, lit } = item;
        const near = Math.max(0, Math.min(1, 1 - (centre.z + reach.depth) / (reach.depth * 2)));

        // Each card keeps its own orientation in the cloud's frame, so the
        // rotation turns some to face you and others to their edge - which is
        // what stops a field of quads reading as stickers on glass.
        /*
         * The card's own axes, carried through the same rotation as the cloud.
         *
         * `world` is a pure rotation about the origin, so a direction is
         * transformed by passing the direction itself. The first version
         * subtracted world(tile.home) from each axis, which is not a basis at
         * all - it left every card's orientation dominated by where it happened
         * to sit, and the field rendered as scattered shards of wildly varying
         * size instead of as cards.
         *
         * `spin` is already inside `world`, so the yaw here stays fixed;
         * adding it again would turn each card twice.
         */
        const right = world({ x: Math.cos(tile.yaw), y: 0, z: Math.sin(tile.yaw) });
        const up = world({ x: 0, y: Math.cos(tile.pitch), z: Math.sin(tile.pitch) });

        const halfW = TILE_W / 2;
        const halfH = TILE_H / 2;
        const corner = (sx: number, sy: number) =>
          project({
            x: centre.x + right.x * halfW * sx + up.x * halfH * sy,
            y: centre.y + right.y * halfW * sx + up.y * halfH * sy,
            z: centre.z + right.z * halfW * sx + up.z * halfH * sy,
          });

        const quad = [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)];

        context.beginPath();
        context.moveTo(quad[0]!.x, quad[0]!.y);
        for (const point of quad.slice(1)) context.lineTo(point.x, point.y);
        context.closePath();

        if (lit) {
          context.save();
          context.shadowColor = `hsl(${accent} / ${0.4 * near})`;
          context.shadowBlur = 18;
          context.fillStyle = `hsl(${accent} / ${0.1 + near * 0.16})`;
          context.fill();
          context.restore();
          context.strokeStyle = `hsl(${accent} / ${0.4 + near * 0.5})`;
          context.lineWidth = 1.1;
        } else {
          context.fillStyle = `hsl(${ink} / ${0.02 + near * 0.05})`;
          context.fill();
          context.strokeStyle = `hsl(${ink} / ${0.08 + near * 0.38})`;
          context.lineWidth = 0.5 + near * 0.55;
        }
        context.stroke();

        /*
         * The card's contents.
         *
         * At this size nothing can be legible, so the goal is not text - it is
         * that the silhouette reads as an idea card rather than as a blank
         * quad. That means the same furniture the real cards below have: a
         * category chip, a title, and a couple of lines of body, laid out in
         * the card's own plane so they keep its perspective.
         *
         * Everything is expressed in card-space (u across, v down, both 0..1)
         * and mapped through the same corners, so a card turned edge-on
         * compresses its contents exactly as it compresses itself.
         */
        const [tl, tr, br, bl] = quad;
        if (!tl || !tr || !br || !bl) continue;

        // Bilinear map from card-space into the projected quad.
        const at = (u: number, v: number) => ({
          x: tl.x + (tr.x - tl.x) * u + (bl.x - tl.x) * v + (tl.x - tr.x + br.x - bl.x) * u * v,
          y: tl.y + (tr.y - tl.y) * u + (bl.y - tl.y) * v + (tl.y - tr.y + br.y - bl.y) * u * v,
        });

        const rule = (u0: number, u1: number, v: number, weight: number, alpha: number) => {
          const a = at(u0, v);
          const b = at(u1, v);
          context.lineWidth = weight;
          context.globalAlpha = alpha;
          context.beginPath();
          context.moveTo(a.x, a.y);
          context.lineTo(b.x, b.y);
          context.stroke();
        };

        context.strokeStyle = lit ? `hsl(${accent})` : `hsl(${ink})`;

        // The category chip: a short, heavier stroke at the top.
        rule(0.16, 0.44, 0.17, 2.2, lit ? 0.55 : 0.1 + near * 0.28);

        // The title: two lines, the second shorter, as a wrapped title falls.
        rule(0.16, 0.84, 0.36, 1.2, lit ? 0.5 : 0.08 + near * 0.26);
        rule(0.16, 0.62, 0.47, 1.2, lit ? 0.5 : 0.08 + near * 0.26);

        // The body: lighter, and set apart from the title.
        rule(0.16, 0.8, 0.66, 0.8, lit ? 0.3 : 0.05 + near * 0.16);
        rule(0.16, 0.7, 0.76, 0.8, lit ? 0.3 : 0.05 + near * 0.16);

        context.globalAlpha = 1;
      }

      frame = requestAnimationFrame(draw);
    };

    const stop = () => {
      if (!running) return;
      running = false;
      cancelAnimationFrame(frame);
    };

    const play = () => {
      if (!width || !height || running || reduced.matches || !visible || document.hidden) return;
      running = true;
      start = performance.now() - 6000;
      frame = requestAnimationFrame(draw);
    };

    /**
     * One frame, drawn synchronously. requestAnimationFrame never runs in a
     * hidden tab, so a canvas that has not yet been visible would otherwise
     * have nothing on it at all - a hole when the page is printed, captured,
     * or opened in a background tab. Motion is conditional; presence is not.
     */
    const still = () => {
      stop();
      resize();
      if (width === 0 || height === 0) return false;
      start = performance.now() - 6000;
      draw(performance.now());
      cancelAnimationFrame(frame);
      return true;
    };

    const onVisibility = () => (document.hidden ? stop() : play());
    const onResize = () => {
      still();
      play();
    };
    const onMotionChange = () => {
      if (reduced.matches) {
        stop();
        still();
      } else {
        play();
      }
    };

    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry?.isIntersecting ?? false;
        if (!visible) {
          stop();
          return;
        }
        if (!running) still();
        play();
      },
      { threshold: 0 },
    );

    readPalette();

    // The theme toggle swaps a class and a data attribute on <html>; that is
    // the only thing that changes these values.
    const themeWatcher = new MutationObserver(() => {
      readPalette();
      if (visible && !running) still();
    });
    themeWatcher.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-theme'],
    });

    observer.observe(canvas);
    window.addEventListener('resize', onResize);
    document.addEventListener('visibilitychange', onVisibility);
    reduced.addEventListener('change', onMotionChange);

    return () => {
      stop();
      themeWatcher.disconnect();
      observer.disconnect();
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
      reduced.removeEventListener('change', onMotionChange);
    };
  }, []);

  return <canvas ref={canvasRef} aria-hidden className={className} style={{ pointerEvents: 'none' }} />;
}
