// Automatic gas that eases off in corners (D-011, 2026-12-28). Hand steering's "Automatic" throttle
// marks its input with `cornerLift: true`; the session applies this with the car's speed before the
// race uses or sends the input. In this game's physics any gas above zero still reaches top speed,
// so the lift depends on speed as well as steering: a slow car can still turn around under gas.
import { clamp } from '../core/math.js';

const STEER_FROM = 0.35; // steering below this: full gas
const STEER_SPAN = 0.45; // full lift from 0.8
const SPEED_FROM = 0.45; // share of the race's top speed below which nothing changes
const SPEED_SPAN = 0.25; // full lift from 0.7 of the top speed
const LIFT_BRAKE = 0.1; // light engine braking at full lift

/** Returns the input with the gas eased for a hard corner at speed (a new object), or the input as given. */
export function cornerLift(input, speed, vTop) {
  if (!input || input.cornerLift !== true) return input;
  const steerPart = clamp((Math.abs(input.steer || 0) - STEER_FROM) / STEER_SPAN, 0, 1);
  const speedPart = clamp((speed / Math.max(1, vTop) - SPEED_FROM) / SPEED_SPAN, 0, 1);
  const g = steerPart * speedPart;
  if (g <= 0) return input;
  return { ...input, throttle: (input.throttle || 0) * (1 - g), brake: Math.max(input.brake || 0, LIFT_BRAKE * g) };
}
