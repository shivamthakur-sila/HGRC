// Time-trial ghost: records the player's car at 20 Hz and plays it back next to them.
export const GHOST_HZ = 20;

export class GhostRecorder {
  constructor() {
    this.frames = [];
    this.next = 0;
  }
  /** Call every simulation step with race time (s) after GO. */
  record(car, time) {
    if (time < this.next) return;
    this.next = time + 1 / GHOST_HZ;
    this.frames.push([Math.round(car.x * 10) / 10, Math.round(car.y * 10) / 10, Math.round(car.angle * 1000) / 1000]);
  }
  result(time, name) {
    return { time, name, hz: GHOST_HZ, frames: this.frames, saved: new Date().toISOString().slice(0, 10) };
  }
}

/** Positions a ghost car (kind 'ghost') at race time t by interpolating the recording. */
export function placeGhost(car, ghost, t) {
  const frames = ghost.frames;
  if (!frames.length) return;
  const f = Math.max(0, t) * (ghost.hz || GHOST_HZ);
  const i = Math.min(frames.length - 1, Math.floor(f));
  const j = Math.min(frames.length - 1, i + 1);
  const k = Math.min(1, f - i);
  const a = frames[i];
  const b = frames[j];
  car.px = car.x;
  car.py = car.y;
  car.pa = car.angle;
  car.x = a[0] + (b[0] - a[0]) * k;
  car.y = a[1] + (b[1] - a[1]) * k;
  let d = b[2] - a[2];
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  car.angle = a[2] + d * k;
  car.speed = f < frames.length - 1 ? Math.hypot(b[0] - a[0], b[1] - a[1]) * (ghost.hz || GHOST_HZ) : 0;
}
