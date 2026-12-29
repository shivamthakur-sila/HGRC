import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HandSteering, lockToSensitivity, sensitivityToLock } from '../src/input/hands/handSteering.js';
import { OneEuroFilter } from '../src/input/hands/oneEuro.js';
import { curl, closure, pinchRatio, palmCenter } from '../src/input/hands/handGeometry.js';
import { AUTO_START_MS, autoStart, handChecklist, heldStill } from '../src/input/hands/checklist.js';
import { cornerLift } from '../src/input/cornerLift.js';
import { HandTracker } from '../src/input/hands/handTracker.js';

// Synthetic hand: 21 landmarks in normalised image coordinates. `pose` = 'open' | 'fist' | 'half' | 'pinch'.
function hand(cx, cy, { size = 0.12, roll = 0, pose = 'open', flip = false, tip = 0.08 } = {}) {
  const pts = [];
  const local = [
    [0, 0.5], // 0 wrist
    [-0.25, 0.35], [-0.38, 0.2], [-0.45, 0.05], [-0.5, -0.08], // thumb 1-4
    [-0.18, -0.05], [-0.2, -0.35], [-0.21, -0.55], [-0.22, -0.72], // index 5-8
    [0, -0.08], [0, -0.4], [0, -0.62], [0, -0.8], // middle 9-12
    [0.16, -0.05], [0.18, -0.35], [0.19, -0.55], [0.2, -0.7], // ring 13-16
    [0.3, 0.02], [0.33, -0.22], [0.35, -0.36], [0.36, -0.5], // little 17-20
  ];
  if (pose === 'fist') {
    // tips folded back towards the palm
    for (const [pip, tip] of [[6, 8], [10, 12], [14, 16], [18, 20]]) {
      local[tip] = [local[pip][0], local[pip][1] + 0.45];
      local[tip - 1] = [local[pip][0], local[pip][1] + 0.2];
    }
  }
  if (pose === 'half') {
    // half-closed: each tip just past its middle joint (by `tip`), so the fingers are bent but not a fist
    for (const [pip, end] of [[6, 8], [10, 12], [14, 16], [18, 20]]) {
      local[end] = [local[pip][0], local[pip][1] - tip];
      local[end - 1] = [local[pip][0], local[pip][1] - tip / 2];
    }
  }
  if (pose === 'pinch') local[4] = [...local[8]];
  const c = Math.cos(roll);
  const s = Math.sin(roll);
  for (const [x0, y] of local) {
    const x = flip ? -x0 : x0; // flip: the other hand, or the back of the hand towards the camera
    const rx = x * c - y * s;
    const ry = x * s + y * c;
    // image x is mirrored for the player (selfie view), so flip x here to keep screen = world
    pts.push({ x: 1 - (cx + (rx * size) / (16 / 9)), y: cy + ry * size, z: 0 });
  }
  return { landmarks: pts, score: 0.95 };
}

/** Two palms at screen positions rotated about their midpoint by `deg` (clockwise = right). */
function wheel(deg, opts = {}) {
  const a = (deg * Math.PI) / 180;
  const r = 0.22;
  const mx = 0.5;
  const my = 0.5;
  const dx = Math.cos(a) * r;
  const dy = Math.sin(a) * r * (16 / 9);
  return [hand(mx - dx, my - dy, opts), hand(mx + dx, my + dy, opts)];
}

const ASPECT = 16 / 9;

test('synthetic hands: geometry helpers', () => {
  assert.equal(curl(hand(0.5, 0.5).landmarks, ASPECT), 0);
  assert.equal(curl(hand(0.5, 0.5, { pose: 'fist' }).landmarks, ASPECT), 1);
  assert.ok(pinchRatio(hand(0.5, 0.5, { pose: 'pinch' }).landmarks, ASPECT) < 0.05);
  assert.ok(pinchRatio(hand(0.5, 0.5).landmarks, ASPECT) > 0.6);
  const pc = palmCenter(hand(0.3, 0.5).landmarks, ASPECT);
  assert.ok(Math.abs(pc.x / ASPECT - 0.3) < 0.05, 'mirroring puts the palm back where it was drawn');
});

