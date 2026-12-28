// Racing-line AI: follows a smoothed line through the track with pure-pursuit steering, brakes
// for corners using a speed profile, overtakes around slower cars and uses items.
import { clamp } from '../core/math.js';
import { CAR, forwardOf, maxYawRate } from '../sim/car.js';

export const DIFFICULTY = Object.freeze({
  easy: { label: 'Easy', grip: 0.62, brake: 0.6, top: 0.8, noise: 0.12, mistakes: 0.004, item: [1.5, 4] },
  medium: { label: 'Medium', grip: 0.8, brake: 0.78, top: 0.9, noise: 0.06, mistakes: 0.0015, item: [0.8, 2.5] },
  hard: { label: 'Hard', grip: 0.95, brake: 0.92, top: 0.985, noise: 0.02, mistakes: 0, item: [0.3, 1.2] },
});

const profileCache = new WeakMap();

function speedProfile(track, diff, speedMul) {
  let byTrack = profileCache.get(track);
  if (!byTrack) profileCache.set(track, (byTrack = new Map()));
  const key = `${diff.grip}|${diff.brake}|${diff.top}|${track.laps}|${speedMul}`;
  if (!byTrack.has(key)) byTrack.set(key, track.speedProfile(CAR.grip * diff.grip, CAR.brake * diff.brake, CAR.maxSpeed * diff.top * speedMul));
  return byTrack.get(key);
}

export class AIDriver {
  /** `speedMul` = the race speed (race.speedMul): the AI's top and corner speeds follow it. */
  constructor(track, difficulty = 'medium', rng, speedMul = 1) {
    this.track = track;
    this.diff = DIFFICULTY[difficulty] || DIFFICULTY.medium;
    this.difficulty = difficulty in DIFFICULTY ? difficulty : 'medium';
    this.rng = rng;
    this.speedMul = speedMul;
    this.profile = speedProfile(track, this.diff, speedMul);
    this.offset = 0; // lateral offset from the racing line (+ = right)
    this.targetOffset = 0;
    this.wobble = 0;
    this.wobbleT = 0;
    this.itemT = 0;
    this.noisePhase = rng.next() * 100;
  }

