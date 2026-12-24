// Each particle represents a small clump in the cross section of the glass.
// Contacts are solved in vessel coordinates. The loose stream falls in world
// coordinates so rotating the glass cannot steer grains already in flight.
const count = 1440;
const step = 1 / 100;
const gravity = 3200;
const cellSize = 4;
const stride = 52;
const halfTurn = Math.PI;
const flowStart = 27.04;
const pourSeconds = 25.45;
const preRoll = 29;
const { sin, cos, abs, min, max, sqrt } = Math;
const clamp = (x: number, lo: number, hi: number) => min(hi, max(lo, x));

const ease = (u: number) => u * u * (3 - 2 * u);
const turnDuration = 2.35;

export function glassPose(seconds: number, pointer: number) {
  const t = seconds + 7;
  const cycle = Math.floor(t / 28);
  const phase = t - cycle * 28;
  const u = clamp((phase - 25.25) / turnDuration, 0, 1);
  const tilt = ease(clamp(min(phase, 25 - phase) / 2.7, 0, 1));
  const roll = (0.135 + 0.033 * sin(seconds * 0.68) + pointer * 0.092) * tilt;
  const flip = halfTurn * ease(u);
  // Derivatives of the turn in radians per simulation step.
  const omega = (6 * halfTurn * u * (1 - u) * step) / turnDuration;
  const alpha = u > 0 && u < 1 ? 6 * halfTurn * (1 - 2 * u) * (step / turnDuration) ** 2 : 0;
  return { angle: cycle * halfTurn + flip + roll, tilt, flip, phase, cycle, omega, alpha };
}

// Tabulate the cubic inner wall used by the renderer, including its normal.
const wall = new Float32Array(160);
const tangent = new Float32Array(160);
for (let j = 0; j <= 144; j++) {
  let lo = 0,
    hi = 1;
  for (let i = 0; i < 18; i++) {
    const u = (lo + hi) * 0.5,
      v = 1 - u;
    if (135 * v * v * u + 117 * v * u * u + 144 * u * u * u < j) lo = u;
    else hi = u;
  }
  const u = (lo + hi) * 0.5;
  wall[j] = 6 + 324 * u * u - 245 * u * u * u;
  tangent[j] = (648 * u - 735 * u * u) / (135 - 306 * u + 486 * u * u);
}
wall.fill(85, 145);