function feed(st, frames, t0 = 0, dtMs = 33) {
  let t = t0;
  for (const f of frames) {
    st.update(f, t, ASPECT);
    t += dtMs;
  }
  return t;
}

test('two-hand wheel: level = straight, turning clockwise steers right, full lock at 45 degrees', () => {
  const st = new HandSteering();
  let t = feed(st, Array(10).fill(wheel(0)));
  assert.equal(st.output(t).steer, 0);
  assert.equal(st.output(t).throttle, 1, 'auto throttle');
  t = feed(st, Array(30).fill(wheel(20)), t);
  const right = st.output(t).steer;
  const expected = ((20 - 3) / 42) ** 1.2;
  assert.ok(right > 0 && Math.abs(right - expected) < 0.05, `steer ${right} ≈ ${expected}`);
  t = feed(st, Array(30).fill(wheel(-60)), t);
  assert.equal(st.output(t).steer, -1);
  t = feed(st, Array(30).fill(wheel(2)), t);
  assert.equal(st.output(t).steer, 0, 'dead zone');
});

test('calibration takes the median neutral angle over about one second', () => {
  const st = new HandSteering();
  st.startCalibration(0);
  const frames = [];
  for (let i = 0; i < 40; i++) frames.push(wheel(10 + (i === 5 ? 40 : 0))); // one outlier
  const t = feed(st, frames);
  assert.ok(st.calibrated);
  assert.equal(st.output(t).steer, 0, 'held 10 degrees is the new straight ahead');
  const t2 = feed(st, Array(30).fill(wheel(30)), t);
  assert.ok(st.output(t2).steer > 0.3);
});

test('both fists brake (and allow reverse); a pinch uses the item', () => {
  const st = new HandSteering();
  let t = feed(st, Array(5).fill(wheel(0, { pose: 'fist' })));
  let o = st.output(t);
  assert.equal(o.brake, 1);
  assert.equal(o.throttle, 0);
  assert.equal(o.allowReverse, true);
  t = feed(st, Array(5).fill(wheel(0, { pose: 'pinch' })), t);
  o = st.output(t);
  assert.equal(o.action, true);
  assert.equal(o.brake, 0);
});

test('lost hands: hold 150 ms, then ease to centre and coast, auto-brake after 2 s', () => {
  const st = new HandSteering();
  const t = feed(st, Array(30).fill(wheel(40)));
  const last = t - 33;
  assert.ok(st.output(last + 100).tracked);
  assert.ok(st.output(last + 100).steer > 0.5);
  const mid = st.output(last + 700);
  assert.equal(mid.tracked, false);
  assert.ok(mid.steer < 0.2 && mid.throttle === 0 && mid.brake === 0);
  const long = st.output(last + 2500);
  assert.equal(long.lostLong, true);
  assert.equal(long.brake, 1);
  assert.equal(long.allowReverse, false);
  // never tracked at all: safe neutral output
  const fresh = new HandSteering().output(1000);
  assert.equal(fresh.tracked, false);
  assert.equal(fresh.steer, 0);
});

test('one hand missing in two-hand mode is treated as lost; garbage landmarks never produce NaN', () => {
  const st = new HandSteering();
  let t = feed(st, Array(10).fill(wheel(0)));
  t = feed(st, Array(30).fill([wheel(30)[0]]), t);
  assert.equal(st.output(t).tracked, false);
  const bad = [{ landmarks: Array(21).fill({ x: NaN, y: 0.5 }), score: 1 }, { landmarks: [], score: 1 }];
  t = feed(st, Array(10).fill(bad), t);
  const o = st.output(t);
  for (const v of [o.steer, o.throttle, o.brake]) assert.ok(Number.isFinite(v));
});

