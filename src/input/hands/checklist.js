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
