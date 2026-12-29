// The hand check screen's checklist: it ticks itself as the camera sees the hands (D-009, 2026-12-27).

/**
 * Hands count as level when tilted less than this, whatever the steering sensitivity. One hand held
 * up leans naturally, and calibration makes that lean "straight ahead", so it gets more room.
 */
export const LEVEL_DEG = 15;
export const LEVEL_DEG_ONE_HAND = 30;
/** Turning further than this from where calibration began spoils "straight ahead". */
export const STILL_DEG = 10;

const isLevel = (o) => o.tracked && Math.abs(o.tiltDeg) < (o.oneHand ? LEVEL_DEG_ONE_HAND : LEVEL_DEG);

/**
 * outs: each hand input now ({ tracked, tiltDeg, oneHand }); tiltDeg is HandSteering.tiltDeg.
 * Returns which items are done, and whether "Calibrate and race" may be pressed.
 */
export function handChecklist(outs, { calibrating = false, calibrated = false } = {}) {
  const seen = outs.length > 0 && outs.every((o) => o.tracked);
  const level = seen && outs.every(isLevel);
  return { seen, level, calibrated: !!calibrated, ready: seen && level && !calibrating };
}

/** While calibrating: every hand still seen, level, and close to its tilt when calibration began. */
export function heldStill(outs, from) {
  return outs.length > 0 && outs.every((o, i) => isLevel(o) && Math.abs(o.tiltDeg - from[i].tiltDeg) < STILL_DEG);
}

/** The race starts by itself once the hands have been seen and level for this long (D-011). */
export const AUTO_START_MS = 1000;
/** Tracking flickers: a gap up to this long doesn't start the second over. */
export const AUTO_START_GAP_MS = 400;

/**
 * Hands-free start: call each frame with the previous result (null at first) and the checklist's
 * `ready`. `go` turns true once, on a frame where the hands are ready.
 */
export function autoStart(prev, ready, now) {
  if (ready) {
    const since = prev?.since ?? now;
    return { since, lastReady: now, go: now - since >= AUTO_START_MS };
  }
  if (prev && prev.since !== null && now - prev.lastReady <= AUTO_START_GAP_MS) return { ...prev, go: false };
  return { since: null, lastReady: null, go: false };
}