test('every hand scheme steers left and right by the same amount (wheel; one hand on either side, palm or back)', () => {
  // turn clockwise (right) and anticlockwise (left) by 20 degrees after calibrating level
  const both = (st, level, turned) => {
    st.startCalibration(0);
    let t = feed(st, Array(40).fill(level));
    const r = st.output((t = feed(st, Array(30).fill(turned(20)), t)));
    t = feed(st, Array(30).fill(level), t);
    const l = st.output((t = feed(st, Array(30).fill(turned(-20)), t)));
    return { right: r.steer, left: l.steer };
  };
  const rad = (deg) => (deg * Math.PI) / 180;
  const cases = {
    wheel: both(new HandSteering(), wheel(0), (d) => wheel(d)),
    wheelFists: both(new HandSteering(), wheel(0, { pose: 'fist' }), (d) => wheel(d, { pose: 'fist' })),
  };
  for (const [side, x] of [['left', 0.25], ['right', 0.75], ['any', 0.5]]) {
    for (const flip of [false, true]) {
      cases[`one-${side}${flip ? '-flipped' : ''}`] = both(new HandSteering({ scheme: 'one', side }), [hand(x, 0.5, { flip })], (d) => [hand(x, 0.5, { flip, roll: rad(d) })]);
    }
  }
  for (const [name, { right, left }] of Object.entries(cases)) {
    assert.ok(right > 0.2, `${name}: right turn gave ${right}`);
    assert.ok(left < -0.2, `${name}: left turn gave ${left}`);
    assert.ok(Math.abs(right + left) < 0.05, `${name}: not symmetric (${right} / ${left})`);
  }
});

test('one-hand mode: knuckle tilt steers; side filter picks the right half of the image', () => {
  const st = new HandSteering({ scheme: 'one', side: 'right' });
  st.startCalibration(0);
  let t = feed(st, Array(40).fill([hand(0.25, 0.5), hand(0.75, 0.5)]));
  t = feed(st, Array(30).fill([hand(0.25, 0.5, { roll: -0.6 }), hand(0.75, 0.5, { roll: 0.4 })]), t);
  const o = st.output(t);
  assert.ok(o.steer > 0.4, `steer ${o.steer}`);
  // same gestures as the wheel: pinch = item, fist = brake (and reverse when held)
  const pinch = feed(st, Array(5).fill([hand(0.75, 0.5, { pose: 'pinch' })]), t);
  const p = st.output(pinch);
  assert.equal(p.action, true);
  assert.equal(p.brake, 0);
  const fist = feed(st, Array(5).fill([hand(0.75, 0.5, { pose: 'fist' })]), pinch);
  const f = st.output(fist);
  assert.equal(f.brake, 1);
  assert.equal(f.allowReverse, true);
});

test('calibration ends on a slow tracker (few frames) and is cancelled when no hands come', () => {
  const slow = new HandSteering();
  slow.startCalibration(0);
  slow.update(wheel(12), 400, ASPECT); // about 2 frames a second, as seen in headless Chrome
  slow.update(wheel(12), 900, ASPECT);
  assert.ok(slow.calibrating, 'two samples are not enough after 1 s');
  slow.output(3100);
  assert.ok(!slow.calibrating && slow.calibrated, 'after 3 s any samples are used');
  const none = new HandSteering();
  none.startCalibration(0);
  none.output(3100);
  assert.ok(!none.calibrating && !none.calibrated, 'no hands: calibration cancelled, not stuck');
});