  /** Returns an input for this tick. `race` gives access to the other cars. */
  decide(car, race) {
    const tr = this.track;
    const dt = 1 / 60;
    const v = car.speed;
    const absV = Math.abs(v);

    // --- traffic: pick a side when a car is close ahead ---
    const maxDev = Math.max(0, tr.width / 2 - 24);
    let blocker = null;
    for (const other of race.cars) {
      if (other === car || other.kind === 'ghost' || other.ghostT > 0) continue;
      const ahead = other.progress - car.progress;
      if (ahead > 0 && ahead < 140 && Math.abs(other.lateral - car.lateral) < 42) {
        if (!blocker || ahead < blocker.ahead) blocker = { car: other, ahead };
      }
    }
    if (blocker) {
      const side = blocker.car.lateral > car.lateral ? -1 : 1;
      const desired = blocker.car.lateral + side * 45;
      this.targetOffset = clamp(desired, -maxDev, maxDev) - this.#lineLateral(car.s);
    } else {
      this.targetOffset *= 0.98;
    }
    this.offset += clamp(this.targetOffset - this.offset, -70 * dt, 70 * dt);

    // --- mistakes (easy/medium): short steering wobbles ---
    if (this.wobbleT > 0) this.wobbleT -= dt;
    else if (this.rng.next() < this.diff.mistakes) {
      this.wobbleT = 0.5;
      this.wobble = this.rng.sign() * (0.25 + this.rng.next() * 0.35);
    }

    // --- steering: pure pursuit towards the racing line ahead ---
    const look = 70 + absV * 0.32;
    const tp = tr.pointAt(car.s + look);
    let tx = tp.rx - tp.ty * this.offset;
    let ty = tp.ry + tp.tx * this.offset;
    // keep the target on the road
    const dx0 = tx - tp.x;
    const dy0 = ty - tp.y;
    const dev = Math.hypot(dx0, dy0);
    if (dev > maxDev) {
      tx = tp.x + (dx0 * maxDev) / dev;
      ty = tp.y + (dy0 * maxDev) / dev;
    }
    const f = forwardOf(car.angle);
    const rgt = { x: -f.y, y: f.x }; // right-hand side of the car
    const dx = tx - car.x;
    const dy = ty - car.y;
    const ld2 = Math.max(1, dx * dx + dy * dy);
    const lx = dx * rgt.x + dy * rgt.y;
    const ly = dx * f.x + dy * f.y;
    let steer;
    if (ly < 0 && absV < 60) {
      steer = Math.sign(lx || 1); // target behind: full lock
    } else {
      const kappa = (2 * lx) / ld2;
      const yaw = Math.max(0.2, absV) * kappa;
      steer = yaw / Math.max(0.3, maxYawRate(Math.max(absV, 40)));
    }
    if (v < 0) steer = -steer;
    this.noisePhase += dt * 1.7;
    steer += Math.sin(this.noisePhase) * Math.sin(this.noisePhase * 0.37) * this.diff.noise;
    if (this.wobbleT > 0) steer += this.wobble;
    if (car.flashT > 0) steer += Math.sin(this.noisePhase * 5) * 0.3;
    steer = clamp(steer, -1, 1);

    // --- speed: follow the corner speed profile ---
    const n = tr.samples.length;
    const aheadSamples = Math.ceil((absV * 0.15 + 20) / tr.step);
    let target = Infinity;
    for (let k = 0; k <= aheadSamples; k++) {
      let i = car.idx + k;
      if (tr.closed) i %= n;
      else if (i >= n) break;
      target = Math.min(target, this.profile[i]);
    }
    target *= this.#rubberBand(car, race);
    if (Math.abs(this.offset) > 20) target *= 0.95;
    let throttle = 0;
    let brake = 0;
    if (absV > target + 12) brake = clamp((absV - target) / 80, 0.15, 1);
    else throttle = clamp((target - absV) / 35 + 0.35, 0, 1);
    if (absV < 40 && ly < 0) {
      // facing the wrong way at low speed: reverse out
      throttle = 0;
      brake = 1;
      steer = -steer;
    }

    // --- items ---
    let action = false;
    if (car.item) {
      if (this.itemT <= 0) this.itemT = this.diff.item[0] + this.rng.next() * (this.diff.item[1] - this.diff.item[0]);
      this.itemT -= dt;
      if (this.itemT <= 0) {
        // boost on a straight: near this level's own top speed at this race speed (easy's top is 0.8 x maxSpeed)
        if (car.item === 'boost') action = target >= CAR.maxSpeed * this.diff.top * this.speedMul * 0.95 && Math.abs(steer) < 0.3;
        else if (car.item === 'flash') action = race.cars.some((o) => o !== car && o.kind !== 'ghost' && !o.finished && o.progress > car.progress && o.progress - car.progress < 1200);
        else action = true;
        if (!action) this.itemT = 0.3;
      }
    }
    return { steer, throttle, brake, action, respawn: false };
  }

  #lineLateral(s) {
    const p = this.track.pointAt(s);
    return (p.rx - p.x) * -p.ty + (p.ry - p.y) * p.tx;
  }

  /** Small catch-up help: trailing AI is a little faster, leading AI a little slower. */
  #rubberBand(car, race) {
    let lead = null;
    for (const c of race.cars) {
      if ((c.kind === 'local' || c.kind === 'remote') && (!lead || c.progress > lead.progress)) lead = c;
    }
    if (!lead) return 1;
    const gap = lead.progress - car.progress; // + = AI behind the best human
    return clamp(1 + gap / 20000, 0.96, 1.05);
  }
}
