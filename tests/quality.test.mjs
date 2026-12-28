// Auto quality's ladder (D-009, plan Task 13): pure logic, no DOM.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AutoQuality, stepSettings, LADDER } from '../src/render/autoQuality.js';

// otherMs: time in each frame spent on work Auto can't change (hand tracking)
const run = (aq, ms, seconds, racing = true, otherMs = 0) => {
  const out = [];
  for (let t = 0; t < seconds * 1000; t += ms) {
    const n = aq.sample(ms, racing, otherMs);
    if (n !== null) out.push(n);
  }
  return out;
};

test('steady 60 fps never steps down', () => assert.deepEqual(run(new AutoQuality(), 16.7, 30), []));

test('slow frames step down once per 3-second window, in ladder order, never past Low', () => {
  const aq = new AutoQuality();
  assert.deepEqual(run(aq, 30, 3.01), [1]);
  assert.deepEqual(run(aq, 30, 3.01), [2]);
  assert.deepEqual(run(aq, 30, 30), [3, 4, 5]);
  assert.equal(aq.step, 5);
});

test('frames outside racing, and hitches over 250 ms, are ignored', () => {
  const aq = new AutoQuality();
  assert.deepEqual(run(aq, 40, 10, false), []);
  assert.deepEqual(run(aq, 300, 10), []);
});

test('a saved step is the starting point and quality never steps back up', () => {
  const aq = new AutoQuality({ step: 3 });
  assert.deepEqual(run(aq, 10, 30), []);
  assert.equal(aq.step, 3);
});

test('ladder settings drop effects before realism', () => {
  assert.equal(LADDER.length, 6);
  assert.deepEqual(stepSettings(0), { pixelScale: 1, speedFx: true, bloom: true, shadows: true, low: false });
  assert.deepEqual(stepSettings(4), { pixelScale: 0.75, speedFx: false, bloom: false, shadows: false, low: false });
  assert.equal(stepSettings(5).low, true);
});

// owner decision 2026-12-28 (D-010, Q-20): with hand tracking on, the tracker sets the frame rate;
// Auto leaves its time out and lowers the graphics only when the graphics are what's slow
test('time spent on hand tracking does not count: 45 ms frames with 35 ms of tracking never step', () => {
  assert.deepEqual(run(new AutoQuality(), 45, 30, true, 35), []);
});

test('slow graphics on top of hand tracking still step: 70 ms frames with 35 ms of tracking', () => {
  const aq = new AutoQuality();
  assert.deepEqual(run(aq, 70, 3.01, true, 35), [1]);
  assert.equal(aq.step, 1);
});