test('push throttle works before calibration; pinch throttle uses items automatically; resets are automatic', () => {
  const push = new HandSteering({ throttle: 'push' });
  let t = feed(push, Array(10).fill(wheel(0)));
  assert.equal(push.output(t).throttle, 0, 'first distance seen = neutral');
  t = feed(push, Array(30).fill(wheel(0, { size: 0.15 })), t);
  assert.ok(push.output(t).throttle > 0.5, 'hands closer to the camera accelerate');
  const pinch = new HandSteering({ throttle: 'pinch' });
  const o = pinch.output(feed(pinch, Array(5).fill(wheel(0))));
  assert.equal(o.autoItem, true);
  assert.equal(o.autoRespawn, true);
  assert.equal(new HandSteering().output(0).autoItem, false);
});

test('One Euro filter smooths jitter but follows real movement', () => {
  const f = new OneEuroFilter({ minCutoff: 1, beta: 0.5 });
  let maxDev = 0;
  for (let i = 0; i < 100; i++) {
    const v = f.filter(10 + (i % 2 ? 0.5 : -0.5), i / 30);
    if (i > 20) maxDev = Math.max(maxDev, Math.abs(v - 10));
  }
  assert.ok(maxDev < 0.3, `jitter reduced to ${maxDev}`);
  let v = 0;
  for (let i = 0; i < 30; i++) v = f.filter(50, (100 + i) / 30);
  assert.ok(v > 45, 'converges after a jump');
});

test('hand check list: seen, level and ready follow the hands; calibrating blocks ready', () => {
  const none = { calibrating: false, calibrated: false };
  assert.deepEqual(handChecklist([], none), { seen: false, level: false, calibrated: false, ready: false });
  assert.deepEqual(handChecklist([{ tracked: true, tiltDeg: 25 }], none), { seen: true, level: false, calibrated: false, ready: false });
  assert.deepEqual(handChecklist([{ tracked: true, tiltDeg: 6 }, { tracked: true, tiltDeg: -11 }], none), { seen: true, level: true, calibrated: false, ready: true });
  assert.equal(handChecklist([{ tracked: true, tiltDeg: 0 }, { tracked: false, tiltDeg: 0 }], none).seen, false);
  assert.equal(handChecklist([{ tracked: true, tiltDeg: 0 }], { calibrating: true, calibrated: false }).ready, false);
  assert.equal(handChecklist([{ tracked: true, tiltDeg: 0 }], { calibrating: false, calibrated: true }).calibrated, true);
});

test('hand check list: "level" is the same at every steering sensitivity, and looser for one hand', () => {
  for (const fullLockDeg of [70, 45, 25]) {
    const st = new HandSteering({ fullLockDeg });
    feed(st, Array(20).fill(wheel(12)));
    assert.ok(Math.abs(st.tiltDeg - 12) < 1, `tilt ${st.tiltDeg}`);
    assert.equal(handChecklist([{ tracked: true, tiltDeg: st.tiltDeg }]).level, true, `12° at full lock ${fullLockDeg}`);
    feed(st, Array(40).fill(wheel(20)), 2000);
    assert.equal(handChecklist([{ tracked: true, tiltDeg: st.tiltDeg }]).level, false, `20° at full lock ${fullLockDeg}`);
    // one hand held up naturally leans: that must not stop the race from starting
    const one = new HandSteering({ scheme: 'one', fullLockDeg });
    feed(one, Array(20).fill([hand(0.6, 0.5, { roll: (18 * Math.PI) / 180 })]));
    assert.equal(handChecklist([{ tracked: true, tiltDeg: one.tiltDeg, oneHand: true }]).level, true, `one hand, ${one.tiltDeg}° at full lock ${fullLockDeg}`);
  }
  assert.equal(handChecklist([{ tracked: true, tiltDeg: 40, oneHand: true }]).level, false);
});

test('the tilt for the check list does not change when a calibration ends', () => {
  const st = new HandSteering();
  let t = feed(st, Array(20).fill(wheel(10)));
  const before = st.tiltDeg;
  st.startCalibration(t);
  t = feed(st, Array(40).fill(wheel(10)), t);
  assert.ok(st.calibrated && Math.abs(st.tiltDeg - before) < 0.5, `${before} then ${st.tiltDeg}`);
});

