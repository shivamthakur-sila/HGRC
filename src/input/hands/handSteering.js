// Turns tracked hands into a driving input. Pure logic (no camera, no DOM) so it can be tested
// with recorded or synthetic landmarks. Design: docs/blueprint/hand-steering-design.md.
//
// Two-hand wheel (default): steering angle = tilt of the line between the two palm centres.
// One-hand: steering = tilt of the knuckle line.
// Both schemes: fist(s) = brake (held when stopped = reverse); half-closed hands brake gently
// (D-011); a pinch = use item.
// Throttle modes: 'auto' (always accelerate unless braking), 'push' (hands towards the camera
// = accelerate, away = brake), 'pinch' (pinch strength = throttle; fists brake; items are
// then used automatically, see `autoItem`).
import { OneEuroFilter } from './oneEuro.js';
import { closure, curl, handSize, knuckleAngle, palmCenter, pinchRatio, validLandmarks, wrapAngle } from './handGeometry.js';

export const HAND_DEFAULTS = Object.freeze({
  scheme: 'two', // 'two' | 'one'
  throttle: 'auto', // 'auto' | 'push' | 'pinch'
  fullLockDeg: 45,
  deadZoneDeg: 3,
  curve: 1.2,
  invert: false,
  side: 'any', // one-hand: 'left' | 'right' half of the camera image, or 'any'
  mirror: true,
});

/**
 * Steering sensitivity 1 (Low) .. 10 (High) is saved as the full-lock angle (D-011): 1 = 70°,
 * 6 = 45° (the default), 10 = 25°. A smaller angle turns the car more for the same tilt.
 */
export function sensitivityToLock(s) {
  return 75 - 5 * s;
}

/** The nearest sensitivity step for a saved full-lock angle. */
export function lockToSensitivity(deg) {
  const d = Number.isFinite(deg) ? deg : HAND_DEFAULTS.fullLockDeg;
  return Math.min(10, Math.max(1, Math.round((75 - d) / 5)));
}

const HOLD_MS = 150;
const LOST_LONG_MS = 2000;
const CALIBRATION_MS = 1000;
const CALIBRATION_MAX_MS = 3000; // slow trackers: finish with what arrived by then
const RAD = 180 / Math.PI;
// How closed the hands are (0 open .. 1 fist) first eases the gas off, then brakes. The range starts
// a little above the player's own resting hands (measured during calibration): relaxed hands drive.
const CLOSE_FROM = 0.35;
const CLOSE_ABOVE_REST = 0.1;
const CLOSE_FROM_MAX = 0.8; // a fist still brakes, however curled the resting hands are
const CLOSE_FULL = 0.85; // full brake; later for hands that rest more closed than most
const CLOSE_SPAN = 0.15; // the shortest range
const GAS_FADE = 0.25; // this first share of the range only takes the gas away

/**
 * A fist is at least this much more closed than the resting hands: naturally curled fingers already
 * pass the fingertip rule (curl), so without this a small squeeze would go from full gas to full brake.
 */
const fistFrom = (rest) => Math.min(0.95, rest + 0.3);

/** [gas left 0..1, brake 0..1] for hands this closed, given how closed they are at rest. */
export function closeToBrake(closed, rest = 0) {
  const from = Math.min(CLOSE_FROM_MAX, Math.max(CLOSE_FROM, rest + CLOSE_ABOVE_REST));
  const full = Math.max(CLOSE_FULL, Math.min(1, from + CLOSE_SPAN));
  const x = Math.min(1, Math.max(0, (closed - from) / (full - from)));
  return [Math.max(0, 1 - x / GAS_FADE), Math.max(0, (x - GAS_FADE) / (1 - GAS_FADE))];
}

const median = (arr) => {
  const a = [...arr].sort((x, y) => x - y);
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
};

/** Circular median-ish: unwraps angles around the first sample before taking the median. */
const angleMedian = (arr) => {
  const ref = arr[0];
  return wrapAngle(median(arr.map((a) => ref + wrapAngle(a - ref))));
};

export class HandSteering {
  constructor(options = {}) {
    this.opts = { ...HAND_DEFAULTS, ...options };
    if (options.fullLockDeg === undefined && this.opts.scheme === 'one') this.opts.fullLockDeg = 35;
    this.angleFilter = new OneEuroFilter({ minCutoff: 2.0, beta: 1.5, dCutoff: 1 });
    this.sizeFilter = new OneEuroFilter({ minCutoff: 1.0, beta: 0.5, dCutoff: 1 });
    this.neutral = null; // radians
    this.size0 = null;
    this.rest = 0; // how closed the player's relaxed hands are, from calibration
    this.tiltDeg = 0; // tilt from level, whatever the neutral and the sensitivity (hand check list)
    this.calib = null;
    this.lastSeen = -Infinity;
    this.held = { steer: 0, throttle: 0, brake: 0, action: false, allowReverse: false, braking: false };
    this.pinchOn = false;
    this.fistFrames = 0;
    this.openFrames = 0;
    this.fist = false;
    this.quality = 'lost';
    this.debug = { hands: 0, angleDeg: 0, palms: [], fist: false, pinch: false };
  }

