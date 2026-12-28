// Car physics in world units (about 10 units per metre) and seconds, stepped at a fixed 60 Hz.
// Heading convention kept from the classic game: angle 0 faces -y (up the screen), and the car
// moves by x -= sin(angle) * v, y -= cos(angle) * v. Positive steer turns right.
import { clamp } from '../core/math.js';

export const CAR = Object.freeze({
  length: 50,
  width: 30,
  maxSpeed: 420, // ~151 km/h at 10 units/m
  accel: 300,
  brake: 640,
  reverseMax: 130,
  reverseAccel: 160,
  drag: 40,
  steerRate: 2.6, // rad/s at full lock (low and medium speed)
  grip: 650, // max lateral acceleration, units/s^2
  steerResponse: 7, // how fast the front wheels follow the input (full range per 1/7 s)
  radius: 15, // collision circles: two per car, on the long axis
  circleOffset: 12,
});

export const DT = 1 / 60;

/**
 * Race speed (D-011, 2026-12-28): a factor on every car's top speed and acceleration, chosen on the
 * set-up screen. Slow ~ 90 km/h, Medium ~ 120 km/h, Fast ~ 150 km/h (today's car). Brakes and grip stay.
 */
export const RACE_SPEEDS = Object.freeze({ slow: 0.6, medium: 0.8, fast: 1 });

/** The factor for a race speed name; unknown names race at Fast. */
export function raceSpeedMul(name) {
  return Object.hasOwn(RACE_SPEEDS, name) ? RACE_SPEEDS[name] : 1;
}

export function createCar({ id, name = id, color = '#e33', kind = 'ai', x = 0, y = 0, angle = 0 }) {
  return {
    id,
    name,
    color,
    kind,
    x,
    y,
    angle,
    speed: 0,
    steer: 0,
    // race state (see race.js)
    idx: 0,
    s: 0,
    lap: 0,
    lapsDone: 0,
    progress: 0,
    lateral: 0,
    place: 0,
    finished: false,
    finishTime: 0,
    lapStart: 0,
    lapTimes: [],
    bestLap: 0,
    wrongWayT: 0,
    offT: 0,
    stuckT: 0,
    item: null,
    boostT: 0,
    shieldT: 0,
    flashT: 0,
    ghostT: 0,
    prevAction: false,
    hit: 0,
  };
}

export function forwardOf(angle) {
  return { x: -Math.sin(angle), y: -Math.cos(angle) };
}

/** Highest yaw rate available at speed v: steering-limited when slow, grip-limited when fast. */
export function maxYawRate(v, gripMul = 1) {
  const a = Math.abs(v);
  const lowSpeed = Math.min(1, a / 70);
  return Math.min(CAR.steerRate * lowSpeed, (CAR.grip * gripMul) / Math.max(1, a));
}

/**
 * Advances one car by dt. `input` = { steer -1..1, throttle 0..1, brake 0..1 }.
 * `mods` = { speedMul, accelMul, gripMul, steerMul, throttleCap } from items and effects.
 */
export function stepCar(car, input, dt = DT, mods = NO_MODS) {
  const steerIn = clamp(Number.isFinite(input.steer) ? input.steer : 0, -1, 1) * (mods.steerMul ?? 1);
  const throttle = Math.min(clamp(Number.isFinite(input.throttle) ? input.throttle : 0, 0, 1), mods.throttleCap ?? 1);
  const brake = clamp(Number.isFinite(input.brake) ? input.brake : 0, 0, 1);

  const resp = CAR.steerResponse * dt;
  car.steer += clamp(steerIn - car.steer, -resp, resp);

  const vMax = CAR.maxSpeed * (mods.speedMul ?? 1);
  let v = car.speed;
  if (throttle > 0) {
    if (v >= 0) {
      const ratio = Math.min(1, v / vMax);
      v += CAR.accel * (mods.accelMul ?? 1) * throttle * (1 - 0.6 * ratio * ratio) * dt;
    } else {
      v = Math.min(0, v + CAR.brake * throttle * dt);
    }
  }
  if (brake > 0) {
    if (v > 0) {
      v = Math.max(0, v - CAR.brake * brake * dt);
    } else if (throttle === 0 && input.allowReverse !== false) {
      v = Math.max(-CAR.reverseMax, v - CAR.reverseAccel * brake * dt);
    }
  }
  // rolling drag
  const drag = CAR.drag * dt;
  if (Math.abs(v) <= drag) v = throttle > 0 || brake > 0 ? v : 0;
  else if (throttle === 0 || v < 0) v -= Math.sign(v) * drag;
  // over the limit (e.g. after a boost ends): ease back down
  if (v > vMax) v = Math.max(vMax, v - 300 * dt);

  // steering: grip-limited yaw, with a little scrub when turning hard at speed
  const yawMax = maxYawRate(v, mods.gripMul ?? 1);
  if (v !== 0) {
    car.angle -= car.steer * yawMax * dt * Math.sign(v);
    if (Math.abs(v) > 200) v -= Math.sign(v) * Math.abs(car.steer) * 50 * dt;
  }
  car.speed = v;
  car.x -= Math.sin(car.angle) * v * dt;
  car.y -= Math.cos(car.angle) * v * dt;
  if (car.angle > Math.PI) car.angle -= Math.PI * 2;
  else if (car.angle < -Math.PI) car.angle += Math.PI * 2;
}

