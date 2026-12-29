// The hand check screen's checklist: it ticks itself as the camera sees the hands (D-009, 2026-12-27).

/** Hands count as level when each steers less than this (about 13° at the default 45° full lock). */
export const LEVEL_STEER = 0.3;

/**
 * outs: the latest poll of each hand input ({ tracked, steer }).
 * Returns which items are done, and whether "Calibrate and race" may be pressed.
 */
export function handChecklist(outs, { calibrating = false, calibrated = false } = {}) {
  const seen = outs.length > 0 && outs.every((o) => o.tracked);
  const level = seen && outs.every((o) => Math.abs(o.steer) < LEVEL_STEER);
  return { seen, level, calibrated: !!calibrated, ready: seen && level && !calibrating };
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