test('held still: turning the hands away from where calibration began, or losing them, is not still', () => {
  const at = (...tilts) => tilts.map((tiltDeg) => ({ tracked: true, tiltDeg }));
  assert.equal(heldStill(at(3), at(0)), true);
  assert.equal(heldStill(at(-8), at(-2)), true, 'a natural hold that is a little off level');
  assert.equal(heldStill(at(14), at(0)), false, 'turned while calibrating, though still inside "level"');
  assert.equal(heldStill(at(25), at(20)), false, 'not level');
  assert.equal(heldStill([{ tracked: false, tiltDeg: 0 }], at(0)), false);
  assert.equal(heldStill(at(0, 12), at(0, 0)), false, 'every hand player counts');
});

// ---- automatic gas eases off in corners (D-011, 2026-12-28) ----

test('corner lift: steering hard at speed lifts the gas and brakes lightly', () => {
  const input = { steer: 0.8, throttle: 1, brake: 0, cornerLift: true };
  const out = cornerLift(input, 400, 420);
  assert.ok(out.throttle < 1e-9, `throttle ${out.throttle}`);
  assert.ok(Math.abs(out.brake - 0.1) < 1e-9, `brake ${out.brake}`);
  assert.equal(input.throttle, 1, 'the input itself is not changed');
  // halfway in both: steer 0.575 (half of 0.35..0.8) at 0.7 of the top speed (full speed part)
  const mid = cornerLift({ steer: -0.575, throttle: 1, brake: 0, cornerLift: true }, 0.7 * 420, 420);
  assert.ok(Math.abs(mid.throttle - 0.5) < 1e-9 && Math.abs(mid.brake - 0.05) < 1e-9, JSON.stringify(mid));
  // the speed part follows the race's own top speed (Slow: 252)
  const slowRace = cornerLift({ steer: 1, throttle: 1, brake: 0, cornerLift: true }, 0.7 * 252, 252);
  assert.ok(slowRace.throttle < 1e-9, `throttle ${slowRace.throttle}`);
});

test('corner lift: no change when slow, when steering gently, or when the input is not marked', () => {
  const slow = cornerLift({ steer: 1, throttle: 1, brake: 0, cornerLift: true }, 150, 420); // under 0.45 of the top speed
  assert.equal(slow.throttle, 1, 'a slow car can still turn around under gas');
  assert.equal(slow.brake, 0);
  const gentle = cornerLift({ steer: 0.3, throttle: 1, brake: 0, cornerLift: true }, 400, 420);
  assert.equal(gentle.throttle, 1);
  assert.equal(gentle.brake, 0);
  const unmarked = { steer: 1, throttle: 1, brake: 0 };
  assert.equal(cornerLift(unmarked, 400, 420), unmarked, 'keyboard, gamepad and the other hand modes are untouched');
  const braking = cornerLift({ steer: 1, throttle: 0, brake: 1, cornerLift: true }, 400, 420);
  assert.equal(braking.brake, 1, 'a harder brake stays');
  const reversing = cornerLift({ steer: 1, throttle: 0, brake: 1, cornerLift: true }, -100, 420);
  assert.equal(reversing.brake, 1);
});

test('Automatic hand gas marks its input for the corner lift; Push and Pinch do not', () => {
  for (const [throttle, marked] of [['auto', true], ['push', false], ['pinch', false]]) {
    const st = new HandSteering({ throttle });
    const t = feed(st, Array(10).fill(wheel(0)));
    assert.equal(st.output(t).cornerLift === true, marked, throttle);
  }
});

// ---- braking grows as the hands close (D-011, 2026-12-28) ----

