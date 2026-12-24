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

export function createField(context: CanvasRenderingContext2D) {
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

  const projected = nodes.map(() => ({ x: 0, y: 0, scale: 0, depth: 0 }));
  return function draw(time: number, mx: number, my: number, dark: boolean) {
    const yaw = time * 0.062 + mx * 0.32;
    const pitch = -0.18 + my * 0.2;
    const cx = 0,
      cy = 0,
      scale = 222;
    const inkColor = dark ? '38 18% 92%' : '30 8% 12%';
    const sageColor = dark ? '166 24% 64%' : '166 24% 30%';
    const intensity = 0.28;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const cosX = Math.cos(pitch);
    const sinX = Math.sin(pitch);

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

      context.strokeStyle = `hsl(${inkColor} / ${alpha.toFixed(3)})`;
      context.lineWidth = Math.max(0.4, nearness * 0.9);
      context.beginPath();
      context.moveTo(pa.x, pa.y);
      context.lineTo(pb.x, pb.y);
      context.stroke();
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
      context.fillStyle = accent
        ? `hsl(${sageColor} / ${Math.min(1, alpha * 1.5).toFixed(3)})`
        : `hsl(${inkColor} / ${alpha.toFixed(3)})`;

      context.beginPath();
      context.arc(p.x, p.y, Math.max(0.6, p.scale * (accent ? 2.4 : 1.5)), 0, Math.PI * 2);
      context.fill();
    }
  };
}
