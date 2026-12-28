// Measurements on MediaPipe hand landmarks (21 points, x and y normalised to the image,
// x to the right of the *unmirrored* camera image, y downwards).
// Landmark ids: 0 wrist; 1-4 thumb; 5-8 index; 9-12 middle; 13-16 ring; 17-20 little finger.
export const WRIST = 0;
export const THUMB_TIP = 4;
export const INDEX_MCP = 5;
export const INDEX_TIP = 8;
export const MIDDLE_MCP = 9;
export const LITTLE_MCP = 17;
const FINGERS = [
  [6, 8],
  [10, 12],
  [14, 16],
  [18, 20],
]; // [PIP joint, tip]

export const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
];

/** Converts a landmark to screen space: mirrored like a selfie view, x scaled by aspect ratio. */
export function toScreen(p, aspect = 16 / 9, mirror = true) {
  return { x: (mirror ? 1 - p.x : p.x) * aspect, y: p.y };
}

export function palmCenter(lm, aspect, mirror = true) {
  const ids = [WRIST, INDEX_MCP, MIDDLE_MCP, LITTLE_MCP];
  let x = 0;
  let y = 0;
  for (const i of ids) {
    const p = toScreen(lm[i], aspect, mirror);
    x += p.x;
    y += p.y;
  }
  return { x: x / 4, y: y / 4 };
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** Wrist to middle-finger knuckle: a scale reference that changes with distance to the camera. */
export function handSize(lm, aspect) {
  return dist(toScreen(lm[WRIST], aspect), toScreen(lm[MIDDLE_MCP], aspect));
}

/** Fraction of the four fingers that are curled (tip closer to the wrist than its PIP joint). */
export function curl(lm, aspect) {
  const w = toScreen(lm[WRIST], aspect);
  let curled = 0;
  for (const [pip, tip] of FINGERS) {
    if (dist(toScreen(lm[tip], aspect), w) < dist(toScreen(lm[pip], aspect), w) * 1.05) curled++;
  }
  return curled / FINGERS.length;
}

/**
 * How closed the hand is, smoothly: 0 = open, 1 = fist (D-011, 2026-12-28). Per finger, r = (tip to
 * wrist) / (middle joint to wrist): about 1.4 when straight, under 1 when curled.
 */
export const CLOSURE_OPEN_R = 1.3;
export const CLOSURE_SHUT_R = 0.9;
export function closure(lm, aspect) {
  const w = toScreen(lm[WRIST], aspect);
  let sum = 0;
  for (const [pip, tip] of FINGERS) {
    const r = dist(toScreen(lm[tip], aspect), w) / Math.max(1e-6, dist(toScreen(lm[pip], aspect), w));
    sum += Math.min(1, Math.max(0, (CLOSURE_OPEN_R - r) / (CLOSURE_OPEN_R - CLOSURE_SHUT_R)));
  }
  return sum / FINGERS.length;
}

export function isFist(lm, aspect) {
  return curl(lm, aspect) >= 0.75;
}

/** Thumb-to-index distance relative to hand size (about 0.1-0.3 when pinching, 0.6+ when open). */
export function pinchRatio(lm, aspect) {
  return dist(toScreen(lm[THUMB_TIP], aspect), toScreen(lm[INDEX_TIP], aspect)) / Math.max(1e-6, handSize(lm, aspect));
}

/** Angle of the knuckle line (index to little finger) in screen space, radians. */
export function knuckleAngle(lm, aspect) {
  const a = toScreen(lm[INDEX_MCP], aspect);
  const b = toScreen(lm[LITTLE_MCP], aspect);
  return Math.atan2(b.y - a.y, b.x - a.x);
}

export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a <= -Math.PI) a += Math.PI * 2;
  return a;
}

/** True when every landmark is a finite number (guards against NaN reaching the car: KI-02). */
export function validLandmarks(lm) {
  return Array.isArray(lm) && lm.length >= 21 && lm.every((p) => p && Number.isFinite(p.x) && Number.isFinite(p.y));
}