test('closure: open hand 0, fist 1, half-closed in between', () => {
  assert.equal(closure(hand(0.5, 0.5).landmarks, ASPECT), 0);
  assert.equal(closure(hand(0.5, 0.5, { pose: 'fist' }).landmarks, ASPECT), 1);
  const half = closure(hand(0.5, 0.5, { pose: 'half' }).landmarks, ASPECT);
  assert.ok(half > 0.4 && half < 0.7, `half-closed ${half}`);
  assert.equal(curl(hand(0.5, 0.5, { pose: 'half' }).landmarks, ASPECT), 0, 'half-closed is not a fist');
  const turned = closure(hand(0.5, 0.5, { pose: 'half', roll: 0.6, flip: true }).landmarks, ASPECT);
  assert.ok(Math.abs(turned - half) < 1e-9, `the same when turned or flipped: ${turned} vs ${half}`);
});

test("half-closed hands brake gently with no gas and no reverse; open hands don't brake; fists still brake fully", () => {
  const schemes = [
    ['wheel', {}, (pose) => wheel(0, { pose })],
    ['one hand', { scheme: 'one' }, (pose) => [hand(0.75, 0.5, { pose })]],
  ];
  for (const [name, opts, make] of schemes) {
    const st = new HandSteering(opts);
    let t = feed(st, Array(6).fill(make('open')));
    let o = st.output(t);
    assert.equal(o.brake, 0, `${name}: open`);
    assert.equal(o.throttle, 1, `${name}: open`);
    t = feed(st, Array(6).fill(make('half')), t);
    o = st.output(t);
    assert.ok(o.brake > 0.1 && o.brake < 0.8, `${name}: half-closed brake ${o.brake}`);
    assert.equal(o.throttle, 0, `${name}: no gas while braking`);
    assert.equal(o.allowReverse, false, `${name}: a gentle brake never reverses`);
    t = feed(st, Array(6).fill(make('fist')), t);
    o = st.output(t);
    assert.equal(o.brake, 1, `${name}: fist`);
    assert.equal(o.allowReverse, true, `${name}: fist held = reverse`);
  }
  // the wheel brakes when both hands close: one half-closed hand next to an open one does nothing
  const st = new HandSteering();
  const [halfLeft] = wheel(0, { pose: 'half' });
  const [, openRight] = wheel(0);
  const t = feed(st, Array(6).fill([halfLeft, openRight]));
  assert.equal(st.output(t).brake, 0);
});

test('Push mode uses the graded brake too; Pinch to accelerate keeps fists-only braking', () => {
  const push = new HandSteering({ throttle: 'push' });
  let t = feed(push, Array(6).fill(wheel(0, { pose: 'half' })));
  let o = push.output(t);
  assert.ok(o.brake > 0.1 && o.throttle === 0, JSON.stringify(o));
  const pinch = new HandSteering({ throttle: 'pinch' });
  t = feed(pinch, Array(6).fill(wheel(0, { pose: 'half' })));
  assert.equal(pinch.output(t).brake, 0, 'a pinch curls the index finger, so pinch mode brakes with fists only');
  t = feed(pinch, Array(6).fill(wheel(0, { pose: 'fist' })), t);
  assert.equal(pinch.output(t).brake, 1);
});

test('closing the hands fades the gas out before it brakes: no sudden cut, never both at once', () => {
  let last = null;
  let coasted = false;
  for (let tip = 0.4; tip >= -0.1; tip -= 0.01) {
    const st = new HandSteering();
    const o = st.output(feed(st, Array(6).fill(wheel(0, { pose: 'half', tip }))));
    assert.ok(!(o.throttle > 0 && o.brake > 0), `gas ${o.throttle} and brake ${o.brake} together`);
    if (o.throttle > 0 && o.throttle < 1) coasted = true;
    if (last) {
      assert.ok(o.throttle <= last.throttle + 1e-9 && o.brake >= last.brake - 1e-9, 'closing further never adds gas or eases the brake');
      if (!st.fist) assert.ok(last.throttle - o.throttle < 0.4 && o.brake - last.brake < 0.4, `jump at tip ${tip.toFixed(2)}: ${JSON.stringify([last.throttle, o.throttle, last.brake, o.brake])}`);
    }
    last = o;
  }
  assert.ok(coasted, 'part gas in between');
});

