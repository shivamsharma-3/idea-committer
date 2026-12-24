import { createSand, glassPose } from './sand';
import { createField } from '@/components/hero-field';

// Project a turned glass vessel, machined rims and two orbiting markers onto
// one transparent canvas. All distances are in the 560 × 500 design space.
const { PI, sin, cos, sqrt, abs } = Math;
const tau = 2 * PI;

function randomSequence() {
  let seed = 1703;
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

const brass = [
  '#633e23',
  '#dfa964',
  '#fff3c7',
  '#b07938',
  '#f1cd89',
  '#926239',
  '#684828',
  '#e2b679',
  '#fff4cf',
  '#975e28',
];
const enamel = [
  '#102824',
  '#538079',
  '#254b43',
  '#1c3934',
  '#42665e',
  '#102420',
  '#0b1d18',
  '#395f56',
  '#16302c',
];

export function createInstrument(c: CanvasRenderingContext2D) {
  const random = randomSequence();
  const field = createField(c);
  const vignette = c.createRadialGradient(0, 0, 172, 0, 0, 248);
  vignette.addColorStop(0, '#000');
  vignette.addColorStop(1, '#0000');
  const sand = createSand();
  // Reconstruct the visible surface from the density of the whole bed.
  // The solver's collision radii are much larger than a visible grain of sand.
  const bed = document.createElement('canvas');
  bed.width = 400;
  bed.height = 640;
  const layer = bed.getContext('2d')!;
  const image = layer.createImageData(bed.width, bed.height);
  const noise = new Float32Array(bed.width * bed.height);
  for (let i = 0; i < noise.length; i++) noise[i] = (random() + random() - 1) * 28;
  const row = 101;
  const density = new Float32Array(row * 161);
  const pigment = new Float32Array(density.length);
  const flecks = new Float32Array(16 * sand.x.length);
  for (let i = 0; i < flecks.length; i++) flecks[i] = random() * 8 - 4;
  const glass = new Path2D(
    'M-85 -144 C-114 -39 -6 -45 -6 0 S-114 39 -85 144 Q0 170 85 144 C114 39 6 45 6 0 S114 -39 85 -144 Q0 -170 -85 -144Z',
  );
  function metal(x: number, r: number, colors: string[]) {
    const g = c.createLinearGradient(x - r, 0, x + r, 0);
    colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
    return g;
  }
  type Paint = string | CanvasGradient | CanvasPattern;
  function oval(x: number, y: number, rx: number, ry: number, color: Paint, line = 0) {
    c.beginPath();
    c.ellipse(x, y, rx, ry, 0, 0, tau);
    if (line) {
      c.strokeStyle = color;
      c.lineWidth = line;
      c.stroke();
    } else {
      c.fillStyle = color;
      c.fill();
    }
  }
  function bead(x: number, y: number, r: number, golden: boolean) {
    const g = c.createRadialGradient(x - r * 0.4, y - r * 0.46, 0, x, y, r);
    g.addColorStop(0, '#fffbe0');
    g.addColorStop(0.38, golden ? '#f7ca7d' : '#9ddacc');
    g.addColorStop(0.88, golden ? '#a46726' : '#316159');
    g.addColorStop(1, golden ? '#d49e5b' : '#74aca1');
    oval(x, y, r, r, g);
  }

  // Orthographic projection: depth moves the front lip down and the back lip up.
  function rim(y: number, radius: number, height: number, pitch: number, colors: string[]) {
    const depth = radius * pitch;
    const paint = metal(0, radius, colors);
    const base = y + height;
    c.beginPath();
    c.ellipse(0, base, radius, depth, 0, 0, PI);
    c.ellipse(0, y, radius, depth, 0, PI, 0, true);
    c.closePath();
    c.fillStyle = paint;
    c.fill();
    c.strokeStyle = '#132922aa';
    c.lineWidth = 0.6;
    c.stroke();
    oval(0, y, radius, depth, paint);
    oval(0, y, radius, depth, '#fffadc9c', 0.8);
  }

  function cap(y: number, pitch: number, turn: number) {
    rim(y + 6, 116, 3, pitch, brass);
    rim(y - 5, 119, 11, pitch, enamel);
    c.beginPath();
    for (let i = 0; i < 144; i++) {
      const a = turn + (i * tau) / 144;
      if (sin(a) < 0) continue;
      const h = y + 119 * pitch * sin(a);
      c.moveTo(119 * cos(a), h - 3);
      c.lineTo(119 * cos(a), h + 4);
    }
    c.strokeStyle = '#f9e1ad80';
    c.lineWidth = 1;
    c.stroke();
    rim(y - 8, 119, 3, pitch, brass);
    oval(0, y - 8, 113, 113 * pitch, metal(0, 113, enamel));
    oval(0, y - 8, 105, 105 * pitch, '#f6cf86', 1);
    oval(0, y - 8, 100, 100 * pitch, '#111f1c', 1);
    oval(0, y - 8, 91, 91 * pitch, metal(0, 91, brass), 2);
    for (let i = 0; i < 4; i++) {
      const a = turn + (i * PI) / 2;
      bead(108 * cos(a), y - 8 + 108 * pitch * sin(a), 2.1, true);
    }
  }

  function column(a: number, pitch: number) {
    const x = 106 * cos(a);
    const y = 106 * sin(a) * pitch;
    c.fillStyle = metal(x, 2.5, brass);
    c.fillRect(x - 2.5, y - 139, 5, 278);
    for (const side of [-1, 1]) {
      const end = y + side * 125;
      c.fillStyle = metal(x, 5, brass);
      c.fillRect(x - 5, end - 10, 10, 20);
      c.fillStyle = metal(x, 7, enamel);
      c.fillRect(x - 7, end + side * 10 - 3.5, 14, 7);
      bead(x, end - side * 9, 4.8, true);
    }
  }

  function paintBed(lag: number, angle: number) {
    const { x, y, oldX, oldY, flying, r, shade } = sand;
    density.fill(0);
    pigment.fill(0);
    // Compact cubic kernels merge neighbours into a single sand surface.
    for (let i = 0; i < x.length; i++) {
      if (flying[i]) continue;
      const a = 50 + 0.5 * (x[i]! + (oldX[i]! - x[i]!) * lag);
      const b = 80 + 0.5 * (y[i]! + (oldY[i]! - y[i]!) * lag);
      const mass = r[i]! * r[i]! * 0.31;
      const tone = (shade[i]! - 0.5) * 37;
      for (let v = Math.floor(b) - 4; v <= Math.floor(b) + 4; v++) {
        const q = 1 - ((v - b) * (v - b)) / 20.25;
        if (q <= 0 || v < 0 || v > 160) continue;
        for (let u = Math.floor(a) - 4; u <= Math.floor(a) + 4; u++) {
          const k = q - ((u - a) * (u - a)) / 20.25;
          if (k > 0) {
            const weight = mass * k * k * k;
            density[v * row + u]! += weight;
            pigment[v * row + u]! += weight * tone;
          }
        }
      }
    }

    // Shade the exposed surface and the deeper, packed sand separately.
    // The fixed fine noise avoids a sparkling/flickering texture at rest.
    const pixels = image.data;
    pixels.fill(0);
    const lx = cos(angle),
      ly = sin(angle);
    for (let j = 1; j < 159; j++) {
      for (let i = 1; i < 99; i++) {
        const index = j * row + i;
        const a = density[index]!,
          b = density[index + 1]!,
          d = density[index + row]!,
          e = density[index + row + 1]!;
        if (Math.max(a, b, d, e) < 1.3) continue;
        const gx = (b + e - a - d) * 0.5,
          gy = (d + e - a - b) * 0.5;
        const rim = Math.max(
          -0.8,
          Math.min(0.95, (gx * (0.34 * lx + ly) + gy * (lx - 0.34 * ly)) * 0.74),
        );
        const xPos = ((i - 50) * lx - (j - 80) * ly) / 47;
        const light = 9 - 46 * xPos * xPos - 25 * xPos;
        const p00 = pigment[index]!,
          p10 = pigment[index + 1]!,
          p01 = pigment[index + row]!,
          p11 = pigment[index + row + 1]!;
        for (let v = 0; v < 4; v++) {
          const leftTone = p00 + (p01 - p00) * (v + 0.5) * 0.25;
          const rightTone = p10 + (p11 - p10) * (v + 0.5) * 0.25;
          const left = a + (d - a) * (v + 0.5) * 0.25;
          const right = b + (e - b) * (v + 0.5) * 0.25;
          for (let u = 0; u < 4; u++) {
            const depth = left + (right - left) * (u + 0.5) * 0.25;
            if (depth < 1.32) continue;
            const pos = (j * 4 + v) * 400 + i * 4 + u;
            const tone = (leftTone + (rightTone - leftTone) * (u + 0.5) * 0.25) / depth;
            const grain = noise[pos]!;
            const edge = Math.max(0, Math.min(1, (3.65 - depth) * 0.49));
            const tint = light + grain + tone + edge * (10 + rim * 39);
            const p = pos * 4;
            pixels[p] = 222 + tint;
            pixels[p + 1] = 164 + tint;
            pixels[p + 2] = 84 + tint * 0.89;
            pixels[p + 3] = (depth - 1.51 + grain * 0.006) * 650;
          }
        }
      }
    }
    // Subpixel flecks move with the bed, including the thin layer sliding
    // down the mound. Tint only opaque sand so single parcels never show.
    for (let i = 0; i < x.length; i++) {
      if (flying[i]) continue;
      const a = 200 + 2 * (x[i]! + (oldX[i]! - x[i]!) * lag);
      const b = 320 + 2 * (y[i]! + (oldY[i]! - y[i]!) * lag);
      for (let j = 0; j < 8; j++) {
        const u = Math.round(a + flecks[i * 16 + j * 2]!);
        const v = Math.round(b + flecks[i * 16 + j * 2 + 1]!);
        const p = (400 * v + u) * 4;
        if (pixels[p + 3]! < 250) continue;
        const detail = j % 2 === 0 ? -26 : 31;
        pixels[p]! += detail;
        pixels[p + 1]! += detail;
        pixels[p + 2]! += detail;
      }
    }
    layer.putImageData(image, 0, 0);
    c.drawImage(bed, -100, -160, 200, 320);
  }

  function paintStream(lag: number, angle: number) {
    const { flightX, flightY, fallSpeed, driftX, flying, shade, tails, sparks } = sand;
    // The clip follows the tilted glass. Draw the falling column in the
    // gravity frame so even the streaks remain vertical during the flip.
    c.save();
    c.rotate(-angle);
    let start = Infinity,
      end = 0;
    function deposit(h: number, speed: number) {
      start = Math.min(start, Math.max(0, h - 2 - speed * 1.7));
      end = Math.max(end, h + speed * 0.6);
    }
    for (let i = 0; i < flying.length; i++) {
      if (flying[i]) deposit(flightY[i]! - fallSpeed[i]! * lag, fallSpeed[i]!);
    }
    for (const tail of tails) {
      if (tail.age <= 2) deposit(tail.height, tail.speed * 0.5);
    }
    if (end > start) {
      c.beginPath();
      c.moveTo(0, start);
      c.lineTo(0, end);
      const colour = c.createLinearGradient(0, start, 0, end);
      colour.addColorStop(0, '#d4963dad');
      colour.addColorStop(0.67, '#cb8e3a78');
      colour.addColorStop(1, '#dda74940');
      c.strokeStyle = colour;
      c.lineWidth = 1.95;
      c.stroke();
      c.strokeStyle = '#f7cb7c8c';
      c.lineWidth = 0.65;
      c.stroke();
    }
    // Short subpixel streaks soften with speed. The fine spray follows
    // the deflections and rebounds produced at contact with the mound.
    c.fillStyle = '#ffdf9bc4';
    for (let i = 0; i < flying.length; i++) {
      if (!flying[i]) continue;
      const dy = fallSpeed[i]!;
      const seed = shade[i]!;
      for (let j = 0; j < 14; j++) {
        const back = lag + j * 0.13;
        const h = flightY[i]! - back * dy;
        if (h < 0) continue;
        const a =
          flightX[i]! -
          back * driftX[i]! +
          sin(seed * 29 + j * 4.6 + j * j * 0.23) * (0.54 + dy * 0.105);
        c.fillRect(a - 0.2, h, 0.32 + seed * 0.19, 0.62 + dy * 0.18);
      }
    }
    c.restore();
    for (const grain of sparks) {
      if (!grain.life) continue;
      c.fillStyle = grain.vx < 0 ? '#ffdb86cc' : '#d8a058bf';
      c.fillRect(grain.x - 0.25, grain.y - 0.23, 0.5, 0.46);
    }
  }
  function crystal(time: number, turn: number, dark: boolean) {
    const edge = dark ? '#92d8cc' : '#336d64';
    const specular = metal(
      0,
      91,
      dark
        ? [
            '#d2fff896',
            '#93d8ce30',
            '#3a706412',
            '#ffffff02',
            '#9adde333',
            '#1e403a30',
            '#b8e4dd91',
          ]
        : [
            '#34685e94',
            '#c5e0d977',
            '#ffffff12',
            '#fcffff19',
            '#96b7b050',
            '#43847936',
            '#487b72ad',
          ],
    );
    c.fillStyle = specular;
    c.fill(glass);
    c.lineWidth = 1.65;
    c.strokeStyle = edge;
    c.stroke(glass);
    // Window reflections run along meridians of the curved glass.
    for (const [a, b, alpha] of [
      [-0.89, -0.82, 0.36],
      [-0.79, -0.63, 0.63],
      [-0.59, -0.56, 0.7],
      [0.46, 0.51, 0.23],
      [0.72, 0.87, 0.46],
    ] as const) {
      const u = a + 0.067 * sin(time * 0.53 + turn * 2);
      const v = b + 0.067 * sin(time * 0.53 + turn * 2);
      c.beginPath();
      c.moveTo(85 * u, -143);
      c.bezierCurveTo(114 * u, -39, 6 * u, -45, 6 * u, 0);
      c.bezierCurveTo(6 * u, 45, 114 * u, 39, 85 * u, 143);
      c.lineTo(85 * v, 143);
      c.bezierCurveTo(114 * v, 39, 6 * v, 45, 6 * v, 0);
      c.bezierCurveTo(6 * v, -45, 114 * v, -39, 85 * v, -143);
      const light = c.createLinearGradient(0, -140, 0, 140);
      light.addColorStop(0, '#fff0');
      light.addColorStop(0.21, '#fff');
      light.addColorStop(0.39, '#defbf322');
      light.addColorStop(0.56, '#defbf322');
      light.addColorStop(0.74, '#fff');
      light.addColorStop(1, '#fff0');
      c.fillStyle = light;
      c.globalAlpha = alpha;
      c.fill();
    }
    c.globalAlpha = 1;
  }

  function orbit(
    front: boolean,
    angle: number,
    phase: number,
    eccentricity: number,
    dark: boolean,
  ) {
    c.save();
    c.rotate(angle);
    const depth = sin(phase);
    c.beginPath();
    c.ellipse(0, 0, 260, eccentricity, 0, front ? 0 : PI, front ? PI : tau);
    c.strokeStyle = dark ? (front ? '#b9e6d982' : '#9cd9c745') : front ? '#315d5394' : '#597c6f69';
    c.lineWidth = front ? 1.05 : 0.85;
    c.stroke();
    if (depth > 0 === front) {
      const x = 260 * cos(phase);
      const y = eccentricity * depth;
      bead(x, y, 5.6 + 1.6 * depth, true);
      oval(x, y, 10.8 + 1.6 * depth, 10.8 + 1.6 * depth, dark ? '#f3c78666' : '#b9864699', 0.75);
    }
    c.restore();
  }

  return function draw(time: number, mx: number, my: number, dark: boolean) {
    c.clearRect(-280, -250, 560, 500);
    field(time, mx, my, dark);
    c.globalCompositeOperation = 'destination-in';
    c.fillStyle = vignette;
    c.fillRect(-280, -250, 560, 500);
    c.globalCompositeOperation = 'source-over';
    const sage = dark ? '#80bdb0' : '#3c6b60';
    const halo = c.createRadialGradient(0, 0, 45, 0, 0, 245);
    halo.addColorStop(0, dark ? '#66b4a442' : '#7cb8a644');
    halo.addColorStop(1, '#629a8b00');
    oval(0, 0, 245, 245, halo);
    c.save();
    c.translate(mx * 6, my * 6);
    oval(0, 0, 218, 218, sage + '66', 0.8);
    c.setLineDash([1.4, 5.6]);
    oval(0, 0, 194, 194, sage + '76', 1);
    c.setLineDash([]);
    c.rotate(time * 0.059);
    for (let i = 0; i < 120; i++) {
      c.rotate(tau / 120);
      c.fillStyle = i % 5 === 0 ? sage + 'd8' : sage + '7a';
      c.fillRect(-0.7, -211, 1.4, i % 5 === 0 ? 11 : 4);
      if (i % 30 === 0) bead(0, -218, 4.7, false);
    }
    c.restore();

    const plane = -0.42 + 0.08 * sin(time * 0.36) + my * 0.13;
    const phase = time * 0.52 - 0.56 + mx * 0.21;
    const height = 107 + 12 * sin(time * 0.42) + my * 18;
    orbit(false, plane, phase, height, dark);

    const { angle, tilt: motion, flip } = glassPose(time, mx);
    const pitch = (0.207 + 0.041 * sin(time * 0.49) + my * 0.057) * cos(flip);
    const turn = (0.32 * sin(time * 0.42) + mx * 0.28 + 0.08) * motion;
    const lag = sand.advance(time, mx);
    c.save();
    c.translate(mx * 13, -5 * cos(time * 0.85) + my * 10);
    // Keep the trim lit from above while particles track the full turn.
    const turns = Math.round(angle / PI);
    c.rotate(angle - turns * PI);
    const tilt = abs(pitch);
    const yaw = pitch < 0 ? -turn : turn;
    cap(144, tilt, yaw);
    column(yaw + (sin(yaw) > 0 ? PI : 0), tilt);
    c.save();
    c.clip(glass);
    c.fillStyle = dark ? '#19363070' : '#cdede46e';
    c.fillRect(-100, -160, 200, 320);
    if (turns % 2) c.rotate(PI);
    paintStream(lag, angle);
    paintBed(lag, angle);
    c.restore();
    crystal(time, turn, dark);
    column(yaw + (sin(yaw) > 0 ? 0 : PI), tilt);
    cap(-144, tilt, yaw);
    c.restore();
    orbit(true, plane, phase, height, dark);
  };
}
