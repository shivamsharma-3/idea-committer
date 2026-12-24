// Run locally with Node 24. No browser, accounts or external services needed.
import assert from 'node:assert/strict';
import { createSand, glassPose } from '../src/components/marketing/sand.ts';

const sand = createSand();
const count = sand.x.length;
const dt = 1 / 30;
let previous = 0;
let landings = 0;
let impacts = 0;
let turnsWithFlow = 0;
let settlingChecks = 0;
let lastImpact = 0;
for (let frame = 0; frame <= 52 * 30; frame++) {
  const time = frame * dt;
  const pointer = Math.sin(time * 1.1);
  sand.advance(time, pointer);
  const { angle, phase, cycle } = glassPose(time, pointer);
  let below = 0;
  let moving = 0;
  let centre = 0;
  let spread = 0;
  let upperSpeed = 0;
  let peak = 155;
  for (let i = 0; i < count; i++) {
    const x = sand.x[i],
      y = sand.y[i];
    assert.ok(Math.abs(x) < 96 && Math.abs(y) < 158, 'Sand escaped the glass');
    if (y > 0) below++;
    if (sand.flying[i]) {
      moving++;
      const offset = x * Math.cos(angle) - y * Math.sin(angle);
      assert.ok(Math.abs(offset) < 3, 'Falling sand rotated with the vessel');
    } else if (y * Math.cos(angle) < 0) {
      upperSpeed += Math.hypot(x - sand.oldX[i], y - sand.oldY[i]) / count;
    } else {
      spread = Math.max(spread, Math.abs(x));
      peak = Math.min(peak, Math.abs(y));
    }
    centre += (x * Math.sin(angle) + y * Math.cos(angle)) / count;
  }
  if (frame) assert.ok(Math.abs(below - previous) <= 4, 'Unmetered transfer through the neck');
  previous = below;
  if (phase > 27.2 && phase < 27.5 && moving > 2) turnsWithFlow++;
  if (phase > 0.8 && phase < 1) {
    assert.ok(upperSpeed < 0.2, 'Upper bank did not settle after inversion');
    assert.ok(spread > 20 && peak > 110 && peak < 149, 'Sand did not spread along the base');
    settlingChecks++;
  }
  if (phase > 1 && phase < 23) {
    assert.ok(moving > 1 && moving < 28, 'Stream stopped or backed up');
    if (sand.sparks.some((s) => s.life >= 15)) {
      impacts++;
      if (sand.sparks.some((s) => s.life === 18)) {
        assert.ok(sand.sparks.some((s) => s.life === 18 && s.vy * Math.cos(angle) < 0));
        landings++;
      }
      lastImpact = time;
    }
    assert.ok(time - lastImpact < 0.5, 'No impacts on the pile');
  } else if (phase >= 25.1 && phase < 26.35) {
    assert.equal(moving, 0);
    assert.equal(below, cycle % 2 === 0 ? count : 0, 'Upper bulb did not drain');
  }
  if (Math.abs(Math.cos(angle)) < 0.08)
    assert.ok(centre > 15, 'Bank failed to slide when horizontal');
}
assert.ok(impacts > 500 && landings > 250, 'Missing rebound at the surface');
assert.ok(turnsWithFlow >= 12 && settlingChecks >= 8, 'Missing post-flip observations');
console.log('PASS two turns, vertical flow, metered transfer, contact, rebound and settling');