export function createSand() {
  let seed = 392;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const buffer = () => new Float32Array(count);
  const x = buffer(),
    y = buffer(),
    oldX = buffer(),
    oldY = buffer(),
    r = buffer();
  const next = new Int16Array(count),
    grid = new Int16Array(stride * 84);
  const offsets = [0, -1, 1, -stride - 1, -stride, -stride + 1, stride - 1, stride, stride + 1];
  // A grain in free fall is integrated separately until its first contact.
  const chamber = new Int8Array(count);
  const flying = new Int8Array(count);
  const driftX = buffer(),
    fallSpeed = buffer();
  const flightX = buffer(),
    flightY = buffer();
  const floor = Float32Array.from({ length: 204 }, (_, i) => 153 - 0.00162 * (i - 102) ** 2);
  const surface = floor.slice();
  const loose = new Uint8Array(count);
  // Unconfined grains shed by a collapsing bank feel full gravity until
  // they make contact with their neighbours or the glass again.
  const touching = new Uint8Array(count).fill(1);
  // Resolve a small spray of fines at the actual impact point.
  const sparks = Array.from({ length: 64 }, () => ({ x: 0, y: 0, vx: 0, vy: 0, life: 0 }));
  const tails = Array.from({ length: 5 }, () => ({ height: 0, speed: 0, age: 5 }));
  let slot = 0;
  function land(i: number, h: number) {
    const side = flying[i]!;
    // Keep the back of this parcel visible for the rest of its flight.
    const tail = tails[slot % tails.length]!;
    tail.height = Math.hypot(x[i]!, h);
    tail.speed = fallSpeed[i]!;
    tail.age = 0;
    flying[i] = 0;
    loose[i] = 17;
    // The local downhill direction biases rolling. A steeper face sheds more fines.
    const slope = clamp((sample(x[i]! + 4) - sample(x[i]! - 4)) / 8, -0.7, 0.7);
    const impact = clamp(fallSpeed[i]! / 8, 0.62, 1.22);
    const drift =
      ((random() - 0.5) * 1.85 + slope * 1.25) * impact +
      clamp((x[i]! - oldX[i]!) * 0.11, -0.25, 0.25);
    y[i] = side * h;
    oldX[i] = x[i]! - drift;
    oldY[i] = y[i]! - side * 0.85 * impact;
    const grain = sparks[slot++ % sparks.length]!;
    grain.x = x[i]!;
    grain.y = y[i]!;
    grain.vx = drift * (0.55 + random() * 0.55) + slope * 0.42;
    grain.vy = -side * min(1.65, tail.speed * (0.07 + random() * 0.15));
    grain.life = 18;
  }
  function sample(a: number) {
    const pos = clamp(a + 102, 0, 202);
    const j = Math.floor(pos);
    return surface[j]! + (surface[j + 1]! - surface[j]!) * (pos - j);
  }
  const shade = buffer();
  let clock = 0;
  let direction = 1;
  let batch = 0;
  function init() {
    let i = 0;
    const delivered = Math.round((count * (7 + 28 - flowStart - preRoll * step)) / pourSeconds);
    for (const side of [1, -1]) {
      const end = side === 1 ? delivered : count;
      const sites = [];
      for (let row = 0; row < 49; row++) {
        const h = 3 + row * 3.03;
        for (let col = -28; col <= 28; col++) {
          const a = (col + (row % 2) * 0.5) * 3.5;
          if (abs(a) + 2 > wall[Math.floor(h)]! || h > 154 - 12 * (a / 85) ** 2) continue;
          const level = side === 1 ? h - 0.56 * abs(a - 12) : h - 0.135 * a;
          sites.push({ a, h, level });
        }
      }
      sites.sort((a, b) => side * (b.level - a.level));
      for (const site of sites) {
        if (i === end) break;
        x[i] = oldX[i] = site.a + random() * 0.3;
        y[i] = oldY[i] = side * site.h;
        r[i] = 1.41 + random() * 0.36;
        chamber[i] = side;
        shade[i] = random();
        i++;
      }
    }
  }
  init();

  function constrain(i: number, dx: number, dy: number) {
    // Slide along the curved wall and the rounded cap, with contact friction.
    const sign = chamber[i]!;
    let h = max(1.8, y[i]! * sign);
    let a = x[i]!;
    const cap = 155 - 0.00162 * a * a - r[i]!;
    if (h > cap) {
      touching[i] = 1;
      a -= 0.00324 * a * (h - cap) + dx * 0.24;
      h = cap;
    }
    const j = Math.min(143, h | 0);
    const slope = tangent[j]!;
    const side = a < 0 ? -1 : 1;
    const penetration = abs(a) + r[i]! - wall[j]! - slope * (h - j);
    if (penetration > 0) {
      touching[i] = 1;
      const force = penetration / (1 + slope * slope);
      a -= side * force;
      h += slope * force;
      const drag = ((dy * sign + side * slope * dx) / (1 + slope * slope)) * 0.065;
      h -= drag;
      a -= side * slope * drag;
    }
    x[i] = a;
    y[i] = sign * max(h, 1.8);
  }

  function tick(angle: number, feed: boolean, omega = 0, alpha = 0) {
    const sx = sin(angle),
      cy = cos(angle);
    const g = gravity * step * step;
    const gx = sx * g,
      gy = cy * g;
    const outlet = gy > 0 ? 1 : -1;
    if (direction !== outlet) {
      direction = outlet;
      batch = 0;
    }
    let exit = -1,
      nearest = Infinity;
    grid.fill(-1);
    surface.set(floor);
    // Gradually release static contacts as the vessel tips onto its side.
    const slide = ease(clamp((abs(sx) - 0.15) / 0.52, 0, 1));
    for (let i = 0; i < count; i++) {
      if (flying[i] || !touching[i] || chamber[i] !== outlet) continue;
      // A bouncing grain cannot support the stream. Only include the slower
      // part of the rolling layer when measuring the surface.
      if (loose[i]! && (loose[i]! > 13 || (oldY[i]! - y[i]!) * outlet > 0.25)) continue;
      const h = y[i]! * outlet;
      const j = Math.round(x[i]!) + 102;
      for (let k = -2; k <= 2; k++) surface[j + k] = min(surface[j + k]!, h - 1.5 + 0.24 * k * k);
    }
    for (const tail of tails) tail.age++;
    for (const grain of sparks) {
      if (!grain.life) continue;
      grain.life--;
      grain.vx += gx;
      grain.vy += gy;
      grain.x += grain.vx;
      grain.y += grain.vy;
      if (grain.y * outlet >= sample(grain.x)) {
        grain.y = sample(grain.x) * outlet;
        const slope = clamp((sample(grain.x + 3) - sample(grain.x - 3)) / 6, -0.7, 0.7);
        grain.vx = grain.vx * 0.8 + slope * 0.28;
        grain.vy *= -0.24;
      }
    }
    for (let i = 0; i < count; i++) {
      const a = x[i]!,
        b = y[i]!;
      const vx = a - oldX[i]!,
        vy = b - oldY[i]!;
      oldX[i] = a;
      oldY[i] = b;
      if (flying[i]) {
        fallSpeed[i]! += g;
        const wx = (flightX[i]! += driftX[i]!);
        const wy = (flightY[i]! += fallSpeed[i]!);
        x[i] = cy * wx + sx * wy;
        y[i] = cy * wy - sx * wx;
        // Sample across the footprint of the stream to avoid building
        // a tower on a single, transient peak.
        const centre = sample(x[i]!);
        const shoulder = (sample(x[i]! - 4) + sample(x[i]! + 4)) * 0.5;
        const h = centre + clamp((shoulder - centre) * 0.56, -0.8, 2.1) - 0.7;
        if (y[i]! * outlet < h) continue;
        land(i, h);
      } else {
        const feeding = chamber[i] !== outlet;
        const fresh = loose[i]! / 17;
        const restDrag = feeding ? 0.949 : 0.86 + 0.085 * fresh;
        const restWeight = feeding ? 0.21 : 0.18 + 0.27 * fresh;
        const drag = touching[i] ? restDrag + (0.96 - restDrag) * slide : 0.997;
        const weight = touching[i] ? restWeight + (0.43 - restWeight) * slide : 1;
        // In the rotating frame the bed lags the rim, then runs on briefly
        // as the glass brakes. Contacts against the walls dissipate the motion.
        const ax = gx + omega * omega * a + alpha * b + 2 * omega * vy;
        const ay = gy + omega * omega * b - alpha * a - 2 * omega * vx;
        x[i] = a + vx * drag + ax * weight;
        y[i] = b + vy * drag + ay * weight;
      }
      touching[i] = 0;
      constrain(i, x[i]! - oldX[i]!, y[i]! - oldY[i]!);
      const dist = -y[i]! * outlet;
      if (dist > 0 && dist < nearest) {
        nearest = dist;
        exit = i;
      }
      const k = (((x[i]! + 104) / cellSize) | 0) + stride * (((y[i]! + 168) / cellSize) | 0);
      next[i] = grid[k]!;
      grid[k] = i;
    }

    // Sequential position constraints. Limit sideways slip in proportion to
    // normal compression to support a slope until its surface starts to shed.
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < count; i++) {
        if (flying[i]) continue;
        let a = x[i]!,
          b = y[i]!;
        const k = (((a + 104) / cellSize) | 0) + stride * (((b + 168) / cellSize) | 0);
        for (let n = 0; n < 9; n++) {
          for (let j = grid[k + offsets[n]!]!; j >= 0; j = next[j]!) {
            if (j >= i) continue;
            const dx = a - x[j]!,
              dy = b - y[j]!;
            const d2 = dx * dx + dy * dy;
            const span = r[i]! + r[j]!;
            if (d2 >= span * span || d2 === 0) continue;

            touching[i] = touching[j] = 1;
            const d = sqrt(d2);
            const force = ((span - d) * 0.5) / d;
            const travel =
              ((dy * (a - oldX[i]! - x[j]! + oldX[j]!) - dx * (b - oldY[i]! - y[j]! + oldY[j]!)) *
                0.42) /
              d2;
            // Freshly landed sand slips past the packed bed before coming to rest.
            const limit = force * (0.88 - (0.68 * max(loose[i]!, loose[j]!)) / 17);
            const friction = clamp(travel, -limit, limit);
            const shiftX = dx * force - dy * friction;
            const shiftY = dy * force + dx * friction;
            a += shiftX;
            b += shiftY;
            x[j]! -= shiftX;
            y[j]! -= shiftY;
          }
        }
        x[i] = a;
        y[i] = b;
        constrain(i, 0, 0);
      }
    }
    // Static friction arrests slow creep in the packed bed. The threshold
    // vanishes during the turn so that a bank can break loose and avalanche.
    for (let i = 0; i < count; i++) {
      if (!flying[i] && y[i]! * chamber[i]! < 1.8) y[i] = chamber[i]! * 1.8;
      if (loose[i]) loose[i] = loose[i]! - 1;
      if (slide === 1 || flying[i] || chamber[i] !== outlet) continue;
      // Overlapping parcels near impact are being packed together. Their
      // separation correction should not launch them back up the stream.
      if (loose[i]! > 0 && (oldY[i]! - y[i]!) * outlet > 0.18) oldY[i] = y[i]! + 0.18 * outlet;
      const dx = x[i]! - oldX[i]!,
        dy = y[i]! - oldY[i]!;
      if (dx * dx + dy * dy < 0.00214 * (1 - slide) * (1 - loose[i]! / 17)) {
        x[i] = oldX[i]!;
        y[i] = oldY[i]!;
      }
    }
    if (!feed) return;
    // Meter the neck instead of letting a wide opening dump the reservoir.
    batch += (step * count) / pourSeconds;
    if (batch >= 1 && exit !== -1 && nearest < 9) {
      batch -= 1;
      chamber[exit] = outlet;
      flying[exit] = outlet;
      x[exit] = (random() - 0.5) * 1.3;
      y[exit] = outlet * 1.8;
      flightX[exit] = cy * x[exit]! - sx * y[exit]!;
      flightY[exit] = sx * x[exit]! + cy * y[exit]!;
      driftX[exit] = (random() - 0.5) * 0.05;
      fallSpeed[exit] = 0.42 + random() * 0.42;
      oldX[exit] = x[exit]! - sx * fallSpeed[exit]!;
      oldY[exit] = y[exit]! - cy * fallSpeed[exit]!;
    }
  }

  // Start partway through a pour, including the airborne grains.
  for (let i = 0; i < preRoll; i++) tick(0.135, true);
  function advance(time: number, mx: number) {
    while (clock + step <= time + 1e-7) {
      clock += step;
      const pose = glassPose(clock, mx);
      tick(pose.angle, pose.phase < 25.24 || pose.phase > flowStart, pose.omega, pose.alpha);
    }
    return clamp(1 - (time - clock) / step, 0, 1);
  }
  return {
    advance,
    x,
    y,
    r,
    shade,
    flying,
    oldX,
    oldY,
    sparks,
    tails,
    flightX,
    flightY,
    driftX,
    fallSpeed,
  };
}