test("relaxed, slightly curled hands get full gas once calibrated that way; closing further still brakes", () => {
  for (const [name, opts, make] of [
    ['wheel', {}, (pose, tip) => wheel(0, { pose, tip })],
    ['one hand', { scheme: 'one' }, (pose, tip) => [hand(0.75, 0.5, { pose, tip })]],
  ]) {
    const st = new HandSteering(opts);
    st.startCalibration(0);
    let t = feed(st, Array(40).fill(make('half', 0.08)));
    assert.ok(st.calibrated, name);
    let o = st.output(t);
    assert.deepEqual([o.throttle, o.brake, o.braking], [1, 0, false], `${name}: the player's own resting hands drive`);
    t = feed(st, Array(6).fill(make('half', 0.01)), t); // just short of a fist
    o = st.output(t);
    assert.ok(o.brake > 0 && o.throttle === 0 && o.braking === true, `${name}: closed further ${JSON.stringify(o)}`);
    assert.equal(o.autoRespawn, false, `${name}: stopping on purpose is not being stuck`);
    t = feed(st, Array(6).fill(make('fist')), t);
    o = st.output(t);
    assert.deepEqual([o.brake, o.braking, o.autoRespawn], [1, true, true], `${name}: fist`);
    t = feed(st, Array(6).fill(make('open')), t);
    o = st.output(t);
    assert.deepEqual([o.throttle, o.braking, o.autoRespawn], [1, false, true], `${name}: open`);
    assert.equal(st.output(t + 5000).autoRespawn, true, `${name}: hands lost`);
  }
});

test('hands that rest almost as closed as a fist still get gas, a gentle brake and a full brake', () => {
  const st = new HandSteering();
  st.startCalibration(0);
  let t = feed(st, Array(40).fill(wheel(0, { pose: 'half', tip: 0.04 }))); // the fingertip rule calls this a fist
  let o = st.output(t);
  assert.deepEqual([o.throttle, o.brake], [1, 0], 'resting');
  t = feed(st, Array(6).fill(wheel(0, { pose: 'half', tip: -0.02 })), t);
  o = st.output(t);
  assert.ok(o.brake > 0 && o.brake < 1 && !o.allowReverse, `squeezed a little: ${JSON.stringify(o)}`);
  t = feed(st, Array(6).fill(wheel(0, { pose: 'fist' })), t);
  o = st.output(t);
  assert.deepEqual([o.brake, o.allowReverse], [1, true], 'fist');
  t = feed(st, Array(6).fill(wheel(0, { pose: 'half', tip: 0.04 })), t);
  assert.equal(st.output(t).throttle, 1, 'back to resting');
});

// ---- steering sensitivity (D-011, 2026-12-28) ----

test("steering sensitivity: 1..10 maps to 70°..25°; today's 45° is 6; angles between steps round", () => {
  assert.equal(sensitivityToLock(1), 70);
  assert.equal(sensitivityToLock(6), 45);
  assert.equal(sensitivityToLock(10), 25);
  for (let s = 1; s <= 10; s++) assert.equal(lockToSensitivity(sensitivityToLock(s)), s);
  assert.equal(lockToSensitivity(47), 6);
  assert.equal(lockToSensitivity(48), 5);
  assert.equal(lockToSensitivity(20), 10, 'the old slider went down to 20°');
  assert.equal(lockToSensitivity(90), 1);
  assert.equal(lockToSensitivity(undefined), 6, 'no saved angle = the default');
});