  setOptions(o) {
    Object.assign(this.opts, o);
  }

  get calibrated() {
    return this.neutral !== null;
  }

  get calibrating() {
    return !!this.calib;
  }

  /** Starts collecting about 1 s of neutral samples ("hold your hands like a wheel"). */
  startCalibration(t) {
    this.calib = { start: t, angles: [], sizes: [], closed: [] };
  }

  /** Drops a running calibration (the hands went away); an earlier neutral stays. */
  cancelCalibration() {
    this.calib = null;
  }

  /** True when a pinch can't be the item gesture (pinch throttle): the race then uses items by itself. */
  get autoItem() {
    return this.opts.throttle === 'pinch';
  }

  /** Short hint for the HUD after a pickup. */
  get itemHint() {
    return this.autoItem ? 'used automatically' : 'Pinch to use';
  }

  /** Ends a running calibration: needs 3 samples after 1 s, or any samples after 3 s; none = cancelled. */
  #finishCalibration(t) {
    const c = this.calib;
    if (!c) return;
    const n = c.angles.length;
    const elapsed = t - c.start;
    if ((elapsed >= CALIBRATION_MS && n >= 3) || (elapsed >= CALIBRATION_MAX_MS && n >= 1)) {
      this.neutral = angleMedian(c.angles);
      this.size0 = median(c.sizes);
      this.rest = median(c.closed);
      this.calib = null;
    } else if (elapsed >= CALIBRATION_MAX_MS) {
      this.calib = null; // no hands seen: keep the previous neutral
    }
  }

  /** @returns progress 0..1 of the running calibration, or 1 when none is running */
  calibrationProgress(t) {
    if (!this.calib) return 1;
    return Math.min(1, (t - this.calib.start) / CALIBRATION_MS);
  }

  #select(hands, aspect) {
    const valid = (hands || []).filter((h) => validLandmarks(h.landmarks));
    const scored = valid.map((h) => ({
      ...h,
      palm: palmCenter(h.landmarks, aspect, this.opts.mirror),
      size: handSize(h.landmarks, aspect),
      score: Number.isFinite(h.score) ? h.score : 1,
    }));
    if (this.opts.scheme === 'one') {
      const half = aspect / 2;
      const side = this.opts.side;
      const pool = scored.filter((h) => side === 'any' || (side === 'left' ? h.palm.x < half : h.palm.x >= half));
      pool.sort((a, b) => b.size - a.size);
      return pool.slice(0, 1);
    }
    scored.sort((a, b) => b.size - a.size);
    const two = scored.slice(0, 2);
    two.sort((a, b) => a.palm.x - b.palm.x); // left/right by screen position, not handedness labels
    return two;
  }

  /**
   * Feeds one tracker result. `hands` = [{ landmarks: [{x,y}...21], score }], t in ms,
   * aspect = video width / height.
   */
  update(hands, t, aspect = 16 / 9) {
    const o = this.opts;
    const sel = this.#select(hands, aspect);
    const need = o.scheme === 'one' ? 1 : 2;
    this.debug.hands = sel.length;
    this.debug.palms = sel.map((h) => h.palm);
    if (sel.length < need) {
      this.quality = sel.length ? 'poor' : 'lost';
      return;
    }

    let raw;
    let size;
    if (need === 2) {
      const [L, R] = sel;
      raw = Math.atan2(R.palm.y - L.palm.y, R.palm.x - L.palm.x);
      size = (L.size + R.size) / 2;
    } else {
      raw = knuckleAngle(sel[0].landmarks, aspect);
      size = sel[0].size;
    }
    const ts = t / 1000;
    // filter the angle relative to the previous value to avoid jumps at +-180 degrees
    const prev = this.angleFilter.x;
    const unwrapped = prev === null ? raw : prev + wrapAngle(raw - prev);
    const angle = this.angleFilter.filter(unwrapped, ts);
    const sz = this.sizeFilter.filter(size, ts);

    // the wheel brakes when both hands close, so the less closed hand counts
    const closed = Math.min(...sel.map((h) => closure(h.landmarks, aspect)));
    this.debug.closed = closed;

    if (this.calib) {
      this.calib.angles.push(raw);
      this.calib.sizes.push(size);
      this.calib.closed.push(closed);
      this.#finishCalibration(t);
    }
    // push throttle before any calibration: the first hand distance seen is "neutral"
    if (this.size0 === null) this.size0 = size;
    const level = need === 2 ? 0 : Math.round(raw / Math.PI) * Math.PI;
    const neutral = this.neutral ?? level;
    this.tiltDeg = wrapAngle(angle - level) * RAD;

    // steering
    const d = wrapAngle(angle - neutral) * RAD;
    this.debug.angleDeg = d;
    const dz = o.deadZoneDeg;
    let x = Math.abs(d) <= dz ? 0 : (Math.sign(d) * (Math.abs(d) - dz)) / Math.max(1, o.fullLockDeg - dz);
    x = Math.sign(x) * Math.min(1, Math.abs(x)) ** o.curve;
    if (o.invert) x = -x;

    // gestures with hysteresis
    const curls = sel.map((h) => curl(h.landmarks, aspect));
    const allFist = curls.every((c) => c >= 0.75) && closed >= fistFrom(this.rest);
    if (allFist) {
      this.fistFrames++;
      this.openFrames = 0;
    } else {
      this.openFrames++;
      this.fistFrames = 0;
    }
    if (this.fistFrames >= 2) this.fist = true;
    if (this.openFrames >= 2) this.fist = false;
    const pr = Math.min(...sel.map((h) => pinchRatio(h.landmarks, aspect)));
    if (!this.pinchOn && pr < 0.33 && !allFist) this.pinchOn = true;
    else if (this.pinchOn && (pr > 0.45 || allFist)) this.pinchOn = false;
    this.debug.fist = this.fist;
    this.debug.pinch = this.pinchOn;
    const [gasLeft, graded] = closeToBrake(closed, this.rest);

    let throttle = 0;
    let brake = 0;
    let action = false;
    let allowReverse = true;
    if (this.fist) {
      brake = 1;
    } else if (o.throttle === 'auto') {
      throttle = 1;
      action = this.pinchOn;
    } else if (o.throttle === 'push') {
      ({ throttle, brake } = this.#push(sz));
      action = this.pinchOn;
    } else if (o.throttle === 'pinch') {
      throttle = Math.max(0, Math.min(1, (0.6 - pr) / 0.35));
    }
    if (!brake) allowReverse = false;
    // half-closed hands: the gas eases off, then a gentle brake, never reverse. Pinch mode keeps
    // fists only, because a pinch curls the index finger.
    if (!this.fist && o.throttle !== 'pinch') {
      throttle *= gasLeft;
      if (graded > brake) {
        brake = graded;
        allowReverse = false;
      }
    }

    const minScore = Math.min(...sel.map((h) => h.score));
    this.quality = minScore >= 0.75 ? 'good' : 'fair';
    this.lastSeen = t;
    // cornerLift: the session eases the automatic gas in hard corners at speed (input/cornerLift.js)
    this.held = { steer: x, throttle, brake, action, allowReverse, braking: brake > 0, autoItem: this.autoItem, cornerLift: o.throttle === 'auto' };
  }

  #push(sz) {
    const ratio = this.size0 ? sz / this.size0 : 1;
    if (ratio > 1.05) return { throttle: Math.min(1, (ratio - 1.05) / 0.12), brake: 0 };
    if (ratio < 0.93) return { throttle: 0, brake: Math.min(1, (0.93 - ratio) / 0.12) };
    return { throttle: 0, brake: 0 };
  }

  /** Current input at time t (ms), applying the lost-hands fail-safes. */
  output(t) {
    this.#finishCalibration(t); // also ends a calibration while no hands are visible
    const lost = t - this.lastSeen;
    // no reset gesture: the race resets a stuck or wrong-way car by itself (autoRespawn)
    const base = { respawn: false, autoRespawn: true, autoItem: this.autoItem, quality: this.quality, lostMs: Number.isFinite(lost) ? lost : Infinity };
    if (lost <= HOLD_MS) {
      // stopping with a gentle brake is on purpose, not being stuck: don't put the car back
      const onPurpose = this.held.braking && !this.held.allowReverse;
      return { ...this.held, ...base, autoRespawn: !onPurpose, tracked: true, lostLong: false };
    }
    if (lost <= LOST_LONG_MS) {
      const k = Math.exp(-(lost - HOLD_MS) / 250);
      return { steer: this.held.steer * k, throttle: 0, brake: 0, action: false, allowReverse: false, ...base, quality: 'lost', tracked: false, lostLong: false };
    }
    return { steer: 0, throttle: 0, brake: 1, action: false, allowReverse: false, ...base, quality: 'lost', tracked: false, lostLong: true };
  }
}
