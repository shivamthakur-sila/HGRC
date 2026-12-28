// Pure scenery geometry for the 3D view (D-009 visual overhaul, plan Task 11): no three.js needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadMap } from '../src/maps/format.js';
import { Track } from '../src/maps/track.js';
import { kerbSpans, windowGrid, rayClearance } from '../src/render/sceneryGeometry.js';

const trackOf = (f) => {
  const l = loadMap(JSON.parse(readFileSync(new URL('../maps/' + f, import.meta.url), 'utf8')), { generateDecor: false });
  return new Track(l.graph, l.trackSpec, l.params);
};

// The track's curv is unsigned (track.js), so 'inside' is checked geometrically: the road further
// along the corner lies on the kerb's side of the road. side +1 = along (-ty, tx), -1 = the other way.
// A span that runs past the last sample of a circuit has to > samples.length (indices wrap).
const insideOk = (t, s) => {
  const n = t.samples.length;
  const mid = t.samples[Math.floor((s.from + s.to) / 2) % n];
  const ahead = t.samples[(Math.floor((s.from + s.to) / 2) + 15) % n];
  const r = t.width / 2;
  const kx = mid.x - mid.ty * r * s.side;
  const ky = mid.y + mid.tx * r * s.side;
  const ox = mid.x + mid.ty * r * s.side;
  const oy = mid.y - mid.tx * r * s.side;
  return Math.hypot(ahead.x - kx, ahead.y - ky) < Math.hypot(ahead.x - ox, ahead.y - oy) && Math.abs(mid.curv) >= 1 / 900;
};

test('kerbs: the oval gets kerbs on its two bends only, on the inside', () => {
  const t = trackOf('oval-raceway.json');
  const spans = kerbSpans(t.samples, t.closed);
  assert.equal(spans.length, 2);
  for (const s of spans) assert.ok(insideOk(t, s), JSON.stringify(s));
});

test('kerbs: figure eight turns both ways, and its corner across the start is one span', () => {
  const t = trackOf('figure-eight.json');
  const spans = kerbSpans(t.samples, t.closed);
  assert.equal(spans.length, 4);
  assert.deepEqual(new Set(spans.map((s) => s.side)), new Set([-1, 1]));
  assert.ok(spans.some((s) => s.to >= t.samples.length), 'the corner across sample 0 wraps');
  for (const s of spans) assert.ok(insideOk(t, s), JSON.stringify(s));
});

test('kerbs: none on a sprint, none on short wiggles', () => {
  const t = trackOf('hilltop-sprint.json');
  assert.deepEqual(kerbSpans(t.samples, false).filter((s) => s.to >= t.samples.length), []);
  // a straight along +x with `count` samples of a 300-unit-radius left bend (towards +y) from sample 20
  const bend = (count) => {
    let x = 0, y = 0, h = 0;
    return Array.from({ length: 60 }, (_, i) => {
      const on = i >= 20 && i < 20 + count;
      if (on) h += 10 / 300;
      x += 10 * Math.cos(h);
      y += 10 * Math.sin(h);
      return { x, y, tx: Math.cos(h), ty: Math.sin(h), curv: on ? 1 / 300 : 0, s: i * 10 };
    });
  };
  assert.deepEqual(kerbSpans(bend(2), false), [], '20 units of corner is too short');
  const long = kerbSpans(bend(10), false);
  assert.equal(long.length, 1, '90 units of corner gets a kerb');
  assert.equal(long[0].side, 1, 'a bend towards +y has its inside along (-ty, tx)');
});

test('windows: one per bay per floor, inside the wall, none in the ground-floor margin', () => {
  const w = windowGrid(200, 90);
  assert.equal(w.length, 4 * 3); // 4 bays in (200 - 16) / 40, 3 floors in 90 / 30
  for (const r of w) assert.ok(r.u0 >= 8 && r.u1 <= 192 && r.v0 >= 12 && r.v1 <= 90 && r.u1 > r.u0 && r.v1 > r.v0);
  assert.deepEqual(windowGrid(10, 90), []);
});

// The menu scene's orbit camera stays in front of buildings (plan Task 14): distance along a ray to
// the first building wall, or the full length when nothing is in the way.
test('rayClearance: the first wall along the ray, or the full length', () => {
  const square = (x0, y0, x1, y1) => ({ points: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }] });
  assert.equal(rayClearance(0, 0, 1, 0, 260, []), 260);
  assert.equal(rayClearance(0, 0, 1, 0, 260, [square(100, -50, 150, 50)]), 100); // straight ahead
  assert.equal(rayClearance(0, 0, -1, 0, 260, [square(100, -50, 150, 50)]), 260); // behind the start
  assert.equal(rayClearance(0, 0, 1, 0, 260, [square(100, 20, 150, 80)]), 260); // beside the ray
  assert.equal(rayClearance(0, 0, 1, 0, 260, [square(300, -50, 350, 50)]), 260); // beyond the end
  assert.equal(rayClearance(0, 0, 1, 0, 260, [square(200, -50, 250, 50), square(120, -10, 140, 10)]), 120); // the nearer of two
  const d = rayClearance(0, 0, Math.SQRT1_2, Math.SQRT1_2, 260, [square(100, 100, 200, 200)]);
  assert.ok(Math.abs(d - 100 * Math.SQRT2) < 1e-9, String(d)); // a corner hit on the diagonal
});