test('a higher steering sensitivity turns the car more for the same tilt', () => {
  const steerAt = (s) => {
    const st = new HandSteering({ fullLockDeg: sensitivityToLock(s) });
    return st.output(feed(st, Array(30).fill(wheel(15)))).steer;
  };
  assert.ok(steerAt(10) > steerAt(6) && steerAt(6) > steerAt(1), `${steerAt(1)} < ${steerAt(6)} < ${steerAt(10)}`);
});

// ---- hands-free start (D-011, 2026-12-28) ----

/** Runs autoStart over [ready, forMs] spans at 60 fps; returns the time it said go, or null. */
function runAutoStart(spans) {
  let state = null;
  let now = 5000;
  for (const [ready, forMs] of spans) {
    for (const end = now + forMs; now < end; now += 1000 / 60) {
      state = autoStart(state, ready, now);
      if (state?.go) return now - 5000;
    }
  }
  return null;
}

test('auto start: goes after 1 s of seen-and-level, and starts over when the hands drop', () => {
  assert.equal(AUTO_START_MS, 1000);
  const at = runAutoStart([[true, 3000]]);
  assert.ok(at >= 1000 && at < 1050, `went at ${at} ms`);
  assert.equal(runAutoStart([[true, 900], [false, 5000]]), null, 'dropped before the second was up');
  const again = runAutoStart([[true, 900], [false, 600], [true, 3000]]);
  assert.ok(again >= 2500 && again < 2560, `the second starts over after a drop: ${again} ms`);
  assert.equal(runAutoStart([[false, 5000]]), null);
});

test('auto start: a short tracking flicker does not start the second over, and it never goes without hands', () => {
  const at = runAutoStart([[true, 600], [false, 200], [true, 3000]]);
  assert.ok(at >= 1000 && at < 1050, `went at ${at} ms`);
  // the second is up during the flicker: it waits until the hands are back
  const late = runAutoStart([[true, 900], [false, 300], [true, 3000]]);
  assert.ok(late >= 1200 && late < 1250, `went at ${late} ms`);
});

test('a cancelled calibration keeps the earlier neutral', () => {
  const st = new HandSteering();
  st.startCalibration(0);
  let t = feed(st, Array(40).fill(wheel(10)));
  const neutral = st.neutral;
  st.startCalibration(t);
  t = feed(st, Array(10).fill(wheel(-20)), t);
  st.cancelCalibration();
  feed(st, Array(60).fill(wheel(-20)), t);
  assert.equal(st.calibrating, false);
  assert.equal(st.neutral, neutral);
});

test('leaving while the camera is still opening leaves it off', async () => {
  const tracks = [];
  const later = [];
  const had = { media: Object.getOwnPropertyDescriptor(navigator, 'mediaDevices'), document: globalThis.document };
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: () => new Promise((resolve) => later.push(() => {
      const track = { on: true, stop() { this.on = false; } };
      tracks.push(track);
      resolve({ getTracks: () => [track] });
    })) },
  });
  globalThis.document = { createElement: () => ({ readyState: 4, videoWidth: 640, videoHeight: 360, play: async () => {} }) };
  try {
    const tracker = new HandTracker();
    const first = tracker.openCamera();
    tracker.close(); // Back while the browser still asks for permission
    later[0]();
    assert.equal(await first, null);
    assert.equal(tracks[0].on, false, 'the late camera is switched off again');
    assert.equal(tracker.video, null);
    // Back and Start again: only the newest camera stays on
    const old = tracker.openCamera();
    tracker.close();
    const next = tracker.openCamera();
    later[2]();
    later[1]();
    await Promise.all([old, next]);
    assert.deepEqual(tracks.map((t) => t.on), [false, true, false]);
    assert.ok(tracker.video);
    tracker.close();
    assert.deepEqual(tracks.map((t) => t.on), [false, false, false]);
  } finally {
    if (had.media) Object.defineProperty(navigator, 'mediaDevices', had.media);
    else delete navigator.mediaDevices;
    globalThis.document = had.document;
  }
});