const NO_MODS = Object.freeze({});

function circlesOf(car) {
  const f = forwardOf(car.angle);
  const o = CAR.circleOffset;
  return [
    { x: car.x + f.x * o, y: car.y + f.y * o },
    { x: car.x - f.x * o, y: car.y - f.y * o },
  ];
}

/**
 * Pushes the car out of nearby walls. Returns the impact strength (0 = none, 1 = head-on at speed).
 */
export function collideWalls(car, wallGrid) {
  const r = CAR.radius;
  let impact = 0;
  for (let iter = 0; iter < 2; iter++) {
    let moved = false;
    const f = forwardOf(car.angle);
    for (const c of circlesOf(car)) {
      for (const seg of wallGrid.query(c.x, c.y, r + 2)) {
        const ax = seg.p1.x;
        const ay = seg.p1.y;
        const bx = seg.p2.x - ax;
        const by = seg.p2.y - ay;
        const len2 = bx * bx + by * by;
        if (len2 === 0) continue;
        const t = clamp(((c.x - ax) * bx + (c.y - ay) * by) / len2, 0, 1);
        const qx = ax + bx * t;
        const qy = ay + by * t;
        let nx = c.x - qx;
        let ny = c.y - qy;
        const d = Math.hypot(nx, ny);
        if (d >= r) continue;
        if (d < 1e-6) {
          const l = Math.sqrt(len2);
          nx = -by / l;
          ny = bx / l;
        } else {
          nx /= d;
          ny /= d;
        }
        const push = r - d + 0.01;
        car.x += nx * push;
        car.y += ny * push;
        c.x += nx * push;
        c.y += ny * push;
        moved = true;
        const into = -(f.x * nx + f.y * ny) * Math.sign(car.speed || 1); // 1 = driving straight into the wall
        if (into > 0) {
          const loss = 0.85 * into * into;
          const before = Math.abs(car.speed);
          car.speed *= 1 - loss;
          if (into > 0.75 && before > 120) car.speed = -car.speed * 0.2;
          impact = Math.max(impact, into * Math.min(1, before / CAR.maxSpeed));
        } else {
          car.speed *= 0.998;
        }
      }
    }
    if (!moved) break;
  }
  return impact;
}

/** Resolves overlap between two cars (equal masses). Returns the impact strength. */
export function collideCars(a, b) {
  const dx0 = b.x - a.x;
  const dy0 = b.y - a.y;
  const reach = CAR.length + 10;
  if (dx0 * dx0 + dy0 * dy0 > reach * reach) return 0;
  const r2 = CAR.radius * 2;
  let impact = 0;
  for (const ca of circlesOf(a)) {
    for (const cb of circlesOf(b)) {
      let nx = cb.x - ca.x;
      let ny = cb.y - ca.y;
      const d = Math.hypot(nx, ny);
      if (d >= r2) continue;
      if (d < 1e-6) {
        nx = 1;
        ny = 0;
      } else {
        nx /= d;
        ny /= d;
      }
      const push = (r2 - d) / 2 + 0.01;
      a.x -= nx * push;
      a.y -= ny * push;
      b.x += nx * push;
      b.y += ny * push;
      const fa = forwardOf(a.angle);
      const fb = forwardOf(b.angle);
      const vax = fa.x * a.speed;
      const vay = fa.y * a.speed;
      const vbx = fb.x * b.speed;
      const vby = fb.y * b.speed;
      const u = (vax - vbx) * nx + (vay - vby) * ny;
      if (u > 0) {
        const j = (1 + 0.2) * u * 0.5;
        a.speed = (vax - j * nx) * fa.x + (vay - j * ny) * fa.y;
        b.speed = (vbx + j * nx) * fb.x + (vby + j * ny) * fb.y;
        impact = Math.max(impact, Math.min(1, u / CAR.maxSpeed));
      }
      return impact;
    }
  }
  return impact;
}

/** Corners of the car body (for drawing and hit tests). */
export function carPolygon(car, length = CAR.length, width = CAR.width) {
  const rad = Math.hypot(width, length) / 2;
  const alpha = Math.atan2(width, length);
  const a = car.angle;
  return [
    { x: car.x - Math.sin(a - alpha) * rad, y: car.y - Math.cos(a - alpha) * rad },
    { x: car.x - Math.sin(a + alpha) * rad, y: car.y - Math.cos(a + alpha) * rad },
    { x: car.x - Math.sin(Math.PI + a - alpha) * rad, y: car.y - Math.cos(Math.PI + a - alpha) * rad },
    { x: car.x - Math.sin(Math.PI + a + alpha) * rad, y: car.y - Math.cos(Math.PI + a + alpha) * rad },
  ];
}
